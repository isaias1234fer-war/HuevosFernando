import prisma from '../prisma';

/**
 * Normaliza entradas de pistolas lectoras USB (HID) en teclado español
 * donde '-' suele llegar como '\'' o '/'.
 */
export function normalizeBarcode(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/['\/_ ]+/g, '-');
}

/**
 * Genera el código Code-128 estándar por lote diario de postura + calidad:
 * - Primera calidad: HDL-P1-YYMMDD-XXXX
 * - Cuarta calidad: HDL-C4-YYMMDD-XXXX (o HDL-C4R-YYMMDD-XXXX si es reclasificación)
 */
export function buildBarcodeForCompra(params: {
  id: number;
  calidadNombre: string;
  fechaPostura: Date;
  esReclasificacion?: boolean;
}): string {
  const { id, calidadNombre, fechaPostura, esReclasificacion = false } = params;
  const nombreLow = (calidadNombre || '').toLowerCase();
  const isCuarta = nombreLow.includes('cuarta') || nombreLow.includes('manchado');
  const prefijo = isCuarta ? (esReclasificacion ? 'HDL-C4R' : 'HDL-C4') : 'HDL-P1';

  const d = new Date(fechaPostura);
  const yy = String(d.getUTCFullYear()).slice(-2);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const idPad = String(id).padStart(4, '0');

  return `${prefijo}-${yy}${mm}${dd}-${idPad}`;
}

/**
 * Asigna automáticamente codigo_barras a cualquier Compra existente que lo tenga en null.
 */
export async function ensureCodigosBarras(): Promise<number> {
  const sinCodigo = await prisma.compra.findMany({
    where: { codigo_barras: null },
    include: { calidad: true },
  });

  if (sinCodigo.length === 0) return 0;

  let actualizados = 0;
  for (const c of sinCodigo) {
    const fechaBase = c.fecha_postura ? new Date(c.fecha_postura) : new Date(c.fecha);
    const esReclasif = Boolean(c.notas && c.notas.toLowerCase().includes('reclasificaci'));
    const codigo = buildBarcodeForCompra({
      id: c.id,
      calidadNombre: c.calidad?.nombre || 'Primera calidad',
      fechaPostura: fechaBase,
      esReclasificacion: esReclasif,
    });

    await prisma.compra.update({
      where: { id: c.id },
      data: { codigo_barras: codigo },
    });
    actualizados++;
  }

  return actualizados;
}
