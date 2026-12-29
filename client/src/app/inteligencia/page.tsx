"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/utils";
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
import {
  BrainCircuit,
  RefreshCw,
  Flame,
  ShieldCheck,
  AlertTriangle,
  TrendingUp,
  Send,
  Sparkles,
  Download,
  FlaskConical,
  ArrowRight,
  Calendar,
  XCircle,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";

export default function InteligenciaPage() {
  const { success, error, info } = useToast();
  const [diagnostico, setDiagnostico] = useState<any>(null);
  const [tesis, setTesis] = useState<any>(null);
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (desde) params.set("desde", desde);
      if (hasta) params.set("hasta", hasta);

      const [diagData, tesisData] = await Promise.all([
        api.getDiagnosticoPrescriptivo(),
        api.getComparativaTesis(params.toString()),
      ]);
      setDiagnostico(diagData);
      setTesis(tesisData);
    } catch (err: any) {
      error(err.message || "Error al cargar el Motor Prescriptivo");
    } finally {
      setLoading(false);
    }
  }, [desde, hasta, error]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleActivarOferta = async (lote: any) => {
    setActionLoading(`oferta-${lote.compra_id}`);
    try {
      const res = await api.aplicarOfertaPrescriptiva({
        calidad_id: lote.calidad_id,
        descuento_pct: lote.descuento_sugerido_pct,
        duracion_horas: 24,
        motivo: `Oferta Frescura Rápida -${lote.descuento_sugerido_pct}% (Lote #${lote.compra_id})`,
        compra_id: lote.compra_id,
        jabas_en_riesgo: lote.jabas_riesgo_vencimiento,
        capital_en_riesgo: lote.capital_en_riesgo_soles,
        capital_recuperado_estimado: lote.capital_recuperable_optimo_soles,
      });
      success(res.message || "Oferta Flash activada en Tienda Online");
      await fetchAll();
    } catch (err: any) {
      error(err.message || "No se pudo activar la oferta");
    } finally {
      setActionLoading(null);
    }
  };

  const handleDesactivarOferta = async (calidadId: number) => {
    setActionLoading(`desactivar-${calidadId}`);
    try {
      const res = await api.aplicarOfertaPrescriptiva({
        calidad_id: calidadId,
        descuento_pct: 0,
      });
      info(res.message || "Promoción desactivada");
      await fetchAll();
    } catch (err: any) {
      error(err.message || "Error al desactivar promoción");
    } finally {
      setActionLoading(null);
    }
  };

  const handleNotificarTelegram = async () => {
    setActionLoading("telegram");
    try {
      const res = await api.notificarPrescriptivoTelegram();
      if (res.enviado) {
        success(res.detalle || "Alerta prescriptiva enviada a Telegram");
      } else {
        info(res.detalle || "Langflow no disponible, evento registrado localmente");
      }
      await fetchAll();
    } catch (err: any) {
      error(err.message || "Error al enviar alerta a Telegram");
    } finally {
      setActionLoading(null);
    }
  };

  const exportDatasetCSV = () => {
    const rows: any[] = tesis?.dataset_experimental || [];
    if (rows.length === 0) {
      error("No hay lotes registrados en el período para exportar");
      return;
    }
    const headers = Object.keys(rows[0]);
    const csvLines = [
      headers.join(","),
      ...rows.map((r) => headers.map((h) => `"${r[h] ?? ""}"`).join(",")),
    ].join("\n");

    // BOM UTF-8 (\uFEFF) para que Excel en español reconozca tildes y columnas
    const blob = new Blob(["\uFEFF" + csvLines], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "dataset_experimental_tesis_fefo.csv";
    a.click();
    URL.revokeObjectURL(url);
    success("Dataset CSV exportado con codificación UTF-8 para Excel / SPSS");
  };

  const resumen = diagnostico?.resumen;
  const demandas: any[] = diagnostico?.demandas_ewma || [];
  const lotesPrescriptivos: any[] = diagnostico?.lotes_prescriptivos || [];
  const promosActivas: any[] = diagnostico?.promociones_activas || [];
  const comparativa: any[] = tesis?.comparativa_escenarios || [];

  const velocidadPromedio =
    demandas.length > 0
      ? (
          demandas.reduce((s, d) => s + Number(d.velocidad_diaria_ewma || 0), 0) /
          demandas.length
        ).toFixed(2)
      : "0.00";

  return (
    <AppLayout>
      <div className="space-y-8">
        {/* Top Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900 flex items-center gap-2.5">
              <BrainCircuit className="w-6 h-6 text-emerald-600" />
              IA &amp; Motor Prescriptivo Anti-Merma
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Suavizamiento Exponencial (EWMA, &alpha;=0.35), Optimización de Cola FEFO y Laboratorio Experimental de Tesis
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={handleNotificarTelegram}
              disabled={actionLoading === "telegram"}
              variant="outline"
              size="sm"
              className="gap-1.5 border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {actionLoading === "telegram"
                  ? "Enviando..."
                  : "Enviar Alerta Prescriptiva a Telegram"}
              </span>
            </Button>

            <Button
              onClick={fetchAll}
              disabled={loading}
              size="sm"
              className="gap-2 bg-slate-900 hover:bg-slate-800 text-white"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>{loading ? "Analizando..." : "Recalcular"}</span>
            </Button>
          </div>
        </div>

        {/* SECCIÓN 1: Radar Predictivo EWMA & Cola FEFO */}
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border-emerald-100 bg-gradient-to-br from-white to-emerald-50/40">
              <CardContent className="p-5 flex items-start justify-between">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Velocidad Demanda (EWMA)
                  </p>
                  <p className="text-2xl font-black text-emerald-700 mt-1">
                    {velocidadPromedio} jabas/día
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Promedio entre {demandas.length} calidades
                  </p>
                </div>
                <div className="p-3 rounded-2xl bg-emerald-100 text-emerald-700">
                  <TrendingUp className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-rose-100 bg-gradient-to-br from-white to-rose-50/40">
              <CardContent className="p-5 flex items-start justify-between">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Capital Total en Riesgo
                  </p>
                  <p className="text-2xl font-black text-rose-700 mt-1">
                    {formatCurrency(resumen?.capital_total_en_riesgo_soles ?? 0)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {resumen?.lotes_en_riesgo ?? 0} lote(s) con riesgo de merma
                  </p>
                </div>
                <div className="p-3 rounded-2xl bg-rose-100 text-rose-700">
                  <AlertTriangle className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-amber-100 bg-gradient-to-br from-white to-amber-50/40">
              <CardContent className="p-5 flex items-start justify-between">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Capital Recuperable
                  </p>
                  <p className="text-2xl font-black text-amber-700 mt-1">
                    {formatCurrency(resumen?.capital_total_recuperable_soles ?? 0)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Mediante liquidación o reclasificación
                  </p>
                </div>
                <div className="p-3 rounded-2xl bg-amber-100 text-amber-700">
                  <Sparkles className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-emerald-200 bg-gradient-to-br from-white to-teal-50/40">
              <CardContent className="p-5 flex items-start justify-between">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Tasa de Merma Evitada
                  </p>
                  <p className="text-2xl font-black text-emerald-800 mt-1">
                    {resumen?.tasa_merma_evitada_pct ?? 100}%
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Eficiencia proyectada sobre cola FEFO
                  </p>
                </div>
                <div className="p-3 rounded-2xl bg-emerald-100 text-emerald-800">
                  <ShieldCheck className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Demanda por calidad + Promociones activas */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold text-slate-800">
                  Ritmo de Venta EWMA por Calidad (14 días)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {demandas.map((d) => (
                  <div
                    key={d.calidad_id}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900">{d.calidad_nombre}</p>
                      <p className="text-xs text-slate-500">
                        {d.jabas_vendidas_14d} jabas vendidas en {d.dias_con_ventas_14d} día(s) ·{" "}
                        {d.fuente_demanda === "historico_ewma"
                          ? "EWMA histórico"
                          : "Base referencial"}
                      </p>
                    </div>
                    <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 font-bold">
                      {d.velocidad_diaria_ewma} j/día
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <Flame className="w-4 h-4 text-amber-500" />
                  Promociones Activas en Tienda Online
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {promosActivas.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    No hay ofertas flash activas actualmente en /tienda.
                  </p>
                ) : (
                  promosActivas.map((p) => (
                    <div
                      key={p.calidad_id}
                      className="flex items-center justify-between p-3 rounded-xl bg-amber-50/70 border border-amber-200"
                    >
                      <div>
                        <p className="text-sm font-bold text-amber-950">
                          {p.calidad_nombre} (-{p.descuento_activo_pct}%)
                        </p>
                        <p className="text-xs text-amber-800">
                          {formatCurrency(p.precio_original)} &rarr;{" "}
                          <strong>{formatCurrency(p.precio_promocional)}</strong> / jaba
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={actionLoading === `desactivar-${p.calidad_id}`}
                        onClick={() => handleDesactivarOferta(p.calidad_id)}
                        className="text-xs border-rose-200 text-rose-700 hover:bg-rose-50 gap-1"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Desactivar
                      </Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        {/* SECCIÓN 2: Motor de Decisiones Prescriptivas (1 Clic) */}
        <Card className="border-amber-200/80">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              Motor de Decisiones Prescriptivas (Cola FEFO Vigente)
            </CardTitle>
            <p className="text-xs text-slate-500">
              Análisis determinista lote por lote con comparativa financiera en Soles y ejecución directa en 1 clic
            </p>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            {lotesPrescriptivos.length === 0 ? (
              <div className="text-center py-10 text-slate-500 text-sm">
                No hay lotes vigentes con stock en almacén para analizar.
              </div>
            ) : (
              lotesPrescriptivos.map((lote) => (
                <div
                  key={lote.compra_id}
                  className={`p-4 rounded-2xl border space-y-3 ${
                    lote.accion_recomendada === "MONITOREAR"
                      ? "bg-slate-50/70 border-slate-200"
                      : "bg-amber-50/40 border-amber-300"
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-black px-2 py-0.5 rounded-md bg-slate-900 text-white">
                          Lote #{lote.compra_id}
                        </span>
                        <h3 className="font-extrabold text-slate-900 text-sm">
                          {lote.calidad_nombre}
                        </h3>
                        <Badge
                          className={
                            lote.accion_recomendada === "MONITOREAR"
                              ? "bg-emerald-100 text-emerald-800 border-emerald-200 text-xs"
                              : "bg-rose-100 text-rose-800 border-rose-200 text-xs"
                          }
                        >
                          {lote.accion_recomendada === "OFERTA_FLASH"
                            ? `Sugerido: Oferta Flash -${lote.descuento_sugerido_pct}%`
                            : lote.accion_recomendada === "RECLASIFICACION_PREVENTIVA"
                            ? "Sugerido: Reclasificar a 4ta Calidad"
                            : "Rotación Óptima"}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">{lote.explicacion_matematica}</p>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-[11px] uppercase font-bold text-slate-400">
                        Stock Lote / Riesgo
                      </p>
                      <p className="text-sm font-black text-slate-900">
                        {lote.jabas_restantes.toFixed(2)}j &middot;{" "}
                        <span className="text-rose-600">
                          {lote.jabas_riesgo_vencimiento.toFixed(2)}j en riesgo
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Comparativa de 3 escenarios financieros */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-white border border-slate-200">
                      <p className="font-bold text-slate-500">1. Inacción (Vencimiento)</p>
                      <p className="text-base font-black text-rose-700 mt-0.5">
                        -{formatCurrency(lote.escenarios.inaccion_perdida_soles)}
                      </p>
                      <p className="text-[11px] text-slate-400">Pérdida total de capital en riesgo</p>
                    </div>

                    <div className="p-3 rounded-xl bg-white border border-emerald-200">
                      <p className="font-bold text-emerald-700">
                        2. Oferta Flash (-{lote.escenarios.oferta_flash.descuento_pct}%)
                      </p>
                      <p className="text-base font-black text-emerald-800 mt-0.5">
                        +{formatCurrency(lote.escenarios.oferta_flash.capital_recuperado_soles)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Precio jaba: {formatCurrency(lote.escenarios.oferta_flash.precio_oferta_jaba)}
                      </p>
                    </div>

                    <div className="p-3 rounded-xl bg-white border border-amber-200">
                      <p className="font-bold text-amber-800">3. Reclasificar a 4ta Calidad</p>
                      <p className="text-base font-black text-amber-900 mt-0.5">
                        {lote.escenarios.reclasificacion_cuarta.aplicable
                          ? `+${formatCurrency(
                              lote.escenarios.reclasificacion_cuarta.capital_recuperado_soles
                            )}`
                          : "No aplica"}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {lote.escenarios.reclasificacion_cuarta.aplicable
                          ? `Ref. ${formatCurrency(
                              lote.escenarios.reclasificacion_cuarta.precio_cuarta_jaba
                            )}/jaba`
                          : "Solo aplica a Primera Calidad"}
                      </p>
                    </div>
                  </div>

                  {/* Botones 1 clic */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      size="sm"
                      disabled={actionLoading === `oferta-${lote.compra_id}`}
                      onClick={() => handleActivarOferta(lote)}
                      className="gap-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                    >
                      <Flame className="w-3.5 h-3.5" />
                      <span>
                        {actionLoading === `oferta-${lote.compra_id}`
                          ? "Activando..."
                          : `Activar Oferta Flash (-${lote.descuento_sugerido_pct}%) en Tienda`}
                      </span>
                    </Button>

                    {lote.tipo_calidad === "primera" && (
                      <Link
                        href="/limpieza"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                      >
                        <span>Ir a Reclasificación Preventiva</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    )}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* SECCIÓN 3: Laboratorio & Evidencia Experimental de Tesis */}
        <Card>
          <CardHeader className="pb-3 border-b border-slate-100 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-emerald-600" />
                Laboratorio &amp; Evidencia Experimental de Tesis
              </CardTitle>
              <p className="text-xs text-slate-500 mt-0.5">
                Comparativa cuantitativa entre despacho tradicional (sin FEFO), FEFO Estático y FEFO + Motor Prescriptivo
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200 text-xs">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span className="font-semibold text-slate-500">De:</span>
                <input
                  type="date"
                  value={desde}
                  onChange={(e) => setDesde(e.target.value)}
                  aria-label="Fecha inicial tesis"
                  className="bg-transparent text-xs text-slate-700 focus:outline-none"
                />
                <span className="text-slate-300">|</span>
                <span className="font-semibold text-slate-500">A:</span>
                <input
                  type="date"
                  value={hasta}
                  onChange={(e) => setHasta(e.target.value)}
                  aria-label="Fecha final tesis"
                  className="bg-transparent text-xs text-slate-700 focus:outline-none"
                />
              </div>

              <Button
                onClick={exportDatasetCSV}
                size="sm"
                className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exportar Dataset CSV para SPSS / Tesis</span>
              </Button>
            </div>
          </CardHeader>

          <CardContent className="pt-5 space-y-6">
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={comparativa}
                  margin={{ top: 10, right: 20, left: 0, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="escenario" stroke="#64748b" fontSize={11} tickLine={false} />
                  <YAxis stroke="#64748b" fontSize={11} tickLine={false} />
                  <Tooltip />
                  <Legend verticalAlign="top" height={36} iconType="circle" />
                  <Bar
                    dataKey="indice_rotacion_oportuna_pct"
                    name="Rotación Oportuna (%)"
                    fill="#059669"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="tasa_merma_fisica_pct"
                    name="Tasa de Merma (%)"
                    fill="#e11d48"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Escenario Experimental</TableHead>
                  <TableHead>Tasa Merma Física</TableHead>
                  <TableHead>Pérdida por Merma</TableHead>
                  <TableHead>Rotación Oportuna</TableHead>
                  <TableHead>Capital Recuperado</TableHead>
                  <TableHead>Margen Neto Ajustado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {comparativa.map((row) => (
                  <TableRow key={row.clave}>
                    <TableCell className="font-bold text-slate-900">{row.escenario}</TableCell>
                    <TableCell className="font-semibold text-rose-700">
                      {row.tasa_merma_fisica_pct}%
                    </TableCell>
                    <TableCell className="text-rose-600">
                      {formatCurrency(row.perdida_monetaria_merma_soles)}
                    </TableCell>
                    <TableCell className="font-bold text-emerald-700">
                      {row.indice_rotacion_oportuna_pct}%
                    </TableCell>
                    <TableCell className="font-bold text-amber-700">
                      {formatCurrency(row.capital_recuperado_soles)}
                    </TableCell>
                    <TableCell className="font-black text-slate-900">
                      {formatCurrency(row.margen_neto_ajustado_soles)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
