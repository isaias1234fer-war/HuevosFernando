import prisma from '../prisma';

export async function getInventario() {
  const config = await prisma.configuracion.findFirst();
  const huevosPorJaba = config?.huevos_por_jaba || 360;

  const calidades = await prisma.calidad.findMany();
  const ahora = new Date();
  const msPorDia = 1000 * 60 * 60 * 24;

  const inventario = [];

  for (const calidad of calidades) {
    const compras = await prisma.compra.findMany({
      where: { calidad_id: calidad.id },
      include: { limpiezas: true, ventas: { select: { cantidad_jabas: true } } },
    });

    let totalCompradas = 0;
    let totalRotas = 0;
    let costoTotalAcumulado = 0;
    let disponibleVigente = 0;
    let jabasVencidas = 0;

    const isPrimera = calidad.nombre.toLowerCase().includes('primera');
    const isCuarta =
      calidad.nombre.toLowerCase().includes('cuarta') ||
      calidad.nombre.toLowerCase().includes('manchado');
    const diasMax = calidad.dias_conservacion_max || (isPrimera ? 30 : isCuarta ? 30 : 30);

    for (const c of compras) {
      totalCompradas += c.cantidad_jabas;
      const fleteCompra = Number(c.flete_por_jaba || 0) * c.cantidad_jabas;
      costoTotalAcumulado += Number(c.costo_total) + fleteCompra;

      let rotasCompra = 0;
      if (c.limpiezas && c.limpiezas.length > 0) {
        for (const l of c.limpiezas) {
          rotasCompra += Number(l.jabas_rotas_equivalente);
        }
      }
      totalRotas += rotasCompra;

      const vendidasCompra = c.ventas.reduce((acc, v) => acc + Number(v.cantidad_jabas), 0);
      const restanteCompra = Math.max(0, c.cantidad_jabas - rotasCompra - vendidasCompra);

      if (restanteCompra > 0.0001) {
        const fechaBase = c.fecha_postura ? new Date(c.fecha_postura) : new Date(c.fecha);
        const fechaVenMax = new Date(fechaBase);
        fechaVenMax.setDate(fechaVenMax.getDate() + diasMax);
        const diasRestantesMax = Math.ceil((fechaVenMax.getTime() - ahora.getTime()) / msPorDia);

        if (diasRestantesMax <= 0 || ahora > fechaVenMax) {
          jabasVencidas += restanteCompra;
        } else {
          disponibleVigente += restanteCompra;
        }
      }
    }

    const ventas = await prisma.venta.findMany({
      where: { calidad_id: calidad.id },
      select: { cantidad_jabas: true },
    });
    const totalVendidas = ventas.reduce((acc, v) => acc + Number(v.cantidad_jabas), 0);

    // Disponible vendible = solo jabas vigentes (no vencidas)
    const disponible = disponibleVigente;

    // Costo promedio ponderado por jaba
    const costoPromedioJaba = totalCompradas > 0 ? Number((costoTotalAcumulado / totalCompradas).toFixed(2)) : 0;

    // Margen avícola objetivo: oscila entre 8 a 10 soles de ganancia por jaba (360 huevos)
    const gananciaSugeridaJaba = isPrimera ? 10 : 8; // S/ 8 a 10 por jaba

    // Si no hay compras registradas, se usa el costo base estándar avícola (S/ 110 para primera calidad, S/ 62 para cuarta)
    const costoBaseReferencial = costoPromedioJaba > 0 
      ? costoPromedioJaba 
      : (isPrimera ? 110 : 62);

    const precioVentaSugerido = Number((costoBaseReferencial + gananciaSugeridaJaba).toFixed(2));
    const precioVentaFinal = Number(calidad.precio_venta_jaba) > 0 
      ? Number(calidad.precio_venta_jaba) 
      : precioVentaSugerido;

    const promoVigente =
      Number(calidad.descuento_activo_pct || 0) > 0 &&
      (!calidad.promo_expira_en || new Date(calidad.promo_expira_en) > ahora);

    inventario.push({
      calidad_id: calidad.id,
      calidad_nombre: calidad.nombre,
      requiere_limpieza: calidad.requiere_limpieza,
      precio_venta_jaba: precioVentaFinal,
      costo_promedio_jaba: costoPromedioJaba > 0 ? costoPromedioJaba : costoBaseReferencial,
      ganancia_sugerida_jaba: gananciaSugeridaJaba,
      precio_venta_sugerido: precioVentaSugerido,
      total_compradas_jabas: totalCompradas,
      total_rotas_jabas: Number(totalRotas.toFixed(2)),
      total_vendidas_jabas: Number(totalVendidas.toFixed(2)),
      jabas_vencidas_jabas: Number(jabasVencidas.toFixed(2)),
      disponible_jabas: Number(disponible.toFixed(2)),
      huevos_por_jaba: huevosPorJaba,
      promocion_activa: promoVigente,
      descuento_activo_pct: promoVigente ? Number(calidad.descuento_activo_pct) : 0,
      motivo_promocion: promoVigente ? calidad.motivo_promocion : null,
      promo_expira_en: promoVigente ? calidad.promo_expira_en : null,
    });
  }

  return inventario;
}

export async function getCostoRealPorJaba(compraId: number): Promise<number> {
  const compra = await prisma.compra.findUnique({
    where: { id: compraId },
    include: { limpiezas: true },
  });

  if (!compra) return 0;

  const costoTotal = Number(compra.costo_total);
  let jabasNetas = compra.cantidad_jabas;

  if (compra.limpiezas && compra.limpiezas.length > 0) {
    const totalRotas = compra.limpiezas.reduce((acc, l) => acc + Number(l.jabas_rotas_equivalente), 0);
    jabasNetas -= totalRotas;
  }

  if (jabasNetas <= 0) return 0;

  return costoTotal / jabasNetas;
}
