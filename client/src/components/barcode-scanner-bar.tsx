"use client";

import { useState, useEffect, useRef, useId } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DialogModal } from "@/components/ui/dialog-modal";
import { Camera, Barcode, Search, ImageUp, RefreshCw } from "lucide-react";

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
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      ctx.close().catch(() => {});
    };

    if (ok) {
      osc.frequency.value = 1046; // Tono agudo (OPTIMO_FEFO)
      gain.gain.value = 0.08;
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } else {
      osc.frequency.value = 260; // Tono grave (ALERTA / BLOQUEADO)
      gain.gain.value = 0.1;
      osc.start();
      osc.stop(ctx.currentTime + 0.28);
    }
  } catch {}
}

/**
 * Detiene una instancia de Html5Qrcode de forma 100% segura.
 * Nota crítica: Html5Qrcode.prototype.stop() lanza una excepción SÍNCRONA
 * (string "Cannot stop, scanner is not running or paused.") si el estado no es SCANNING/PAUSED.
 */
async function safeStopScanner(scanner: any): Promise<void> {
  if (!scanner) return;
  try {
    const state = typeof scanner.getState === "function" ? scanner.getState() : 0;
    // En html5-qrcode: 2 = SCANNING, 3 = PAUSED
    if (state === 2 || state === 3) {
      await scanner.stop();
    }
  } catch {
    // Ignorar cualquier throw síncrono o rechazo asíncrono al detener
  }
  try {
    if (typeof scanner.clear === "function") {
      scanner.clear();
    }
  } catch {
    // Ignorar errores de limpieza DOM
  }
}

function pickPreferredBackCamera(cameras: { id: string; label: string }[]): string {
  if (!cameras || cameras.length === 0) return "";
  const backCameras = cameras.filter((c) =>
    /back|rear|trasera|posterior|environment/i.test(c.label || "")
  );
  if (backCameras.length > 0) {
    // En celulares multicámara (ej. Xiaomi POCO M5s), evitar gran angular/macro si existe la principal "0"
    const mainBack =
      backCameras.find(
        (c) =>
          !/wide|ultra|macro|depth|tele/i.test(c.label || "") &&
          /0|main|principal/i.test(c.label || "")
      ) ||
      backCameras.find((c) => !/wide|ultra|macro|depth/i.test(c.label || "")) ||
      backCameras[0];
    return mainBack.id;
  }
  return cameras[cameras.length - 1].id;
}

function extractErrorText(err: unknown, fallback: string): string {
  if (!err) return fallback;
  if (typeof err === "string") return err;
  if (typeof err === "object" && "message" in err && typeof (err as any).message === "string") {
    return (err as any).message;
  }
  return fallback;
}

interface BarcodeScannerBarProps {
  operacion: "RECEPCION" | "VENTA" | "DESPACHO_PEDIDO" | "LIMPIEZA" | "CONSULTA";
  onScanResult: (scanResponse: any) => void;
  onScanError?: (msg: string) => void;
  lotesPrueba?: {
    compra_id: number;
    codigo_barras: string;
    calidad_nombre: string;
    dias_restantes_min?: number;
  }[];
  placeholder?: string;
}

