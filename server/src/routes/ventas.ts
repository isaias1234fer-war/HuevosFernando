import { Router, Response } from 'express';
import { AuthRequest, requireAdmin } from '../middleware/auth';
import prisma from '../prisma';
import { descontarStockFEFO, LoteDescontado } from '../services/lotes';

export const ventasRouter = Router();

// Equivalencias de unidades en términos de jabas
// 1 jaba = 360 huevos = 12 celdas = 2 paquetes
function convertirAJabas(cantidad: number, unidad: string): number {
  switch (unidad) {
    case 'jabas':   return cantidad;
    case 'paquetes': return cantidad / 2;       // 1 paquete = 0.5 jabas (180 huevos)
    case 'celdas':   return cantidad / 12;      // 1 celda   = 1/12 jaba (30 huevos)
    case 'unidades': return cantidad / 360;     // 1 unidad  = 1/360 jaba
    default:         return cantidad;
  }
}

// Helper para convertir jabas descontadas de vuelta a unidades de la venta
function convertirDesdeJabas(jabas: number, unidad: string): number {
  switch (unidad) {
    case 'jabas':    return Number(jabas.toFixed(2));
    case 'paquetes': return Number((jabas * 2).toFixed(2));
    case 'celdas':   return Number((jabas * 12).toFixed(2));
    case 'unidades': return Math.round(jabas * 360);
    default:         return Number(jabas.toFixed(2));
  }
}

ventasRouter.post('/', async (req: AuthRequest, res: Response) => {
  try {
    const {
      fecha,
      calidad_id,
      unidad_medida = 'jabas',
      cantidad_unidades,
      precio_por_jaba,
      notas,
      tipo_pago,
      cliente,
      compra_id,
    } = req.body;

    if (!calidad_id || !cantidad_unidades || !precio_por_jaba) {
      return res.status(400).json({ error: 'Faltan campos requeridos' });
    }

    const cantidad_jabas = convertirAJabas(Number(cantidad_unidades), unidad_medida);
    const fechaVenta = fecha ? new Date(fecha) : new Date();
    const isFiado = tipo_pago === 'fiado';
    const lotePreferido = compra_id ? parseInt(compra_id) : null;

    const resultado = await prisma.$transaction(async (tx) => {
      const lotesDescontados = await descontarStockFEFO(
        tx,
        parseInt(calidad_id),
        cantidad_jabas,
        lotePreferido
      );

      const ventasCreadas = [];
      for (const lote of lotesDescontados) {
        const subtotalLote = Number((lote.jabas_descontadas * Number(precio_por_jaba)).toFixed(2));
        const unidadesLote = convertirDesdeJabas(lote.jabas_descontadas, unidad_medida);

        const venta = await tx.venta.create({
          data: {
            fecha: fechaVenta,
            calidad_id: parseInt(calidad_id),
            unidad_medida,
            cantidad_unidades: unidadesLote,
            cantidad_jabas: lote.jabas_descontadas,
            precio_por_jaba,
            total: subtotalLote,
            notas,
            cliente: cliente || null,
            tipo_pago: isFiado ? 'fiado' : 'contado',
            estado_pago: isFiado ? 'pendiente' : 'pagado',
            saldo_pendiente: isFiado ? subtotalLote : 0,
            compra_id: lote.compra_id,
            pagos: isFiado
              ? undefined
              : {
                  create: { monto: subtotalLote, fecha: fechaVenta, notas: 'Pago al contado' },
                },
          },
          include: { calidad: true, compra: true, pagos: true },
        });
        ventasCreadas.push(venta);
      }

      return { ventasCreadas, lotesDescontados };
    });

    res.status(201).json({
      ...resultado.ventasCreadas[0],
      ventas_creadas: resultado.ventasCreadas,
      lotes_descontados: resultado.lotesDescontados,
    });
  } catch (error: any) {
    console.error('Error al crear venta:', error);
    const status = error.message?.includes('Stock insuficiente') ? 400 : 500;
    res.status(status).json({ error: error.message || 'Error al crear la venta' });
  }
});

