"use client";

import { useState, useEffect, useRef } from "react";
import { DialogModal } from "@/components/ui/dialog-modal";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Download, Printer, QrCode, CheckCircle2 } from "lucide-react";

export interface StickerLoteData {
  compra_id: number;
  codigo_barras: string;
  calidad_nombre: string;
  origen_galpon?: string | null;
  fecha_postura: string | Date;
  fecha_vencimiento?: string | Date | null;
  jabas_compradas: number;
  huevos_por_jaba?: number;
}

interface BarcodeStickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  lote: StickerLoteData | null;
}

function formatShortDate(d: string | Date | null | undefined): string {
  if (!d) return "-";
  const date = new Date(d);
  if (isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("es-PE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function computeDefaultExpiry(fechaPostura: string | Date, calidadNombre: string): Date {
  const base = new Date(fechaPostura);
  const dias = (calidadNombre || "").toLowerCase().includes("cuarta") ? 21 : 30;
  base.setDate(base.getDate() + dias);
  return base;
}

export function BarcodeStickerModal({ isOpen, onClose, lote }: BarcodeStickerModalProps) {
  const previewSvgRef = useRef<SVGSVGElement | null>(null);
  const [copias, setCopias] = useState<number>(4);
  const [formatoImpresion, setFormatoImpresion] = useState<"a4" | "termica">("a4");
  const [descargado, setDescargado] = useState(false);

  useEffect(() => {
    if (!isOpen || !lote?.codigo_barras) return;
    setDescargado(false);
    let cancelled = false;

    (async () => {
      try {
        const JsBarcode = (await import("jsbarcode")).default;
        if (cancelled || !previewSvgRef.current) return;
        JsBarcode(previewSvgRef.current, lote.codigo_barras, {
          format: "CODE128",
          lineColor: "#000000",
          background: "#FFFFFF",
          width: 2.2,
          height: 64,
          displayValue: false,
          margin: 16,
        });
      } catch (err) {
        console.error("Error renderizando Code-128:", err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, lote?.codigo_barras]);

  if (!lote) return null;

  const isPrimera = (lote.calidad_nombre || "").toLowerCase().includes("primera");
  const fechaVenc =
    lote.fecha_vencimiento ||
    computeDefaultExpiry(lote.fecha_postura, lote.calidad_nombre);
  const huevosPorJaba = lote.huevos_por_jaba || 360;

  const generateBarcodeDataUrl = async (widthPx: number, heightPx: number): Promise<string> => {
    const JsBarcode = (await import("jsbarcode")).default;
    const barCanvas = document.createElement("canvas");
    JsBarcode(barCanvas, lote.codigo_barras, {
      format: "CODE128",
      lineColor: "#000000",
      background: "#FFFFFF",
      width: 3,
      height: heightPx,
      displayValue: false,
      margin: 24, // Quiet zone lateral mínima de 24px
    });
    return barCanvas.toDataURL("image/png");
  };

  const handleDownloadPNG = async () => {
    if (typeof window === "undefined") return;
    try {
      const JsBarcode = (await import("jsbarcode")).default;

      // 1. Generar canvas auxiliar con el código de barras (fondo blanco puro, barras negro puro)
      const barCanvas = document.createElement("canvas");
      JsBarcode(barCanvas, lote.codigo_barras, {
        format: "CODE128",
        lineColor: "#000000",
        background: "#FFFFFF",
        width: 3.4,
        height: 145,
        displayValue: false,
        margin: 28,
      });

      // 2. Dibujar el sticker completo en canvas 900x540 alta resolución
      const canvas = document.createElement("canvas");
      canvas.width = 900;
      canvas.height = 540;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Fondo blanco puro
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, 900, 540);

      // Marco exterior
      ctx.strokeStyle = "#0F172A";
      ctx.lineWidth = 4;
      ctx.strokeRect(14, 14, 872, 512);

      // Banda superior
      ctx.fillStyle = isPrimera ? "#059669" : "#D97706";
      ctx.fillRect(14, 14, 872, 74);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 30px sans-serif";
      ctx.fillText("HUEVOS DON LUCHO", 38, 62);

      ctx.font = "bold 22px sans-serif";
      const badgeTxt = isPrimera ? "PRIMERA CALIDAD" : "CUARTA CALIDAD";
      const badgeMetrics = ctx.measureText(badgeTxt);
      ctx.fillText(badgeTxt, 860 - badgeMetrics.width, 60);

      // Datos del lote
      ctx.fillStyle = "#0F172A";
      ctx.font = "bold 24px sans-serif";
      ctx.fillText(`Lote #${lote.compra_id}`, 38, 134);

      ctx.font = "20px sans-serif";
      ctx.fillStyle = "#334155";
      ctx.fillText(
        `Origen: ${lote.origen_galpon || "Recolección Granja"}`,
        220,
        134
      );

      ctx.fillStyle = "#0F172A";
      ctx.font = "bold 21px sans-serif";
      ctx.fillText(`F. Postura: ${formatShortDate(lote.fecha_postura)}`, 38, 174);
      ctx.fillText(`Vence: ${formatShortDate(fechaVenc)}`, 360, 174);
      ctx.fillText(
        `Jabas: ${lote.jabas_compradas} (${huevosPorJaba} u/j)`,
        620,
        174
      );

      // Línea divisoria
      ctx.strokeStyle = "#CBD5E1";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(38, 198);
      ctx.lineTo(862, 198);
      ctx.stroke();

      // Código de barras centrado con quiet zone
      const drawW = Math.min(810, barCanvas.width);
      const drawH = 190;
      const startX = (900 - drawW) / 2;
      ctx.drawImage(barCanvas, startX, 218, drawW, drawH);

      // Texto legible debajo del código de barras
      ctx.fillStyle = "#000000";
      ctx.font = "bold 36px monospace";
      const codeW = ctx.measureText(lote.codigo_barras).width;
      ctx.fillText(lote.codigo_barras, (900 - codeW) / 2, 462);

      ctx.fillStyle = "#475569";
      ctx.font = "16px sans-serif";
      const pieTxt = "Trazabilidad FEFO — Escanear antes de despachar o reclasificar";
      const pieW = ctx.measureText(pieTxt).width;
      ctx.fillText(pieTxt, (900 - pieW) / 2, 502);

      // Descargar PNG
      const dataUrl = canvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `sticker_${lote.codigo_barras}.png`;
      a.click();
      setDescargado(true);
    } catch (err) {
      console.error("Error generando PNG del sticker:", err);
    }
  };

  const handlePrint = async () => {
    if (typeof window === "undefined") return;
    try {
      const barcodeDataUrl = await generateBarcodeDataUrl(420, 95);
      const printWin = window.open("", "_blank", "width=900,height=700");
      if (!printWin) return;

      const badgeColor = isPrimera ? "#059669" : "#D97706";
      const badgeLabel = isPrimera ? "PRIMERA CALIDAD" : "CUARTA CALIDAD";
      const pageRule =
        formatoImpresion === "termica"
          ? "@page { size: 80mm 50mm; margin: 2mm; }"
          : "@page { size: A4; margin: 10mm; }";

      const gridStyle =
        formatoImpresion === "termica"
          ? "display: flex; flex-direction: column; gap: 4mm;"
          : "display: grid; grid-template-columns: repeat(2, 1fr); gap: 6mm;";

      const stickerHtml = `
        <div class="sticker">
          <div class="sticker-head" style="background:${badgeColor};">
            <span>HUEVOS DON LUCHO</span>
            <span>${badgeLabel}</span>
          </div>
          <div class="sticker-body">
            <div class="meta-row">
              <strong>Lote #${lote.compra_id}</strong>
              <span>Origen: ${lote.origen_galpon || "Granja"}</span>
            </div>
            <div class="meta-row">
              <span>Postura: <strong>${formatShortDate(lote.fecha_postura)}</strong></span>
              <span>Vence: <strong>${formatShortDate(fechaVenc)}</strong></span>
              <span>${lote.jabas_compradas} jabas</span>
            </div>
            <div class="barcode-wrap">
              <img src="${barcodeDataUrl}" alt="${lote.codigo_barras}" />
              <div class="barcode-text">${lote.codigo_barras}</div>
            </div>
          </div>
        </div>
      `;

      const stickers = Array.from({ length: Math.max(1, copias) })
        .map(() => stickerHtml)
        .join("");

      printWin.document.write(`
        <!DOCTYPE html>
        <html lang="es">
          <head>
            <meta charset="utf-8" />
            <title>Stickers ${lote.codigo_barras}</title>
            <style>
              ${pageRule}
              * { box-sizing: border-box; font-family: Arial, Helvetica, sans-serif; }
              body { margin: 0; padding: 0; background: #fff; color: #000; }
              .grid { ${gridStyle} }
              .sticker {
                border: 1.5px dashed #64748b;
                border-radius: 6px;
                overflow: hidden;
                background: #fff;
                page-break-inside: avoid;
              }
              .sticker-head {
                color: #fff;
                font-weight: 800;
                font-size: 11px;
                padding: 5px 8px;
                display: flex;
                justify-content: space-between;
                align-items: center;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
              }
              .sticker-body { padding: 6px 8px; }
              .meta-row {
                display: flex;
                justify-content: space-between;
                font-size: 10px;
                color: #1e293b;
                margin-bottom: 3px;
              }
              .barcode-wrap {
                text-align: center;
                margin-top: 4px;
                background: #fff;
              }
              .barcode-wrap img {
                max-width: 100%;
                height: 52px;
                object-fit: contain;
              }
              .barcode-text {
                font-family: monospace;
                font-weight: 800;
                font-size: 13px;
                letter-spacing: 0.5px;
                margin-top: 2px;
              }
            </style>
          </head>
          <body>
            <div class="grid">${stickers}</div>
            <script>
              window.onload = function() {
                setTimeout(function() { window.print(); }, 250);
              };
            </script>
          </body>
        </html>
      `);
      printWin.document.close();
    } catch (err) {
      console.error("Error preparando impresión:", err);
    }
  };

  return (
    <DialogModal
      isOpen={isOpen}
      onClose={onClose}
      title="Sticker de Trazabilidad Code-128"
      description="1 código único por lote diario de postura. Descarga en PNG o imprime copias en hoja adhesiva A4."
      maxWidth="lg"
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            Cerrar
          </Button>
          <Button
            type="button"
            onClick={handleDownloadPNG}
            className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <Download className="w-4 h-4" />
            <span>{descargado ? "PNG Descargado" : "Descargar Sticker (PNG)"}</span>
          </Button>
          <Button
            type="button"
            onClick={handlePrint}
            className="gap-1.5 bg-slate-900 hover:bg-slate-800 text-white"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir Stickers ({copias})</span>
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Vista previa realista */}
        <div className="rounded-xl border-2 border-slate-900 bg-white overflow-hidden shadow-md">
          <div
            className={`px-4 py-2 flex items-center justify-between text-white font-black text-xs ${
              isPrimera ? "bg-emerald-600" : "bg-amber-600"
            }`}
          >
            <span className="flex items-center gap-1.5">
              <QrCode className="w-4 h-4" />
              HUEVOS DON LUCHO
            </span>
            <span>{isPrimera ? "PRIMERA CALIDAD" : "CUARTA CALIDAD"}</span>
          </div>

          <div className="p-4 space-y-2 bg-white text-slate-900">
            <div className="flex flex-wrap justify-between text-xs font-bold gap-2">
              <span>Lote #{lote.compra_id}</span>
              <span className="text-slate-600">
                Origen: {lote.origen_galpon || "Recolección Granja"}
              </span>
            </div>
            <div className="flex flex-wrap justify-between text-xs text-slate-700 border-b border-slate-200 pb-2 gap-2">
              <span>
                F. Postura: <strong>{formatShortDate(lote.fecha_postura)}</strong>
              </span>
              <span>
                Vence: <strong>{formatShortDate(fechaVenc)}</strong>
              </span>
              <span>
                Jabas Lote: <strong>{lote.jabas_compradas}</strong> ({huevosPorJaba} u/j)
              </span>
            </div>

            <div className="flex flex-col items-center justify-center pt-1 bg-white">
              <svg ref={previewSvgRef} className="max-w-full h-auto" />
              <p className="font-mono font-black text-base tracking-wider text-black">
                {lote.codigo_barras}
              </p>
            </div>
          </div>
        </div>

        {descargado && (
          <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl">
            <CheckCircle2 className="w-4 h-4" />
            <span>Sticker guardado como sticker_{lote.codigo_barras}.png</span>
          </div>
        )}

        {/* Controles de impresión */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
          <div className="space-y-1">
            <Label className="text-xs font-bold uppercase text-slate-600">
              Copias a Imprimir
            </Label>
            <select
              value={copias}
              onChange={(e) => setCopias(Number(e.target.value))}
              className="w-full h-9 text-xs bg-white border border-slate-300 rounded-lg px-2.5 text-slate-800"
            >
              {[1, 2, 4, 6, 8, 10].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? "copia" : "copias"}
                </option>
              ))}
              {lote.jabas_compradas > 0 && ![1, 2, 4, 6, 8, 10].includes(lote.jabas_compradas) && (
                <option value={lote.jabas_compradas}>
                  {lote.jabas_compradas} copias (1 por jaba del lote)
                </option>
              )}
            </select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-bold uppercase text-slate-600">
              Formato de Papel
            </Label>
            <select
              value={formatoImpresion}
              onChange={(e) => setFormatoImpresion(e.target.value as "a4" | "termica")}
              className="w-full h-9 text-xs bg-white border border-slate-300 rounded-lg px-2.5 text-slate-800"
            >
              <option value="a4">Hoja Sticker A4 (2 col. con guías)</option>
              <option value="termica">Etiqueta Individual Térmica 80×50 mm</option>
            </select>
          </div>
        </div>
      </div>
    </DialogModal>
  );
}
