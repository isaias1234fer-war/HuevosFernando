"use client";

import { useState, useEffect, useRef } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DialogModal } from "@/components/ui/dialog-modal";
import { Camera, Barcode, Search } from "lucide-react";

export function normalizeBarcodeClient(raw: string): string {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/['\/_ ]+/g, "-");
}

function playBeep(ok: boolean) {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (ok) {
      osc.frequency.value = 1046; // Tono agudo (OPTIMO_FEFO)
      gain.gain.value = 0.08;
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } else {
      osc.frequency.value = 260; // Doble tono grave (ALERTA / BLOQUEADO)
      gain.gain.value = 0.1;
      osc.start();
      osc.stop(ctx.currentTime + 0.28);
    }
  } catch {}
}

interface BarcodeScannerBarProps {
  operacion: "RECEPCION" | "VENTA" | "DESPACHO_PEDIDO" | "LIMPIEZA" | "CONSULTA";
  onScanResult: (scanResponse: any) => void;
  onScanError?: (msg: string) => void;
  lotesPrueba?: { compra_id: number; codigo_barras: string; calidad_nombre: string; dias_restantes_min?: number }[];
  placeholder?: string;
}

export function BarcodeScannerBar({
  operacion,
  onScanResult,
  onScanError,
  lotesPrueba = [],
  placeholder = "Escanea con pistola USB o escribe código (ej. HDL-P1-...)",
}: BarcodeScannerBarProps) {
  const [codigoInput, setCodigoInput] = useState("");
  const [scanning, setScanning] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scannerInstanceRef = useRef<any>(null);

  const executeScan = async (rawCode: string) => {
    const clean = normalizeBarcodeClient(rawCode);
    if (!clean) return;
    setScanning(true);
    try {
      const res = await api.scanBarcode(clean, operacion);
      playBeep(res?.resultado === "OPTIMO_FEFO");
      onScanResult(res);
      setCodigoInput("");
      setTimeout(() => inputRef.current?.focus(), 60);
    } catch (err: any) {
      playBeep(false);
      if (onScanError) onScanError(err.message || "Código no encontrado");
    } finally {
      setScanning(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeScan(codigoInput);
  };

  // Cámara con html5-qrcode (import dinámico exclusivo en cliente)
  useEffect(() => {
    if (!cameraOpen) return;
    let active = true;
    setCameraError("");

    (async () => {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (!active) return;
        const scanner = new Html5Qrcode("hdl-qr-reader");
        scannerInstanceRef.current = scanner;

        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 280, height: 140 } },
          (decodedText: string) => {
            if (!active) return;
            active = false;
            scanner
              .stop()
              .catch(() => {})
              .finally(() => {
                setCameraOpen(false);
                void executeScan(decodedText);
              });
          },
          () => {}
        );
      } catch (err: any) {
        if (active) {
          setCameraError(
            err?.message || "No se pudo acceder a la cámara. Verifica permisos del navegador."
          );
        }
      }
    })();

    return () => {
      active = false;
      if (scannerInstanceRef.current) {
        scannerInstanceRef.current.stop().catch(() => {});
        scannerInstanceRef.current = null;
      }
    };
  }, [cameraOpen]);

  return (
    <div className="bg-white border border-emerald-200/80 rounded-2xl p-3.5 shadow-xs space-y-2.5">
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <div className="relative flex-1">
          <Barcode className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            ref={inputRef}
            value={codigoInput}
            onChange={(e) => setCodigoInput(normalizeBarcodeClient(e.target.value))}
            placeholder={placeholder}
            className="pl-9 font-mono text-xs h-10 bg-slate-50 border-slate-200"
            disabled={scanning}
          />
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="submit"
            disabled={scanning || !codigoInput.trim()}
            size="sm"
            className="h-10 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
          >
            <Search className="w-3.5 h-3.5" />
            <span>{scanning ? "Validando..." : "Validar FEFO"}</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setCameraOpen(true)}
            className="h-10 gap-1.5 border-slate-300 text-slate-700"
          >
            <Camera className="w-4 h-4 text-emerald-600" />
            <span className="hidden sm:inline">Cámara</span>
          </Button>

          {lotesPrueba.length > 0 && (
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) void executeScan(e.target.value);
              }}
              aria-label="Probar lote activo"
              className="h-10 text-xs bg-slate-50 border border-slate-200 rounded-lg px-2 text-slate-700 max-w-[170px]"
            >
              <option value="">Probar lote...</option>
              {lotesPrueba.map((l) => (
                <option key={l.compra_id} value={l.codigo_barras}>
                  #{l.compra_id} ({l.codigo_barras})
                </option>
              ))}
            </select>
          )}
        </div>
      </form>

      <DialogModal
        isOpen={cameraOpen}
        onClose={() => setCameraOpen(false)}
        title="Escanear Código de Barras con Cámara"
        description="Apunta la cámara al código Code-128 del sticker del lote"
        maxWidth="md"
        footer={
          <Button type="button" variant="outline" onClick={() => setCameraOpen(false)}>
            Cerrar Cámara
          </Button>
        }
      >
        <div className="space-y-3">
          {cameraError ? (
            <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 p-3 rounded-xl">
              {cameraError}
            </p>
          ) : (
            <div id="hdl-qr-reader" className="w-full rounded-xl overflow-hidden bg-slate-900 min-h-[240px]" />
          )}
        </div>
      </DialogModal>
    </div>
  );
}
