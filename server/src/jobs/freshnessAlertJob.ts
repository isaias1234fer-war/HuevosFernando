import cron from 'node-cron';
import { getDiagnosticoPrescriptivo } from '../services/prescriptivo';
import { sendLangflowWebhook } from '../services/notifications';

export async function runFreshnessAlertCheck(): Promise<void> {
  try {
    const diagnostico = await getDiagnosticoPrescriptivo();
    const lotesEnRiesgo = diagnostico.lotes_prescriptivos.filter(
      (l) => l.dias_restantes_min <= 5 || l.jabas_riesgo_vencimiento > 0
    );

    if (lotesEnRiesgo.length === 0) {
      console.log('[CRON FRESCURA] Sin lotes próximos a vencer (<= 5 días) ni riesgo EWMA.');
      return;
    }

    const resumenTexto = lotesEnRiesgo
      .map(
        (l) =>
          `• Lote #${l.compra_id} (${l.calidad_nombre}): ${l.jabas_restantes.toFixed(2)} jabas | ${l.dias_restantes_min}d rest. | Ritmo EWMA: ${l.velocidad_diaria_ewma}/d | Riesgo: ${l.jabas_riesgo_vencimiento}j (S/ ${l.capital_en_riesgo_soles.toFixed(2)}) | Acción: ${l.accion_recomendada}`
      )
      .join('\n');

    const payload = {
      tipo: 'alerta_frescura_diaria',
      fecha: new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' }),
      total_lotes_alerta: lotesEnRiesgo.length,
      capital_en_riesgo_soles: diagnostico.resumen.capital_total_en_riesgo_soles,
      capital_recuperable_soles: diagnostico.resumen.capital_total_recuperable_soles,
      lotes: lotesEnRiesgo.map((l) => ({
        lote_id: l.compra_id,
        calidad: l.calidad_nombre,
        jabas_restantes: l.jabas_restantes,
        dias_restantes: l.dias_restantes_min,
        velocidad_venta_diaria: l.velocidad_diaria_ewma,
        jabas_riesgo_vencimiento: l.jabas_riesgo_vencimiento,
        capital_en_riesgo_soles: l.capital_en_riesgo_soles,
        accion_recomendada: l.accion_recomendada,
        estado: l.estado,
      })),
      resumen: `⚠️ ALERTA DIARIA PRESCRIPTIVA (FEFO + EWMA)\nCapital en riesgo: S/ ${diagnostico.resumen.capital_total_en_riesgo_soles.toFixed(2)}\n\n${resumenTexto}`,
    };

    await sendLangflowWebhook(payload, 'CRON-FRESCURA');
    console.log(
      `[CRON FRESCURA] Alerta prescriptiva procesada para ${lotesEnRiesgo.length} lote(s).`
    );
  } catch (error: any) {
    console.warn('[CRON FRESCURA] Error silencioso al verificar frescura:', error?.message);
  }
}

export function startFreshnessAlertJob(): void {
  // Todos los días a las 07:00 AM hora de Perú (America/Lima)
  cron.schedule(
    '0 7 * * *',
    () => {
      void runFreshnessAlertCheck();
    },
    { timezone: 'America/Lima' }
  );
  console.log('[CRON] Job de alerta de frescura programado (07:00 AM America/Lima).');
}
