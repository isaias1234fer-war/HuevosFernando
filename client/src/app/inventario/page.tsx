"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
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
import { BarcodeStickerModal, StickerLoteData } from "@/components/barcode-sticker-modal";
import {
  Package,
  RefreshCw,
  Egg,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Ban,
  ShoppingCart,
  TrendingUp,
  Layers,
  QrCode,
  Activity,
} from "lucide-react";

export default function InventarioPage() {
  const { error } = useToast();
  const [inventario, setInventario] = useState<any[]>([]);
  const [lotes, setLotes] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [filtroCalidad, setFiltroCalidad] = useState<string>("todas");
  const [filtroEstado, setFiltroEstado] = useState<string>("todos");
  const [stickerLote, setStickerLote] = useState<StickerLoteData | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [invData, lotesData] = await Promise.all([
        api.getInventario(),
        api.getLotes(),
      ]);
      setInventario(invData || []);
      // Ordenar FEFO: menor dias_restantes_min primero
      const ordenados = [...(lotesData || [])].sort(
        (a: any, b: any) => (a.dias_restantes_min ?? 999) - (b.dias_restantes_min ?? 999)
      );
      setLotes(ordenados);
    } catch {
      error("Error al cargar el inventario y los lotes");
    } finally {
      setLoading(false);
    }
  }, [error]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const lotesFiltrados = lotes.filter((l) => {
    if (filtroCalidad !== "todas" && String(l.calidad_id) !== filtroCalidad) return false;
    if (filtroEstado !== "todos" && l.estado !== filtroEstado) return false;
    return true;
  });

  const totalJabasDisponibles = inventario.reduce(
    (s, i) => s + Math.max(0, Number(i.disponible_jabas || 0)),
    0
  );
  const totalPorVencer = lotes
    .filter((l) => l.estado === "por_vencer")
    .reduce((s, l) => s + Number(l.jabas_restantes || 0), 0);
  const totalVencidas = lotes
    .filter((l) => l.estado === "vencido")
    .reduce((s, l) => s + Number(l.jabas_restantes || 0), 0);

  const getEstadoBadge = (estado: string, diasMin: number) => {
    if (estado === "vencido") {
      return (
        <Badge className="bg-rose-100 text-rose-800 border-rose-300 text-xs font-bold gap-1">
          <Ban className="w-3 h-3" />
          Vencido ({diasMin}d)
        </Badge>
      );
    }
    if (estado === "por_vencer") {
      return (
        <Badge className="bg-amber-100 text-amber-800 border-amber-300 text-xs font-bold gap-1">
          <AlertTriangle className="w-3 h-3" />
          Por Vencer ({diasMin}d)
        </Badge>
      );
    }
    return (
      <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-xs font-bold gap-1">
        <CheckCircle2 className="w-3 h-3" />
        Vigente ({diasMin}d)
      </Badge>
    );
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Top Header Card */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900 flex items-center gap-2.5">
              <Package className="w-6 h-6 text-emerald-600" />
              Inventario &amp; Control de Lotes (FEFO)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Stock real por calidad y lotes activos ordenados por prioridad de vencimiento (primero en vencer, primero en salir)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/compras"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 px-3 py-2 rounded-xl transition-colors"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>Ir a Compras</span>
            </Link>
            <Link
              href="/ventas"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-2 rounded-xl transition-colors"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Despachar Venta</span>
            </Link>
            <Button
              onClick={fetchData}
              disabled={loading}
              size="sm"
              className="gap-2 bg-slate-900 hover:bg-slate-800 text-white"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>{loading ? "Actualizando..." : "Actualizar"}</span>
            </Button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="border-emerald-100 bg-gradient-to-br from-white to-emerald-50/30">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Stock Total Disponible
                </p>
                <p className="text-2xl font-black text-emerald-700 mt-0.5">
                  {totalJabasDisponibles.toFixed(2)} jabas
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {lotes.length} lote(s) activo(s) en almacén
                </p>
              </div>
              <div className="p-3 rounded-2xl bg-emerald-100 text-emerald-700">
                <Layers className="w-6 h-6" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-amber-100 bg-gradient-to-br from-white to-amber-50/30">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Por Vencer (&le; 5 días)
                </p>
                <p className="text-2xl font-black text-amber-700 mt-0.5">
                  {totalPorVencer.toFixed(2)} jabas
                </p>
                <p className="text-xs text-amber-600 mt-0.5">
                  Prioridad máxima de despacho FEFO
                </p>
              </div>
              <div className="p-3 rounded-2xl bg-amber-100 text-amber-700">
                <Clock className="w-6 h-6" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-rose-100 bg-gradient-to-br from-white to-rose-50/30">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Stock Vencido
                </p>
                <p className="text-2xl font-black text-rose-700 mt-0.5">
                  {totalVencidas.toFixed(2)} jabas
                </p>
                <p className="text-xs text-rose-500 mt-0.5">
                  Requiere baja en Limpieza &amp; Merma
                </p>
              </div>
              <div className="p-3 rounded-2xl bg-rose-100 text-rose-700">
                <Ban className="w-6 h-6" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Stock por Calidad Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {inventario.map((item) => {
            const disponible = Math.max(0, Number(item.disponible_jabas || 0));
            const huevosPorJaba = item.huevos_por_jaba || 360;
            const isPrimera = item.calidad_nombre?.toLowerCase().includes("primera");

            return (
              <Card
                key={item.calidad_id}
                className={
                  isPrimera
                    ? "border-emerald-200 bg-gradient-to-br from-white to-emerald-50/20"
                    : "border-amber-200 bg-gradient-to-br from-white to-amber-50/20"
                }
              >
                <CardHeader className="pb-2 flex flex-row items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`p-2 rounded-xl text-white ${isPrimera ? "bg-emerald-600" : "bg-amber-500"
                        }`}
                    >
                      <Egg className="w-4 h-4" />
                    </div>
                    <div>
                      <CardTitle className="text-base font-extrabold text-slate-900">
                        {item.calidad_nombre}
                      </CardTitle>
                      <p className="text-xs text-slate-500">
                        Precio venta: {formatCurrency(item.precio_venta_jaba)} / jaba
                      </p>
                    </div>
                  </div>
                  <Badge
                    className={
                      disponible > 0
                        ? "bg-emerald-100 text-emerald-800 border-emerald-200 text-xs font-bold"
                        : "bg-slate-100 text-slate-600 border-slate-200 text-xs font-bold"
                    }
                  >
                    {disponible > 0 ? `${disponible.toFixed(2)} jabas` : "Sin Stock"}
                  </Badge>
                </CardHeader>
                <CardContent className="pt-2">
                  <div className="grid grid-cols-4 gap-2 text-center bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-400">Compradas</p>
                      <p className="text-sm font-black text-slate-700">
                        {item.total_compradas_jabas}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-400">Vendidas</p>
                      <p className="text-sm font-black text-emerald-700">
                        {Number(item.total_vendidas_jabas || 0).toFixed(2)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-400">Merma/Recl.</p>
                      <p className="text-sm font-black text-rose-600">
                        {Number(item.total_rotas_jabas || 0).toFixed(2)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-400">Huevos Disp.</p>
                      <p className="text-sm font-black text-slate-900">
                        {Math.round(disponible * huevosPorJaba).toLocaleString()}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Lotes Activos Table (FEFO) */}
        <Card>
          <CardHeader className="pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold">
                Detalle de Lotes Activos (Orden FEFO)
              </CardTitle>
              <p className="text-xs text-slate-500 mt-0.5">
                Los lotes con menos días restantes se descuentan automáticamente primero
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filtroCalidad}
                onChange={(e) => setFiltroCalidad(e.target.value)}
                aria-label="Filtrar por calidad"
                className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-700 focus:outline-none"
              >
                <option value="todas">Todas las calidades</option>
                {inventario.map((i) => (
                  <option key={i.calidad_id} value={String(i.calidad_id)}>
                    {i.calidad_nombre}
                  </option>
                ))}
              </select>

              <select
                value={filtroEstado}
                onChange={(e) => setFiltroEstado(e.target.value)}
                aria-label="Filtrar por estado"
                className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-700 focus:outline-none"
              >
                <option value="todos">Todos los estados</option>
                <option value="vigente">Vigentes</option>
                <option value="por_vencer">Por Vencer (&le; 5d)</option>
                <option value="vencido">Vencidos</option>
              </select>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            {loading ? (
              <div className="text-center py-14 text-slate-400 text-sm">
                Cargando lotes del almacén...
              </div>
            ) : lotesFiltrados.length === 0 ? (
              <div className="text-center py-14 text-slate-400">
                <Package className="w-12 h-12 mx-auto mb-3 text-slate-300" />
                <p className="font-bold text-slate-700 text-base">
                  No hay lotes activos con stock
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Registra una nueva compra en el módulo Compras para abastecer el inventario.
                </p>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Lote / Código</TableHead>
                    <TableHead>Calidad</TableHead>
                    <TableHead>Fecha Postura</TableHead>
                    <TableHead>Stock Restante</TableHead>
                    <TableHead>Huevos Aprox.</TableHead>
                    <TableHead>Vida Útil</TableHead>
                    <TableHead>Estado FEFO</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lotesFiltrados.map((lote) => (
                    <TableRow key={lote.compra_id}>
                      <TableCell>
                        <div className="font-mono text-xs font-bold text-slate-700">
                          #{lote.compra_id}
                        </div>
                        {lote.codigo_barras && (
                          <div className="font-mono text-[11px] font-semibold text-emerald-700">
                            {lote.codigo_barras}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="font-semibold text-slate-900">
                        {lote.calidad_nombre}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">
                        {formatDate(lote.fecha_postura)}
                      </TableCell>
                      <TableCell className="font-bold text-emerald-700">
                        {Number(lote.jabas_restantes).toFixed(2)} jabas
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">
                        {Number(lote.huevos_restantes || 0).toLocaleString()} uds.
                      </TableCell>
                      <TableCell className="w-40">
                        <div className="space-y-1">
                          <div className="flex justify-between text-[10px] text-slate-500 font-semibold">
                            <span>Día {lote.dias_transcurridos}</span>
                            <span>Máx {lote.dias_conservacion_max}d</span>
                          </div>
                          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${lote.estado === "vencido"
                                ? "bg-rose-500"
                                : lote.estado === "por_vencer"
                                  ? "bg-amber-500"
                                  : "bg-emerald-500"
                                }`}
                              style={{
                                width: `${Math.min(100, Math.max(6, 100 - (lote.porcentaje_vida || 0)))}%`,
                              }}
                            />
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        {getEstadoBadge(lote.estado, lote.dias_restantes_min)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {lote.codigo_barras && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-xs gap-1"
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
                              >
                                <QrCode className="w-3 h-3" />
                                Sticker
                              </Button>
                              <Link
                                href={`/trazabilidad?codigo=${encodeURIComponent(lote.codigo_barras)}`}
                                className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold"
                              >
                                <Activity className="w-3 h-3" />
                                Trazabilidad
                              </Link>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <BarcodeStickerModal
          isOpen={Boolean(stickerLote)}
          onClose={() => setStickerLote(null)}
          lote={stickerLote}
        />
      </div>
    </AppLayout>
  );
}

