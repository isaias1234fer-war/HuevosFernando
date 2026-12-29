import { Router, Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import prisma from '../prisma';
import { buildBarcodeForCompra } from '../services/codigos';

export const limpiezasRouter = Router();

limpiezasRouter.post('/', async (req: AuthRequest, res: Response) => {
  try {
    const { compra_id, fecha, huevos_rotos, observaciones, tipo = 'merma' } = req.body;

    if (!compra_id || huevos_rotos === undefined) {
      return res.status(400).json({ error: 'Faltan campos requeridos' });
    }

    const huevosNum = parseInt(huevos_rotos);
    if (isNaN(huevosNum) || huevosNum <= 0) {
      return res.status(400).json({ error: 'La cantidad de huevos debe ser mayor a 0' });
    }

    const limpieza = await prisma.$transaction(async (tx) => {
      const compra = await tx.compra.findUnique({
        where: { id: parseInt(compra_id) },
        include: { calidad: true, limpiezas: true, ventas: { select: { cantidad_jabas: true } } },
      });

      if (!compra) {
        throw new Error('Compra no encontrada');
      }

      const config = await tx.configuracion.findFirst();
      const huevosPorJaba = config?.huevos_por_jaba || 360;
      const jabas_rotas_equivalente = Number((huevosNum / huevosPorJaba).toFixed(4));

      const jabasRotas = compra.limpiezas.reduce((s, l) => s + Number(l.jabas_rotas_equivalente), 0);
      const jabasVendidas = compra.ventas.reduce((s, v) => s + Number(v.cantidad_jabas), 0);
      const jabasRestantes = compra.cantidad_jabas - jabasRotas - jabasVendidas;

      if (jabas_rotas_equivalente > jabasRestantes + 0.0001) {
        throw new Error(
          `Stock insuficiente en el lote #${compra.id}. Disponible: ${jabasRestantes.toFixed(2)} jabas.`
        );
      }

      return tx.limpieza.create({
        data: {
          compra_id: parseInt(compra_id),
          fecha: fecha ? new Date(fecha) : new Date(),
          tipo: tipo === 'reclasificacion' ? 'reclasificacion' : 'merma',
          huevos_rotos: huevosNum,
          jabas_rotas_equivalente,
          observaciones,
        },
        include: { compra: { include: { calidad: true } } },
      });
    });

    res.status(201).json(limpieza);
  } catch (error: any) {
    console.error('Error al registrar merma de limpieza:', error);
    const status = error.message?.includes('no encontrada')
      ? 404
      : error.message?.includes('Stock insuficiente')
        ? 400
        : 500;
    res.status(status).json({ error: error.message || 'Error al registrar limpieza' });
  }
});

// POST /api/limpiezas/reclasificar — Transacción atómica de Primera Calidad -> Cuarta Calidad o Merma
limpiezasRouter.post('/reclasificar', async (req: AuthRequest, res: Response) => {
  try {
    const { compra_id, destino, cantidad_jabas, huevos_cantidad, fecha, observaciones } = req.body;

    if (!compra_id || !destino || (!cantidad_jabas && !huevos_cantidad)) {
      return res.status(400).json({ error: 'Faltan campos requeridos para reclasificación' });
    }

    if (!['cuarta', 'merma'].includes(destino)) {
      return res.status(400).json({ error: 'Destino inválido. Debe ser "cuarta" o "merma"' });
    }

    const fechaOp = fecha ? new Date(fecha) : new Date();

    const resultado = await prisma.$transaction(async (tx) => {
      const config = await tx.configuracion.findFirst();
      const huevosPorJaba = config?.huevos_por_jaba || 360;

      const compraOrigen = await tx.compra.findUnique({
        where: { id: parseInt(compra_id) },
        include: { calidad: true, limpiezas: true, ventas: { select: { cantidad_jabas: true } } },
      });

      if (!compraOrigen) {
        throw new Error('Lote origen no encontrado');
      }

      const jabasRotas = compraOrigen.limpiezas.reduce(
        (s, l) => s + Number(l.jabas_rotas_equivalente),
        0
      );
      const jabasVendidas = compraOrigen.ventas.reduce(
        (s, v) => s + Number(v.cantidad_jabas),
        0
      );
      const jabasRestantes = Number(
        (compraOrigen.cantidad_jabas - jabasRotas - jabasVendidas).toFixed(4)
      );

      const jabasSolicitadas = cantidad_jabas
        ? Number(cantidad_jabas)
        : Number(huevos_cantidad) / huevosPorJaba;
      const huevosEquivalentes = huevos_cantidad
        ? parseInt(huevos_cantidad)
        : Math.round(jabasSolicitadas * huevosPorJaba);

      if (isNaN(jabasSolicitadas) || jabasSolicitadas <= 0) {
        throw new Error('La cantidad a reclasificar debe ser mayor a 0');
      }

      if (jabasSolicitadas > jabasRestantes + 0.0001) {
        throw new Error(
          `Stock insuficiente en el lote #${compraOrigen.id}. Disponible: ${jabasRestantes.toFixed(2)} jabas.`
        );
      }

      if (destino === 'merma') {
        const limpieza = await tx.limpieza.create({
          data: {
            compra_id: compraOrigen.id,
            fecha: fechaOp,
            tipo: 'merma',
            huevos_rotos: huevosEquivalentes,
            jabas_rotas_equivalente: Number(jabasSolicitadas.toFixed(4)),
            observaciones: observaciones || 'Merma (rotura/vencimiento)',
          },
          include: { compra: { include: { calidad: true } } },
        });
        return { limpieza, compraDestino: null };
      }

      // Reclasificación hacia Cuarta Calidad (Huevo Manchado)
      const isOrigenCuarta =
        compraOrigen.calidad.nombre.toLowerCase().includes('cuarta') ||
        compraOrigen.calidad.nombre.toLowerCase().includes('manchado');
      if (isOrigenCuarta) {
        throw new Error('El lote seleccionado ya pertenece a Cuarta Calidad');
      }

      const jabasEnteras = Math.round(jabasSolicitadas);
      if (Math.abs(jabasSolicitadas - jabasEnteras) > 0.001 || jabasEnteras < 1) {
        throw new Error(
          'Para reclasificar a Cuarta Calidad ingrese una cantidad entera de jabas (ej. 1, 2, 3)'
        );
      }

      const calidadCuarta = await tx.calidad.findFirst({
        where: {
          OR: [
            { nombre: { contains: 'Cuarta', mode: 'insensitive' } },
            { requiere_limpieza: true },
          ],
        },
      });

      if (!calidadCuarta) {
        throw new Error('No se encontró la calidad destino "Cuarta calidad" en el catálogo');
      }

      const fechaPosturaOriginal = compraOrigen.fecha_postura || compraOrigen.fecha;
      const notaReclasif = `Reclasificación desde Primera Calidad (Lote #${compraOrigen.id})`;

      // Buscar si ya existe un lote de Cuarta Calidad creado por reclasificación con la misma fecha_postura
      const existenteDestino = await tx.compra.findFirst({
        where: {
          calidad_id: calidadCuarta.id,
          fecha_postura: fechaPosturaOriginal,
          notas: { startsWith: 'Reclasificación desde' },
        },
      });

      let compraDestino;
      if (existenteDestino) {
        compraDestino = await tx.compra.update({
          where: { id: existenteDestino.id },
          data: {
            cantidad_jabas: existenteDestino.cantidad_jabas + jabasEnteras,
            notas: `${existenteDestino.notas || ''} | +${jabasEnteras}j de Lote #${compraOrigen.id}`.trim(),
          },
          include: { calidad: true },
        });
      } else {
        const creada = await tx.compra.create({
          data: {
            fecha: fechaOp,
            fecha_postura: fechaPosturaOriginal,
            calidad_id: calidadCuarta.id,
            cantidad_jabas: jabasEnteras,
            peso_total_kg: 0,
            precio_por_kg: 0,
            costo_total: 0, // El costo ya fue contabilizado en el lote de origen
            flete_por_jaba: 0,
            origen_galpon: compraOrigen.origen_galpon || `Reclasificado de Lote #${compraOrigen.id}`,
            notas: observaciones ? `${notaReclasif} - ${observaciones}` : notaReclasif,
          },
          include: { calidad: true },
        });
        const codigoDestino = buildBarcodeForCompra({
          id: creada.id,
          calidadNombre: calidadCuarta.nombre,
          fechaPostura: fechaPosturaOriginal,
          esReclasificacion: true,
        });
        compraDestino = await tx.compra.update({
          where: { id: creada.id },
          data: { codigo_barras: codigoDestino },
          include: { calidad: true },
        });
      }

      const limpieza = await tx.limpieza.create({
        data: {
          compra_id: compraOrigen.id,
          fecha: fechaOp,
          tipo: 'reclasificacion',
          compra_destino_id: compraDestino.id,
          huevos_rotos: jabasEnteras * huevosPorJaba,
          jabas_rotas_equivalente: jabasEnteras,
          observaciones:
            observaciones ||
            `Reclasificado a ${calidadCuarta.nombre} (Lote #${compraDestino.id}, postura conservada)`,
        },
        include: { compra: { include: { calidad: true } } },
      });

      return { limpieza, compraDestino };
    });

    res.status(201).json(resultado);
  } catch (error: any) {
    console.error('Error en reclasificación:', error);
    const status =
      error.message?.includes('no encontrado')
        ? 404
        : error.message?.includes('Stock insuficiente') ||
          error.message?.includes('entera') ||
          error.message?.includes('ya pertenece')
          ? 400
          : 500;
    res.status(status).json({ error: error.message || 'Error al reclasificar lote' });
  }
});

limpiezasRouter.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const { desde, hasta, compra_id } = req.query;

    const where: any = {};
    if (desde || hasta) {
      where.fecha = {};
      if (desde) where.fecha.gte = new Date(desde as string);
      if (hasta) where.fecha.lte = new Date((hasta as string) + 'T23:59:59.999Z');
    }
    if (compra_id) {
      where.compra_id = parseInt(compra_id as string);
    }

    const limpiezas = await prisma.limpieza.findMany({
      where,
      include: { compra: { include: { calidad: true } } },
      orderBy: { fecha: 'desc' },
    });

    res.json(limpiezas);
  } catch (error: any) {
    console.error('Error al listar limpiezas:', error);
    res.status(500).json({ error: error.message || 'Error al listar limpiezas' });
  }
});

limpiezasRouter.delete('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseInt(req.params.id);
    await prisma.$transaction(async (tx) => {
      const registro = await tx.limpieza.findUnique({ where: { id } });
      if (!registro) {
        throw new Error('Registro no encontrado');
      }

      if (registro.tipo === 'reclasificacion' && registro.compra_destino_id) {
        const destino = await tx.compra.findUnique({
          where: { id: registro.compra_destino_id },
          include: { ventas: { select: { id: true } } },
        });
        if (destino) {
          const jabasDescontar = Math.round(Number(registro.jabas_rotas_equivalente));
          const nuevaCantidad = destino.cantidad_jabas - jabasDescontar;
          if (nuevaCantidad <= 0 && destino.ventas.length === 0) {
            await tx.compra.delete({ where: { id: destino.id } });
          } else if (nuevaCantidad >= 0) {
            await tx.compra.update({
              where: { id: destino.id },
              data: { cantidad_jabas: nuevaCantidad },
            });
          }
        }
      }

      await tx.limpieza.delete({ where: { id } });
    });

    res.json({ message: 'Registro eliminado' });
  } catch (error: any) {
    console.error('Error al eliminar limpieza:', error);
    res.status(500).json({ error: error.message || 'Error al eliminar limpieza' });
  }
});