export function BarcodeScannerBar({
  operacion,
  onScanResult,
  onScanError,
  lotesPrueba = [],
  placeholder = "Escanea con pistola USB o escribe código (ej. HDL-P1-...)",
}: BarcodeScannerBarProps) {
  const rawUid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const liveReaderId = `hdl-live-reader-${rawUid}`;
  const fileReaderId = `hdl-file-reader-${rawUid}`;

  const [codigoInput, setCodigoInput] = useState("");
  const [scanning, setScanning] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameras, setCameras] = useState<{ id: string; label: string }[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>("");
  const [processingPhoto, setProcessingPhoto] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scannerInstanceRef = useRef<any>(null);
  const executeScanRef = useRef<(rawCode: string) => Promise<void>>(async () => {});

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
    } catch (err: unknown) {
      playBeep(false);
      const msg = extractErrorText(err, "Código no encontrado");
      if (onScanError) onScanError(msg);
    } finally {
      setScanning(false);
    }
  };

  executeScanRef.current = executeScan;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeScan(codigoInput);
  };

  // Detectar lista de cámaras al abrir el modal
  useEffect(() => {
    if (!cameraOpen) return;
    let cancelled = false;
    setCameraError("");

    (async () => {
      if (typeof window === "undefined") return;
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
        if (!cancelled) {
          setCameraError(
            "El navegador bloqueó el video en vivo porque la conexión no es HTTPS (ej. IP local http://). Usa el botón 'Capturar Foto con Cámara' de abajo o abre el sitio con HTTPS."
          );
        }
        return;
      }

      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        const list = await Html5Qrcode.getCameras();
        if (cancelled) return;
        if (Array.isArray(list) && list.length > 0) {
          setCameras(list);
          setSelectedCameraId((prev) =>
            prev && list.some((c) => c.id === prev) ? prev : pickPreferredBackCamera(list)
          );
        } else {
          setCameras([]);
          setSelectedCameraId("__default__");
        }
      } catch {
        if (!cancelled) {
          // Intentar arranque directo por facingMode aunque getCameras falle antes del permiso
          setCameras([]);
          setSelectedCameraId("__default__");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [cameraOpen]);

  // Iniciar stream de cámara en vivo cuando el modal está abierto y hay cámara elegida
  useEffect(() => {
    if (!cameraOpen || !selectedCameraId) return;
    let active = true;
    setCameraError("");
    setCameraStarting(true);

    (async () => {
      try {
        // Esperar un frame para garantizar que el contenedor del Portal esté en el DOM
        await new Promise((resolve) => setTimeout(resolve, 60));
        if (!active) return;

        const container = document.getElementById(liveReaderId);
        if (!container) return;

        if (scannerInstanceRef.current) {
          const prev = scannerInstanceRef.current;
          scannerInstanceRef.current = null;
          await safeStopScanner(prev);
        }
        if (!active) return;

        const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
        if (!active) return;

        const scanner = new Html5Qrcode(liveReaderId, {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.QR_CODE,
          ],
          useBarCodeDetectorIfSupported: true,
          verbose: false,
        });
        scannerInstanceRef.current = scanner;

        const scanConfig = {
          fps: 12,
          qrbox: (viewfinderWidth: number, viewfinderHeight: number) => ({
            width: Math.max(160, Math.floor(viewfinderWidth * 0.85)),
            height: Math.max(85, Math.floor(Math.min(150, viewfinderHeight * 0.45))),
          }),
        };

        const onDecoded = (decodedText: string) => {
          if (!active) return;
          active = false;
          const instance = scannerInstanceRef.current;
          scannerInstanceRef.current = null;
          void safeStopScanner(instance).finally(() => {
            setCameraOpen(false);
            void executeScanRef.current(decodedText);
          });
        };

        try {
          const target =
            selectedCameraId !== "__default__"
              ? { deviceId: { exact: selectedCameraId } }
              : { facingMode: "environment" };
          await scanner.start(target, scanConfig, onDecoded, () => {});
        } catch (firstErr) {
          // Fallback automático a cámara frontal / webcam de laptop si falla environment
          if (!active) return;
          await scanner.start({ facingMode: "user" }, scanConfig, onDecoded, () => {}).catch(() => {
            throw firstErr;
          });
        }
      } catch (err: unknown) {
        if (active) {
          const rawMsg = extractErrorText(
            err,
            "No se pudo iniciar la cámara en vivo. Verifica los permisos o usa 'Capturar Foto'."
          );
          setCameraError(rawMsg);
        }
      } finally {
        if (active) {
          setCameraStarting(false);
        }
      }
    })();

    return () => {
      active = false;
      const instance = scannerInstanceRef.current;
      scannerInstanceRef.current = null;
      void safeStopScanner(instance);
    };
  }, [cameraOpen, selectedCameraId, liveReaderId]);

  const handleCloseCamera = () => {
    const instance = scannerInstanceRef.current;
    scannerInstanceRef.current = null;
    setSelectedCameraId("");
    void safeStopScanner(instance).finally(() => {
      setCameraOpen(false);
    });
  };

  // Respaldo universal: escanear desde foto de la cámara nativa del celular (funciona incluso en HTTP sin HTTPS)
  const handleScanImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setProcessingPhoto(true);
    setCameraError("");
    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
      const fileScanner = new Html5Qrcode(fileReaderId, {
        formatsToSupport: [
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.QR_CODE,
        ],
        useBarCodeDetectorIfSupported: true,
        verbose: false,
      });

      const decodedText = await fileScanner.scanFile(file, false);
      await safeStopScanner(fileScanner);

      handleCloseCamera();
      await executeScan(decodedText);
    } catch {
      playBeep(false);
      setCameraError(
        "No se detectó un código Code-128 nítido en la foto. Acércate a 15–20 cm con buena luz e intenta de nuevo."
      );
    } finally {
      setProcessingPhoto(false);
    }
  };

  return (
    <div className="bg-white border border-emerald-200/80 rounded-2xl p-3.5 shadow-xs space-y-2.5">
      <form
        onSubmit={handleSubmit}
        className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
      >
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

        <div className="flex flex-wrap items-center gap-2">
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
            <span>Cámara</span>
          </Button>

          {lotesPrueba.length > 0 && (
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) void executeScan(e.target.value);
              }}
              aria-label="Probar lote activo"
              className="h-10 text-xs bg-slate-50 border border-slate-200 rounded-lg px-2 text-slate-700 max-w-[175px]"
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
        onClose={handleCloseCamera}
        title="Escanear Código de Barras (Code-128)"
        description="Apunta al sticker a 15–20 cm de distancia o captura una foto directa"
        maxWidth="md"
        footer={
          <>
            <Button type="button" variant="outline" onClick={handleCloseCamera}>
              Cerrar
            </Button>
            <Button
              type="button"
              disabled={processingPhoto}
              onClick={() => fileInputRef.current?.click()}
              className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              <ImageUp className="w-4 h-4" />
              <span>
                {processingPhoto ? "Leyendo foto..." : "Capturar Foto / Galería"}
              </span>
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {/* Selector de lente para celulares multicámara (ej. POCO M5s) */}
          {cameras.length > 1 && (
            <div className="flex items-center gap-2">
              <label className="text-xs font-bold text-slate-600 shrink-0">
                Lente:
              </label>
              <select
                value={selectedCameraId}
                onChange={(e) => setSelectedCameraId(e.target.value)}
                className="flex-1 h-9 text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 text-slate-800"
              >
                {cameras.map((cam, idx) => (
                  <option key={cam.id} value={cam.id}>
                    {cam.label || `Cámara ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}

          {cameraError && (
            <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 p-3 rounded-xl space-y-1.5">
              <p className="font-bold">Aviso de Cámara:</p>
              <p>{cameraError}</p>
              <p className="text-[11px] text-amber-800">
                Tip: Puedes tocar el botón verde <strong>&ldquo;Capturar Foto / Galería&rdquo;</strong> aquí abajo para abrir la cámara nativa de tu celular sin restricciones.
              </p>
            </div>
          )}

          {cameraStarting && !cameraError && (
            <div className="flex items-center justify-center gap-2 text-xs text-slate-500 py-2">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-600" />
              <span>Iniciando lector Code-128...</span>
            </div>
          )}

          {/* Contenedor aislado para Html5Qrcode (nunca se desmonta condicionalmente mientras el modal está abierto) */}
          <div
            className={
              cameraError
                ? "hidden"
                : "w-full rounded-xl overflow-hidden bg-slate-900 min-h-[240px]"
            }
          >
            <div id={liveReaderId} className="w-full" />
          </div>

          {/* Contenedor oculto exclusivo para scanFile */}
          <div id={fileReaderId} className="hidden" />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleScanImageFile}
            className="hidden"
          />
        </div>
      </DialogModal>
    </div>
  );
}
