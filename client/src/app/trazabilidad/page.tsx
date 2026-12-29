"use client";

import { useState, useEffect, useCallback } from "react";
import { api } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/utils";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { useToast } from "@/components/ui/toast-notification";
import AppLayout from "@/app/layout-wrapper";
import { BarcodeScannerBar, normalizeBarcodeClient } from "@/components/barcode-scanner-bar";
import { BarcodeStickerModal, StickerLoteData } from "@/components/barcode-sticker-modal";
import {
  QrCode,
  ShieldCheck,
  AlertTriangle,
  ScanBarcode,
  Download,
  RefreshCw,
  Clock,
  Sparkles,
  TrendingUp,
  CheckCircle2,
  Ban,
} from "lucide-react";

export default function TrazabilidadPage() {
  const { success, error } = useToast();
  const [scanData, setScanData] = useState<any | null>(null);
  const [metricas, setMetricas] = useState<any | null>(null);
  const [lotes, setLotes] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [stickerLote, setStickerLote] = useState<StickerLoteData | null>(null);

  const loadMetricasYLotes = useCallback(async () => {
    setLoading(true);
    try {
      const [m, l] = await Promise.all([
        api.getTrazabilidadMetricas(),
        api.getLotes().catch(() => []),
      ]);
      setMetricas(m);
      setLotes(l || []);
    } catch (err: any) {
      error(err.message || "Error al cargar métricas de trazabilidad");
    } finally {
      setLoading(false);
    }
  }, [error]);

  useEffect(() => {
    loadMetricasYLotes();
  }, [loadMetricasYLotes]);

  // Leer ?codigo=... de la URL solo en cliente (compatible con static export)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const codigoParam = params.get("codigo");
    if (codigoParam) {
      const clean = normalizeBarcodeClient(codigoParam);
      api
        .scanBarcode(clean, "CONSULTA")
        .then((res) => {
          setScanData(res);
          loadMetricasYLotes();
        })
        .catch((err: any) => error(err.message || "Código no encontrado"));
    }
  }, [loadMetricasYLotes, error]);

  const exportEventosCSV = () => {
    const rows: any[] = metricas?.eventos_recientes || [];
    if (rows.length === 0) {
      error("No hay eventos de escaneo registrados para exportar");
      return;
    }
    const headers = Object.keys(rows[0]);
    const csv = [
      headers.join(","),
      ...rows.map((r) => headers.map((h) => `"${r[h] ?? ""}"`).join(",")),
    ].join("\n");

    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "evidencia_poka_yoke_fefo_tesis.csv";
    a.click();
    URL.revokeObjectURL(url);
    success("Dataset de eventos Poka-Yoke exportado en CSV (UTF-8)");
  };

  const getResultadoBadge = (resultado: string) => {
    switch (resultado) {
      case "OPTIMO_FEFO":
        return (
          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[11px] font-bold">
            OPTIMO_FEFO
          </Badge>
        );
      case "ALERTA_VIOLACION_FEFO":
        return (
          <Badge className="bg-amber-100 text-amber-800 border-amber-300 text-[11px] font-bold">
            ALERTA_VIOLACION_FEFO
          </Badge>
        );
      case "BLOQUEADO_VENCIDO":
        return (
          <Badge className="bg-rose-100 text-rose-800 border-rose-300 text-[11px] font-bold">
            BLOQUEADO_VENCIDO
          </Badge>
        );
      default:
        return (
          <Badge className="bg-slate-100 text-slate-700 border-slate-200 text-[11px] font-bold">
            {resultado}
          </Badge>
        );
    }
  };

  const lote = scanData?.lote;
  const limpiezas: any[] = scanData?.historial?.limpiezas || [];
  const ventas: any[] = scanData?.historial?.ventas || [];

  return (
    <AppLayout>
      <div className="space-y-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900 flex items-center gap-2.5">
              <ScanBarcode className="w-6 h-6 text-emerald-600" />
              Trazabilidad Física Code-128 &amp; Stickers
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Escaneo de lotes por postura, línea de tiempo completa y evidencia Poka-Yoke FEFO para tesis
            </p>
          </div>

          <Button
            onClick={loadMetricasYLotes}
            disabled={loading}
            size="sm"
            className="gap-2 bg-slate-900 hover:bg-slate-800 text-white"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Actualizar</span>
          </Button>
        </div>

        {/* Escáner central */}
        <BarcodeScannerBar
          operacion="CONSULTA"
          lotesPrueba={lotes.filter((l) => l.codigo_barras)}
          onScanError={(msg) => error(msg)}
          onScanResult={(res) => {
            setScanData(res);
            loadMetricasYLotes();
          }}
        />

        {/* Ficha & Línea de Tiempo del Lote Escaneado */}
        {lote && (
          <Card className="border-emerald-200">
            <CardHeader className="pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-black px-2.5 py-1 rounded-md bg-slate-900 text-white">
                    {lote.codigo_barras}
                  </span>
                  <CardTitle className="text-lg font-extrabold text-slate-900">
                    Lote #{lote.compra_id} — {lote.calidad_nombre}
                  </CardTitle>
                  {getResultadoBadge(scanData.resultado)}
                </div>
                <p className="text-xs text-slate-600 mt-1">{scanData.detalle}</p>
              </div>

              <Button
                size="sm"
                onClick={() =>
                  setStickerLote({
                    compra_id: lote.compra_id,
                    codigo_barras: lote.codigo_barras,
                    calidad_nombre: lote.calidad_nombre,
                    origen_galpon: lote.origen_galpon,
                    fecha_postura: lote.fecha_postura,
                    fecha_vencimiento: lote.fecha_vencimiento_max,
                    jabas_compradas: lote.jabas_compradas,
                    huevos_por_jaba: lote.huevos_por_jaba,
                  })
                }
                className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <QrCode className="w-4 h-4" />
                <span>Sticker PNG / A4</span>
              </Button>
            </CardHeader>

            <CardContent className="pt-5 space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-slate-400 font-bold uppercase text-[10px]">Origen / Postura</p>
                  <p className="font-bold text-slate-900 mt-0.5">{lote.origen_galpon}</p>
                  <p className="text-slate-500">{formatDate(lote.fecha_postura)}</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-slate-400 font-bold uppercase text-[10px]">Vencimiento</p>
                  <p className="font-bold text-slate-900 mt-0.5">
                    {formatDate(lote.fecha_vencimiento_max)}
                  </p>
                  <p className="text-slate-500">{lote.dias_restantes_min} días restantes</p>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <p className="text-emerald-700 font-bold uppercase text-[10px]">Stock Restante</p>
                  <p className="font-black text-emerald-800 text-base mt-0.5">
                    {Number(lote.jabas_restantes).toFixed(2)} jabas
                  </p>
                  <p className="text-emerald-700">
                    ~{Number(lote.huevos_restantes).toLocaleString()} huevos
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                  <p className="text-amber-800 font-bold uppercase text-[10px]">
                    Vendidas / Merma
                  </p>
                  <p className="font-bold text-amber-900 mt-0.5">
                    {Number(lote.jabas_vendidas).toFixed(2)}j vendidas
                  </p>
                  <p className="text-rose-700">{Number(lote.jabas_rotas).toFixed(2)}j merma</p>
                </div>
              </div>

              {/* Línea de tiempo del lote */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-800">
                  Línea de Tiempo de Trazabilidad del Lote
                </h3>
                <div className="space-y-2 border-l-2 border-emerald-300 pl-4 ml-2 text-xs">
                  <div className="relative">
                    <span className="font-bold text-emerald-800 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Recolección / Ingreso (#{lote.compra_id}) — {formatDate(lote.fecha_compra)}
                    </span>
                    <p className="text-slate-600">
                      {lote.jabas_compradas} jabas ingresadas ({lote.calidad_nombre}) · Postura:{" "}
                      {formatDate(lote.fecha_postura)} · Origen: {lote.origen_galpon}
                    </p>
                  </div>

                  {limpiezas.map((lim: any) => (
                    <div key={`lim-${lim.id}`} className="relative pt-1">
                      <span className="font-bold text-amber-700 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        {lim.tipo === "reclasificacion" ? "Reclasificación" : "Merma"} —{" "}
                        {formatDate(lim.fecha)}
                      </span>
                      <p className="text-slate-600">
                        -{Number(lim.jabas_rotas_equivalente).toFixed(2)} jabas ({lim.huevos_rotos} u.) ·{" "}
                        {lim.observaciones || "Sin observaciones"}
                      </p>
                    </div>
                  ))}

                  {ventas.map((v: any) => (
                    <div key={`ven-${v.id}`} className="relative pt-1">
                      <span className="font-bold text-slate-900 flex items-center gap-1.5">
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                        Venta / Despacho #{v.id} — {formatDate(v.fecha)}
                      </span>
                      <p className="text-slate-600">
                        {v.cantidad_unidades} {v.unidad_medida} ({Number(v.cantidad_jabas).toFixed(2)}j) ·{" "}
                        {formatCurrency(Number(v.total))} · Cliente: {v.cliente || "Mostrador"}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Evidencia Poka-Yoke FEFO para Tesis */}
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border-emerald-100 bg-gradient-to-br from-white to-emerald-50/30">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold uppercase text-slate-400">Lotes Codificados</p>
                  <p className="text-2xl font-black text-emerald-700 mt-0.5">
                    {metricas?.lotes_codificados ?? 0} / {metricas?.total_lotes ?? 0}
                  </p>
                </div>
                <div className="p-3 rounded-2xl bg-emerald-100 text-emerald-700">
                  <QrCode className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-emerald-200 bg-gradient-to-br from-white to-teal-50/30">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold uppercase text-slate-400">Cumplimiento FEFO</p>
                  <p className="text-2xl font-black text-emerald-800 mt-0.5">
                    {metricas?.cumplimiento_fefo_pct ?? 100}%
                  </p>
                </div>
                <div className="p-3 rounded-2xl bg-emerald-100 text-emerald-800">
                  <ShieldCheck className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-amber-200 bg-gradient-to-br from-white to-amber-50/30">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold uppercase text-slate-400">
                    Errores Interceptados
                  </p>
                  <p className="text-2xl font-black text-amber-700 mt-0.5">
                    {metricas?.errores_interceptados ?? 0}
                  </p>
                </div>
                <div className="p-3 rounded-2xl bg-amber-100 text-amber-700">
                  <AlertTriangle className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-rose-100 bg-gradient-to-br from-white to-rose-50/30">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold uppercase text-slate-400">Vencidos Bloqueados</p>
                  <p className="text-2xl font-black text-rose-700 mt-0.5">
                    {metricas?.lotes_vencidos_bloqueados ?? 0}
                  </p>
                </div>
                <div className="p-3 rounded-2xl bg-rose-100 text-rose-700">
                  <Ban className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <CardTitle className="text-base font-bold">
                  Evidencia Poka-Yoke FEFO para Tesis (Historial de Escaneos)
                </CardTitle>
                <p className="text-xs text-slate-500 mt-0.5">
                  Auditoría automática de cada verificación física por código de barras
                </p>
              </div>
              <Button
                onClick={exportEventosCSV}
                size="sm"
                className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exportar CSV para Tesis (UTF-8)</span>
              </Button>
            </CardHeader>

            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Código Escaneado</TableHead>
                    <TableHead>Operación</TableHead>
                    <TableHead>Resultado Poka-Yoke</TableHead>
                    <TableHead>Detalle</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(metricas?.eventos_recientes || []).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-10 text-slate-400 text-xs">
                        <Clock className="w-8 h-8 mx-auto mb-2 opacity-40" />
                        Aún no se registran eventos de escaneo.
                      </TableCell>
                    </TableRow>
                  ) : (
                    (metricas?.eventos_recientes || []).map((ev: any) => (
                      <TableRow key={ev.id}>
                        <TableCell className="text-xs text-slate-600 whitespace-nowrap">
                          {formatDate(ev.fecha)}
                        </TableCell>
                        <TableCell className="font-mono text-xs font-bold text-slate-800">
                          {ev.codigo_barras}
                        </TableCell>
                        <TableCell className="text-xs font-semibold text-slate-700">
                          {ev.operacion}
                        </TableCell>
                        <TableCell>{getResultadoBadge(ev.resultado)}</TableCell>
                        <TableCell className="text-xs text-slate-600 max-w-md truncate">
                          {ev.detalle || "-"}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>

        <BarcodeStickerModal
          isOpen={Boolean(stickerLote)}
          onClose={() => setStickerLote(null)}
          lote={stickerLote}
        />
      </div>
    </AppLayout>
  );
}
