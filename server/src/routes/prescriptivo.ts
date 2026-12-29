import { Router, Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import prisma from '../prisma';
import {
  getComparativaTesis,
  getDiagnosticoPrescriptivo,
} from '../services/prescriptivo';
import { sendLangflowWebhook } from '../services/notifications';

export const prescriptivoRouter = Router();

// GET /api/prescriptivo/diagnostico
prescriptivoRouter.get('/diagnostico', async (_req: AuthRequest, res: Response) => {
  try {
    const diagnostico = await getDiagnosticoPrescriptivo();
    res.json(diagnostico);
  } catch (error: any) {
    console.error('Error en diagnóstico prescriptivo:', error);
    res.status(500).json({ error: error.message || 'Error al calcular diagnóstico prescriptivo' });
  }
});

// POST /api/prescriptivo/aplicar-oferta
prescriptivoRouter.post('/aplicar-oferta', async (req: AuthRequest, res: Response) => {
  try {
    const {
      calidad_id,
      descuento_pct,
      duracion_horas = 24,
      motivo,
      compra_id,
      jabas_en_riesgo = 0,
      capital_en_riesgo = 0,
      capital_recuperado_estimado = 0,
    } = req.body;

    if (!calidad_id || descuento_pct === undefined) {
      return res.status(400).json({ error: 'calidad_id y descuento_pct son obligatorios' });
    }

    const descuentoNum = Math.min(50, Math.max(0, Number(descuento_pct)));
    const expiraEn =
      descuentoNum > 0
        ? new Date(Date.now() + Math.max(1, Number(duracion_horas)) * 60 * 60 * 1000)
        : null;

    const calidadActualizada = await prisma.calidad.update({
      where: { id: parseInt(calidad_id) },
      data: {
        descuento_activo_pct: descuentoNum,
        motivo_promocion:
          descuentoNum > 0
            ? motivo || `Oferta Frescura Rápida -${descuentoNum}%`
            : null,
        promo_expira_en: expiraEn,
      },
    });

    if (descuentoNum > 0) {
      await prisma.accionPrescriptiva.create({
        data: {
          compra_id: compra_id ? parseInt(compra_id) : null,
          calidad_id: parseInt(calidad_id),
          tipo_accion: 'OFERTA_FLASH',
          jabas_en_riesgo: Number(jabas_en_riesgo),
          capital_en_riesgo: Number(capital_en_riesgo),
          capital_recuperado_estimado: Number(capital_recuperado_estimado),
          descuento_sugerido_pct: descuentoNum,
          detalle: `Oferta Flash -${descuentoNum}% activada por ${duracion_horas}h en ${calidadActualizada.nombre}`,
        },
      });
    }

    res.json({
      message:
        descuentoNum > 0
          ? `Oferta Flash -${descuentoNum}% activada en tienda para ${calidadActualizada.nombre}`
          : `Promoción desactivada para ${calidadActualizada.nombre}`,
      calidad: calidadActualizada,
    });
  } catch (error: any) {
    console.error('Error al aplicar oferta prescriptiva:', error);
    res.status(500).json({ error: error.message || 'Error al aplicar oferta flash' });
  }
});

// POST /api/prescriptivo/notificar
prescriptivoRouter.post('/notificar', async (req: AuthRequest, res: Response) => {
  try {
    const diagnostico = await getDiagnosticoPrescriptivo();
    const lotesRiesgo = diagnostico.lotes_prescriptivos.filter(
      (l) => l.accion_recomendada !== 'MONITOREAR' || l.dias_restantes_min <= 5
    );

    const resumenTexto =
      lotesRiesgo.length > 0
        ? lotesRiesgo
            .map(
              (l) =>
                `• Lote #${l.compra_id} (${l.calidad_nombre}): ${l.jabas_restantes.toFixed(2)} jabas | ${l.dias_restantes_min}d rest. | Riesgo: S/ ${l.capital_en_riesgo_soles.toFixed(2)} | Accion: ${l.accion_recomendada}${
                  l.accion_recomendada === 'OFERTA_FLASH' ? ` (-${l.descuento_sugerido_pct}%)` : ''
                }`
            )
            .join('\n')
        : 'Todos los lotes vigentes mantienen rotación óptima según ritmo EWMA.';

    const payload = {
      tipo: 'alerta_prescriptiva',
      fecha: new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' }),
      capital_en_riesgo_soles: diagnostico.resumen.capital_total_en_riesgo_soles,
      capital_recuperable_soles: diagnostico.resumen.capital_total_recuperable_soles,
      lotes: lotesRiesgo.map((l) => ({
        lote_id: l.compra_id,
        calidad: l.calidad_nombre,
        jabas_restantes: l.jabas_restantes,
        dias_restantes: l.dias_restantes_min,
        velocidad_venta_diaria: l.velocidad_diaria_ewma,
        jabas_riesgo_vencimiento: l.jabas_riesgo_vencimiento,
        capital_en_riesgo_soles: l.capital_en_riesgo_soles,
        accion_recomendada: l.accion_recomendada,
      })),
      resumen: `🧠 REPORTE PRESCRIPTIVO ANTI-MERMA\nCapital en riesgo: S/ ${diagnostico.resumen.capital_total_en_riesgo_soles.toFixed(2)}\nCapital recuperable: S/ ${diagnostico.resumen.capital_total_recuperable_soles.toFixed(2)}\n\n${resumenTexto}`,
    };

    const result = await sendLangflowWebhook(payload, 'PRESCRIPTIVO');

    if (lotesRiesgo.length > 0) {
      await prisma.accionPrescriptiva.create({
        data: {
          compra_id: lotesRiesgo[0].compra_id,
          calidad_id: lotesRiesgo[0].calidad_id,
          tipo_accion: 'ALERTA_TELEGRAM',
          jabas_en_riesgo: lotesRiesgo.reduce((s, l) => s + l.jabas_riesgo_vencimiento, 0),
          capital_en_riesgo: diagnostico.resumen.capital_total_en_riesgo_soles,
          capital_recuperado_estimado: diagnostico.resumen.capital_total_recuperable_soles,
          descuento_sugerido_pct: lotesRiesgo[0].descuento_sugerido_pct,
          detalle: `Alerta prescriptiva despachada (${lotesRiesgo.length} lote(s))`,
        },
      });
    }

    res.json({
      enviado: result.success,
      detalle: result.success
        ? 'Alerta prescriptiva enviada a Telegram vía Langflow'
        : result.error || 'Langflow no disponible (registro guardado localmente)',
    });
  } catch (error: any) {
    console.error('Error al enviar alerta prescriptiva:', error);
    res.status(500).json({ error: error.message || 'Error al enviar notificación prescriptiva' });
  }
});

// GET /api/prescriptivo/tesis
prescriptivoRouter.get('/tesis', async (req: AuthRequest, res: Response) => {
  try {
    const { desde, hasta } = req.query;
    const data = await getComparativaTesis(
      desde as string | undefined,
      hasta as string | undefined
    );
    res.json(data);
  } catch (error: any) {
    console.error('Error en comparativa de tesis:', error);
    res.status(500).json({ error: error.message || 'Error al generar evidencia de tesis' });
  }
});