// POST /api/ventas/lote — Venta con múltiples productos/calidades en una sola transacción con FEFO
ventasRouter.post('/lote', async (req: AuthRequest, res: Response) => {
  try {
    const { fecha, cliente, tipo_pago, notas, items } = req.body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Debe incluir al menos un producto' });
    }

    const isFiado = tipo_pago === 'fiado';
    const fechaVenta = fecha ? new Date(fecha) : new Date();
    const ventasCreadas: any[] = [];
    const lotesDescontadosTotal: LoteDescontado[] = [];

    // Usar transacción de BD para atomicidad y descuento FEFO
    await prisma.$transaction(async (tx) => {
      for (const item of items) {
        const { calidad_id, unidad_medida = 'jabas', cantidad_unidades, precio_por_jaba, compra_id } = item;
        if (!calidad_id || !cantidad_unidades || !precio_por_jaba) {
          throw new Error('Item inválido: faltan campos');
        }
        const cantidad_jabas = convertirAJabas(Number(cantidad_unidades), unidad_medida);
        const lotePreferido = compra_id ? parseInt(compra_id) : null;

        const asignaciones = await descontarStockFEFO(
          tx,
          parseInt(calidad_id),
          cantidad_jabas,
          lotePreferido
        );

        for (const asig of asignaciones) {
          const subtotalLote = Number((asig.jabas_descontadas * Number(precio_por_jaba)).toFixed(2));
          const unidadesLote = convertirDesdeJabas(asig.jabas_descontadas, unidad_medida);

          const venta = await tx.venta.create({
            data: {
              fecha: fechaVenta,
              calidad_id: parseInt(calidad_id),
              unidad_medida,
              cantidad_unidades: unidadesLote,
              cantidad_jabas: asig.jabas_descontadas,
              precio_por_jaba,
              total: subtotalLote,
              notas,
              cliente: cliente || null,
              tipo_pago: isFiado ? 'fiado' : 'contado',
              estado_pago: isFiado ? 'pendiente' : 'pagado',
              saldo_pendiente: isFiado ? subtotalLote : 0,
              compra_id: asig.compra_id,
              pagos: isFiado
                ? undefined
                : {
                    create: { monto: subtotalLote, fecha: fechaVenta, notas: 'Pago al contado' },
                  },
            },
            include: { calidad: true, compra: true, pagos: true },
          });
          ventasCreadas.push(venta);
          lotesDescontadosTotal.push(asig);
        }
      }
    });

    res.status(201).json({
      ventas: ventasCreadas,
      lotes_descontados: lotesDescontadosTotal,
    });
  } catch (error: any) {
    console.error('Error al crear venta múltiple:', error);
    const status = error.message?.includes('Stock insuficiente') ? 400 : 500;
    res.status(status).json({ error: error.message || 'Error al registrar la venta' });
  }
});

ventasRouter.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const { desde, hasta, calidad_id, estado_pago } = req.query;

    const where: any = {};
    if (desde || hasta) {
      where.fecha = {};
      if (desde) where.fecha.gte = new Date(desde as string);
      if (hasta) where.fecha.lte = new Date((hasta as string) + 'T23:59:59.999Z');
    }
    if (calidad_id) where.calidad_id = parseInt(calidad_id as string);
    if (estado_pago) where.estado_pago = estado_pago as string;

    const ventas = await prisma.venta.findMany({
      where,
      include: { calidad: true, compra: true, pagos: { orderBy: { fecha: 'desc' } } },
      orderBy: { fecha: 'desc' },
    });

    res.json(ventas);
  } catch (error: any) {
    console.error('Error al listar ventas:', error);
    res.status(500).json({ error: error.message || 'Error al obtener ventas' });
  }
});

ventasRouter.get('/:id/pagos', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseInt(req.params.id);

    const venta = await prisma.venta.findUnique({ where: { id } });
    if (!venta) {
      return res.status(404).json({ error: 'Venta no encontrada' });
    }

    const pagos = await prisma.pago.findMany({
      where: { venta_id: id },
      orderBy: { fecha: 'desc' },
    });

    res.json(pagos);
  } catch (error: any) {
    console.error('Error al obtener pagos de venta:', error);
    res.status(500).json({ error: error.message || 'Error al obtener pagos' });
  }
});

ventasRouter.delete('/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseInt(req.params.id);

    const venta = await prisma.venta.findUnique({ where: { id } });
    if (!venta) {
      return res.status(404).json({ error: 'Venta no encontrada' });
    }

    await prisma.pago.deleteMany({ where: { venta_id: id } });
    await prisma.venta.delete({ where: { id } });

    res.json({ message: 'Venta eliminada con éxito' });
  } catch (error: any) {
    console.error('Error al eliminar venta:', error);
    res.status(500).json({ error: error.message || 'Error al eliminar venta' });
  }
});
