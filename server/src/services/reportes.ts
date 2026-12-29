import prisma from '../prisma';
import { getCostoRealPorJaba } from './inventario';
import { getResumenVencimientos } from './lotes';

export async function getResumen(desde?: string, hasta?: string) {
  const dateFilter: any = {};
  if (desde) dateFilter.gte = new Date(desde);
  if (hasta) dateFilter.lte = new Date(hasta + 'T23:59:59.999Z');

  const where = Object.keys(dateFilter).length ? { fecha: dateFilter } : {};

  const compras = await prisma.compra.findMany({ where, include: { calidad: true, limpiezas: true } });
  const ventas = await prisma.venta.findMany({ where, include: { calidad: true, compra: true } });
  const limpiezasPeriodo = await prisma.limpieza.findMany({ where });

  const inversionTotal = compras.reduce((sum, c) => sum + Number(c.costo_total), 0);
  const fleteTotal = compras.reduce((sum, c) => sum + (Number(c.flete_por_jaba) * Number(c.cantidad_jabas)), 0);
  const ingresosTotales = ventas.reduce((sum, v) => sum + Number(v.total), 0);
  const gananciaNeta = ingresosTotales - inversionTotal - fleteTotal;

  let valorMerma = 0;
  for (const c of compras) {
    if (c.limpiezas && c.limpiezas.length > 0) {
      const totalRotas = c.limpiezas.reduce((sum, l) => sum + Number(l.jabas_rotas_equivalente), 0);
      if (totalRotas > 0) {
        const costoReal = await getCostoRealPorJaba(c.id);
        valorMerma += totalRotas * costoReal;
      }
    }
  }

  const gananciaPorCalidad: { calidad_id: number; calidad_nombre: string; ingresos: number; inversion: number; ganancia: number }[] = [];
  for (const venta of ventas) {
    const existing = gananciaPorCalidad.find(g => g.calidad_id === venta.calidad_id);
    if (existing) {
      existing.ingresos += Number(venta.total);
    } else {
      gananciaPorCalidad.push({
        calidad_id: venta.calidad_id,
        calidad_nombre: venta.calidad.nombre,
        ingresos: Number(venta.total),
        inversion: 0,
        ganancia: 0,
      });
    }
  }

  const gastosPorCalidad: Record<number, number> = {};
  for (const c of compras) {
    gastosPorCalidad[c.calidad_id] = (gastosPorCalidad[c.calidad_id] || 0) + Number(c.costo_total);
  }

  for (const g of gananciaPorCalidad) {
    const gasto = gastosPorCalidad[g.calidad_id] || 0;
    const ventasCalidad = ventas.filter(v => v.calidad_id === g.calidad_id);
    const proporcion = ventasCalidad.length > 0 ? ventasCalidad.reduce((s, v) => s + Number(v.total), 0) / ingresosTotales : 0;
    g.inversion = Number((gasto * proporcion).toFixed(2));
    g.ganancia = Number((g.ingresos - g.inversion).toFixed(2));
  }

  const pagosAgg = await prisma.pago.aggregate({
    where: { venta: where },
    _sum: { monto: true },
  });
  const ingresosCobrados = Number(pagosAgg._sum.monto || 0);

  const ventasFiadoNoPagadas = await prisma.venta.aggregate({
    where: { ...where, tipo_pago: 'fiado', estado_pago: { not: 'pagado' } },
    _sum: { saldo_pendiente: true },
  });
  const cuentasPorCobrar = Number(ventasFiadoNoPagadas._sum.saldo_pendiente || 0);

  const vencimientos = await getResumenVencimientos();

  // --- INDICADOR DE EFICIENCIA DE ROTACIÓN Y MERMA EVITADA (filtrado por rango De - A) ---
  const msPorDia = 1000 * 60 * 60 * 24;
  let jabasVendidasOportunas = 0; // Vendidas antes de cumplir 25 días desde postura
  let jabasVendidasTardias = 0;   // Vendidas con >= 25 días desde postura

  for (const v of ventas) {
    const jabasV = Number(v.cantidad_jabas);
    if (v.compra) {
      const fechaPostura = v.compra.fecha_postura
        ? new Date(v.compra.fecha_postura)
        : new Date(v.compra.fecha);
      const diasAlVender = (new Date(v.fecha).getTime() - fechaPostura.getTime()) / msPorDia;
      if (diasAlVender < 25) {
        jabasVendidasOportunas += jabasV;
      } else {
        jabasVendidasTardias += jabasV;
      }
    } else {
      jabasVendidasOportunas += jabasV;
    }
  }

  let jabasMerma = 0;
  let jabasDegradadasCuarta = 0;
  for (const l of limpiezasPeriodo) {
    const equiv = Number(l.jabas_rotas_equivalente);
    if (l.tipo === 'reclasificacion') {
      jabasDegradadasCuarta += equiv;
    } else {
      jabasMerma += equiv;
    }
  }

  // Incluir lotes vencidos cuyas compras pertenecen al rango filtrado
  const compraIdsPeriodo = new Set(compras.map((c) => c.id));
  const jabasVencidasPeriodo = (vencimientos.lotes || [])
    .filter((l: any) => l.estado === 'vencido' && compraIdsPeriodo.has(l.compra_id))
    .reduce((sum: number, l: any) => sum + Number(l.jabas_restantes), 0);

  const jabasPerdidasDegradadas = jabasMerma + jabasDegradadasCuarta + jabasVencidasPeriodo;
  const totalJabasEvaluadas =
    jabasVendidasOportunas + jabasVendidasTardias + jabasPerdidasDegradadas;

  const porcentajeOportunas =
    totalJabasEvaluadas > 0
      ? Number(((jabasVendidasOportunas / totalJabasEvaluadas) * 100).toFixed(1))
      : 0;
  const porcentajePerdidasDegradadas =
    totalJabasEvaluadas > 0
      ? Number(((jabasPerdidasDegradadas / totalJabasEvaluadas) * 100).toFixed(1))
      : 0;
  const tasaMermaEvitada =
    totalJabasEvaluadas > 0
      ? Number((100 - porcentajePerdidasDegradadas).toFixed(1))
      : 100;

  return {
    inversion_total: Number(inversionTotal.toFixed(2)),
    flete_total: Number(fleteTotal.toFixed(2)),
    ingresos_totales: Number(ingresosTotales.toFixed(2)),
    ingresos_cobrados: Number(ingresosCobrados.toFixed(2)),
    cuentas_por_cobrar: Number(cuentasPorCobrar.toFixed(2)),
    ganancia_neta: Number(gananciaNeta.toFixed(2)),
    valor_merma: Number(valorMerma.toFixed(2)),
    ganancia_por_calidad: gananciaPorCalidad,
    vencimientos,
    eficiencia_rotacion: {
      jabas_vendidas_oportunas: Number(jabasVendidasOportunas.toFixed(2)),
      jabas_vendidas_tardias: Number(jabasVendidasTardias.toFixed(2)),
      jabas_merma: Number(jabasMerma.toFixed(2)),
      jabas_degradadas_cuarta: Number(jabasDegradadasCuarta.toFixed(2)),
      jabas_vencidas: Number(jabasVencidasPeriodo.toFixed(2)),
      jabas_perdidas_degradadas: Number(jabasPerdidasDegradadas.toFixed(2)),
      total_jabas_evaluadas: Number(totalJabasEvaluadas.toFixed(2)),
      porcentaje_oportunas: porcentajeOportunas,
      porcentaje_perdidas_degradadas: porcentajePerdidasDegradadas,
      tasa_merma_evitada: tasaMermaEvitada,
    },
  };
}
