import { Router, Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import prisma from '../prisma';
import { ensureCodigosBarras, normalizeBarcode } from '../services/codigos';
import { getLotes } from '../services/lotes';

export const trazabilidadRouter = Router();

// GET /api/trazabilidad/scan/:codigo?operacion=VENTA|CONSULTA|LIMPIEZA|DESPACHO_PEDIDO|RECEPCION
trazabilidadRouter.get('/scan/:codigo', async (req: AuthRequest, res: Response) => {
  try {
    await ensureCodigosBarras();

    const codigoNormalizado = normalizeBarcode(req.params.codigo);
    const operacionRaw = String(req.query.operacion || 'CONSULTA').toUpperCase();
    const operacionesValidas = ['RECEPCION', 'VENTA', 'DESPACHO_PEDIDO', 'LIMPIEZA', 'CONSULTA'];
    const operacion = operacionesValidas.includes(operacionRaw) ? operacionRaw : 'CONSULTA';

    if (!codigoNormalizado) {
      return res.status(400).json({ error: 'Código de barras vacío o inválido' });
    }

    const compra = await prisma.compra.findFirst({
      where: { codigo_barras: codigoNormalizado },
      include: {
        calidad: true,
        limpiezas: { orderBy: { fecha: 'desc' } },
        ventas: { orderBy: { fecha: 'desc' } },
      },
    });

    if (!compra) {
      await prisma.eventoEscaneo.create({
        data: {
          codigo_barras: codigoNormalizado,
          operacion,
          resultado: 'NO_ENCONTRADO',
          detalle: `Código ${codigoNormalizado} no encontrado en almacén`,
        },
      });
      return res.status(404).json({
        resultado: 'NO_ENCONTRADO',
        codigo_barras: codigoNormalizado,
        error: `No se encontró ningún lote con el código ${codigoNormalizado}`,
      });
    }

    const config = await prisma.configuracion.findFirst();
    const huevosPorJaba = config?.huevos_por_jaba || 360;

    const jabasRotas = compra.limpiezas.reduce(
      (s, l) => s + Number(l.jabas_rotas_equivalente),
      0
    );
    const jabasVendidas = compra.ventas.reduce(
      (s, v) => s + Number(v.cantidad_jabas),
      0
    );
    const jabasRestantes = Number((compra.cantidad_jabas - jabasRotas - jabasVendidas).toFixed(4));
    const huevosRestantes = Math.max(0, Math.round(jabasRestantes * huevosPorJaba));

    const isPrimera = compra.calidad.nombre.toLowerCase().includes('primera');
    const isCuarta =
      compra.calidad.nombre.toLowerCase().includes('cuarta') ||
      compra.calidad.nombre.toLowerCase().includes('manchado');
    const diasMin = compra.calidad.dias_conservacion_min || (isPrimera ? 30 : isCuarta ? 21 : 30);
    const diasMax = compra.calidad.dias_conservacion_max || 30;

    const fechaBase = compra.fecha_postura ? new Date(compra.fecha_postura) : new Date(compra.fecha);
    const fechaVenMin = new Date(fechaBase);
    fechaVenMin.setDate(fechaVenMin.getDate() + diasMin);
    const fechaVenMax = new Date(fechaBase);
    fechaVenMax.setDate(fechaVenMax.getDate() + diasMax);

    const ahora = new Date();
    const msPorDia = 1000 * 60 * 60 * 24;
    const diasRestantesMin = Math.ceil((fechaVenMin.getTime() - ahora.getTime()) / msPorDia);
    const diasRestantesMax = Math.ceil((fechaVenMax.getTime() - ahora.getTime()) / msPorDia);

    let estado: 'vencido' | 'por_vencer' | 'vigente' = 'vigente';
    if (diasRestantesMax <= 0 || ahora > fechaVenMax) {
      estado = 'vencido';
    } else if (diasRestantesMin <= 5) {
      estado = 'por_vencer';
    }

    // Motor Poka-Yoke FEFO: comparar contra todos los lotes activos de la misma calidad
    const todosLotes = await getLotes();
    const lotesMismaCalidadVigentes = todosLotes
      .filter(
        (l) =>
          l.calidad_id === compra.calidad_id &&
          l.estado !== 'vencido' &&
          l.jabas_restantes > 0
      )
      .sort((a, b) => a.dias_restantes_min - b.dias_restantes_min);

    const lotePrioritario = lotesMismaCalidadVigentes[0] || null;

    let resultado:
      | 'OPTIMO_FEFO'
      | 'ALERTA_VIOLACION_FEFO'
      | 'BLOQUEADO_VENCIDO'
      | 'SIN_STOCK' = 'OPTIMO_FEFO';
    let detalle = 'Lote válido y prioritario según orden FEFO.';

    if (estado === 'vencido') {
      resultado = 'BLOQUEADO_VENCIDO';
      detalle = `Lote #${compra.id} vencido (${diasRestantesMax} días). Bloqueado para venta; debe darse de baja en Limpieza & Merma.`;
    } else if (jabasRestantes <= 0.0001) {
      resultado = 'SIN_STOCK';
      detalle = `Lote #${compra.id} sin stock disponible (0.00 jabas restantes).`;
    } else if (
      lotePrioritario &&
      lotePrioritario.compra_id !== compra.id &&
      lotePrioritario.dias_restantes_min <= diasRestantesMin - 1
    ) {
      resultado = 'ALERTA_VIOLACION_FEFO';
      detalle = `Existe un lote más próximo a vencer: Lote #${lotePrioritario.compra_id} (${lotePrioritario.codigo_barras}) con ${lotePrioritario.dias_restantes_min} día(s) restante(s).`;
    }

    await prisma.eventoEscaneo.create({
      data: {
        codigo_barras: codigoNormalizado,
        compra_id: compra.id,
        operacion,
        resultado,
        lote_prioritario_id: lotePrioritario ? lotePrioritario.compra_id : null,
        detalle,
      },
    });

    res.json({
      resultado,
      detalle,
      operacion,
      lote: {
        compra_id: compra.id,
        codigo_barras: compra.codigo_barras,
        origen_galpon: compra.origen_galpon || 'No especificado',
        calidad_id: compra.calidad_id,
        calidad_nombre: compra.calidad.nombre,
        fecha_compra: compra.fecha,
        fecha_postura: fechaBase,
        fecha_vencimiento_min: fechaVenMin,
        fecha_vencimiento_max: fechaVenMax,
        dias_restantes_min: diasRestantesMin,
        dias_restantes_max: diasRestantesMax,
        jabas_compradas: compra.cantidad_jabas,
        jabas_rotas: Number(jabasRotas.toFixed(4)),
        jabas_vendidas: Number(jabasVendidas.toFixed(4)),
        jabas_restantes: jabasRestantes,
        huevos_restantes: huevosRestantes,
        huevos_por_jaba: huevosPorJaba,
        estado,
        notas: compra.notas,
      },
      lote_prioritario_fefo: lotePrioritario
        ? {
            compra_id: lotePrioritario.compra_id,
            codigo_barras: lotePrioritario.codigo_barras,
            dias_restantes_min: lotePrioritario.dias_restantes_min,
            jabas_restantes: lotePrioritario.jabas_restantes,
            fecha_postura: lotePrioritario.fecha_postura,
          }
        : null,
      historial: {
        limpiezas: compra.limpiezas,
        ventas: compra.ventas,
      },
    });
  } catch (error: any) {
    console.error('Error al escanear código de barras:', error);
    res.status(500).json({ error: error.message || 'Error al procesar escaneo' });
  }
});

// GET /api/trazabilidad/metricas
trazabilidadRouter.get('/metricas', async (_req: AuthRequest, res: Response) => {
  try {
    await ensureCodigosBarras();

    const [totalCompras, lotesCodificados, eventos] = await Promise.all([
      prisma.compra.count(),
      prisma.compra.count({ where: { codigo_barras: { not: null } } }),
      prisma.eventoEscaneo.findMany({
        orderBy: { fecha: 'desc' },
        take: 100,
      }),
    ]);

    const totalEscaneos = eventos.length;
    const optimos = eventos.filter((e) => e.resultado === 'OPTIMO_FEFO').length;
    const violacionesInterceptadas = eventos.filter(
      (e) => e.resultado === 'ALERTA_VIOLACION_FEFO'
    ).length;
    const bloqueadosVencidos = eventos.filter(
      (e) => e.resultado === 'BLOQUEADO_VENCIDO'
    ).length;
    const erroresInterceptados = violacionesInterceptadas + bloqueadosVencidos;

    const evaluablesFEFO = optimos + violacionesInterceptadas;
    const cumplimientoFefoPct =
      evaluablesFEFO > 0 ? Number(((optimos / evaluablesFEFO) * 100).toFixed(1)) : 100;

    const porOperacion: Record<string, number> = {};
    for (const e of eventos) {
      porOperacion[e.operacion] = (porOperacion[e.operacion] || 0) + 1;
    }

    res.json({
      total_lotes: totalCompras,
      lotes_codificados: lotesCodificados,
      total_escaneos: totalEscaneos,
      escaneos_optimos_fefo: optimos,
      errores_interceptados: erroresInterceptados,
      violaciones_fefo_interceptadas: violacionesInterceptadas,
      lotes_vencidos_bloqueados: bloqueadosVencidos,
      cumplimiento_fefo_pct: cumplimientoFefoPct,
      por_operacion: porOperacion,
      eventos_recientes: eventos,
    });
  } catch (error: any) {
    console.error('Error al obtener métricas de trazabilidad:', error);
    res.status(500).json({ error: error.message || 'Error al obtener métricas' });
  }
});
