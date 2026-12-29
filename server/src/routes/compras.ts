import { Router, Response } from 'express';
import { AuthRequest, requireAdmin } from '../middleware/auth';
import prisma from '../prisma';
import { buildBarcodeForCompra, ensureCodigosBarras } from '../services/codigos';

export const comprasRouter = Router();

comprasRouter.post('/', async (req: AuthRequest, res: Response) => {
  try {
    const {
      fecha,
      fecha_postura,
      calidad_id,
      cantidad_jabas,
      peso_total_kg,
      precio_por_kg,
      flete_por_jaba,
      notas,
      origen_galpon,
    } = req.body;

    if (!calidad_id || !cantidad_jabas || !peso_total_kg || !precio_por_kg) {
      return res.status(400).json({ error: 'Faltan campos requeridos' });
    }

    const costo_total = Number(peso_total_kg) * Number(precio_por_kg);
    const fechaCompra = fecha ? new Date(fecha) : new Date();
    const fechaPosturaFinal = fecha_postura ? new Date(fecha_postura) : fechaCompra;

    const compra = await prisma.$transaction(async (tx) => {
      const creada = await tx.compra.create({
        data: {
          fecha: fechaCompra,
          fecha_postura: fechaPosturaFinal,
          calidad_id: parseInt(calidad_id),
          cantidad_jabas: parseInt(cantidad_jabas),
          peso_total_kg,
          precio_por_kg,
          costo_total,
          flete_por_jaba: flete_por_jaba || 0,
          notas,
          origen_galpon: origen_galpon ? String(origen_galpon).trim() : null,
        },
        include: { calidad: true },
      });

      const codigoBarras = buildBarcodeForCompra({
        id: creada.id,
        calidadNombre: creada.calidad.nombre,
        fechaPostura: fechaPosturaFinal,
      });

      return tx.compra.update({
        where: { id: creada.id },
        data: { codigo_barras: codigoBarras },
        include: { calidad: true },
      });
    });

    res.status(201).json(compra);
  } catch (error: any) {
    console.error('Error al registrar compra:', error);
    res.status(500).json({ error: error.message || 'Error al registrar la compra' });
  }
});

comprasRouter.get('/', async (req: AuthRequest, res: Response) => {
  try {
    await ensureCodigosBarras();
    const { desde, hasta, calidad_id } = req.query;

    const where: any = {};
    if (desde || hasta) {
      where.fecha = {};
      if (desde) where.fecha.gte = new Date(desde as string);
      if (hasta) where.fecha.lte = new Date((hasta as string) + 'T23:59:59.999Z');
    }
    if (calidad_id) where.calidad_id = parseInt(calidad_id as string);

    const compras = await prisma.compra.findMany({
      where,
      include: { calidad: true, limpiezas: true },
      orderBy: { fecha: 'desc' },
    });

    res.json(compras);
  } catch (error: any) {
    console.error('Error al obtener compras:', error);
    res.status(500).json({ error: error.message || 'Error al listar compras' });
  }
});

comprasRouter.delete('/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseInt(req.params.id);

    const compra = await prisma.compra.findUnique({ where: { id } });
    if (!compra) {
      return res.status(404).json({ error: 'Compra no encontrada' });
    }

    // Desvincular ventas que apuntan a este lote
    await prisma.venta.updateMany({
      where: { compra_id: id },
      data: { compra_id: null },
    });

    // Limpieza tiene onDelete: Cascade en Prisma
    await prisma.compra.delete({ where: { id } });
    res.json({ message: 'Compra eliminada' });
  } catch (error: any) {
    console.error('Error al eliminar compra:', error);
    res.status(500).json({ error: error.message || 'Error al eliminar la compra' });
  }
});

