export interface NotificationPayload {
  pedidoId: number;
  clienteNombre: string;
  clienteTelefono?: string | null;
  direccionEntrega: string;
  horaEntregaExacta: string; // Formatted exact delivery time
  fechaPedido: string;
  items: {
    calidadNombre: string;
    unidadMedida: string;
    cantidadUnidades: number;
    subtotal: number;
  }[];
  totalCantidadJabas: number;
  totalPrecio: number;
  notas?: string | null;
}

export function formatAdminOrderMessage(data: NotificationPayload): string {
  const itemsText = data.items
    .map(
      (item) =>
        `• ${item.cantidadUnidades} ${item.unidadMedida} de ${item.calidadNombre} (S/. ${item.subtotal.toFixed(2)})`
    )
    .join('\n');

  return `🐔 *NUEVO PEDIDO DE HUEVOS DON LUCHO #PED-${data.pedidoId}*

👤 *Cliente:* ${data.clienteNombre}
📞 *Teléfono:* ${data.clienteTelefono || 'No especificado'}
📍 *Dirección de Entrega:* ${data.direccionEntrega}

📦 *CANTIDAD TOTAL SOLICITADA:*
${itemsText}
*Equivalente Total:* ${data.totalCantidadJabas.toFixed(2)} Jabas

⏰ *HORA EXACTA DE ENTREGA PROGRAMADA:*
👉 *${data.horaEntregaExacta}*

💰 *Total a Cobrar:* S/. ${data.totalPrecio.toFixed(2)}
${data.notas ? `📝 *Notas:* ${data.notas}\n` : ''}
_Por favor preparar el despacho para cumplir con la ventana de entrega de 30 a 90 minutos._`;
}

export function generateWhatsAppLink(
  adminPhone: string = '51916607918',
  data: NotificationPayload
): string {
  const message = formatAdminOrderMessage(data);
  let cleanPhone = adminPhone.replace(/[^0-9]/g, '');
  if (cleanPhone.length === 9) {
    cleanPhone = `51${cleanPhone}`;
  }
  return `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(message)}`;
}

/**
 * Builds the JSON payload that the Langflow webhook expects.
 * The Langflow flow's "Notificar Telegram" component will parse these fields
 * to compose the Telegram message.
 */
function buildLangflowPayload(data: NotificationPayload): Record<string, unknown> {
  return {
    pedido_id: data.pedidoId,
    cliente_nombre: data.clienteNombre,
    cliente_telefono: data.clienteTelefono || 'No especificado',
    productos: data.items.map((item) => ({
      cantidad: item.cantidadUnidades,
      unidad: item.unidadMedida,
      calidad: item.calidadNombre,
      subtotal: item.subtotal,
    })),
    total_jabas: data.totalCantidadJabas,
    direccion_entrega: data.direccionEntrega,
    hora_entrega: data.horaEntregaExacta, // Formato legible para mostrar directamente
    hora_entrega_formateada: data.horaEntregaExacta, // Fallback para Langflow
    fecha_pedido: data.fechaPedido,
    total: data.totalPrecio,
    notas: data.notas || '',
    estado: 'Pendiente',
  };
}

const LANGFLOW_TIMEOUT_MS = 3_000;

/**
 * Envía un payload arbitrario al webhook configurado de Langflow de forma resiliente.
 * - Timeout corto (máx. 3 segundos).
 * - Manejo de errores silencioso (try/catch) para nunca interrumpir flujos críticos.
 */
export async function sendLangflowWebhook(
  payload: Record<string, unknown>,
  contextLabel: string = 'WEBHOOK'
): Promise<{ success: boolean; error?: string }> {
  const langflowUrl = process.env.LANGFLOW_WEBHOOK_URL;
  const flowId = process.env.LANGFLOW_FLOW_ID;

  if (!langflowUrl || !flowId) {
    return { success: false, error: 'Langflow no configurado' };
  }

  const webhookEndpoint = `${langflowUrl.replace(/\/+$/, '')}/api/v1/webhook/${flowId}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), LANGFLOW_TIMEOUT_MS);

  try {
    const response = await fetch(webhookEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      return { success: false, error: `Langflow HTTP ${response.status}` };
    }

    return { success: true };
  } catch (err: any) {
    clearTimeout(timeoutId);
    const safeMessage =
      err?.name === 'AbortError'
        ? 'Timeout al contactar Langflow (3s)'
        : err?.message?.substring(0, 120) || 'Error desconocido';
    console.warn(`[TELEGRAM:${contextLabel}] Webhook no disponible: ${safeMessage}`);
    return { success: false, error: safeMessage };
  }
}

/**
 * Sends the order data to the Langflow webhook, which in turn triggers
 * the Telegram notification via the "Notificar Telegram" component.
 */
export async function notifyTelegramViaLangflow(
  data: NotificationPayload
): Promise<{ success: boolean; error?: string }> {
  const payload = buildLangflowPayload(data);
  return sendLangflowWebhook(payload, `PED-${data.pedidoId}`);
}

export async function notifyAdminNewOrder(data: NotificationPayload): Promise<{
  whatsappUrl: string;
  message: string;
  telegramNotificado: boolean;
  telegramError?: string;
}> {
  const rawPhone = process.env.ADMIN_WHATSAPP_PHONE || '51916607918';
  const adminEmail = process.env.ADMIN_EMAIL || 'fvasquezperez998@gmail.com';
  const message = formatAdminOrderMessage(data);
  const whatsappUrl = generateWhatsAppLink(rawPhone, data);

  // Registro del despacho de notificación en consola / logs del servidor
  console.log('====================================================');
  console.log(`[NOTIFICACIÓN ADMIN] Pedido #PED-${data.pedidoId}`);
  console.log(`- Administrador: ${adminEmail}`);
  console.log(`- WhatsApp Admin: +${rawPhone.startsWith('51') ? rawPhone : '51' + rawPhone}`);
  console.log(`- Hora Exacta de Entrega: ${data.horaEntregaExacta}`);
  console.log(`- Total Cantidad Solicitada: ${data.totalCantidadJabas.toFixed(2)} Jabas`);
  console.log(`- Total Soles: S/. ${data.totalPrecio.toFixed(2)}`);
  console.log(`- Enlace WhatsApp Generado: ${whatsappUrl}`);
  console.log('====================================================');

  // Disparo asíncrono y silencioso hacia Langflow (máx. 3s) para no bloquear ni retrasar la respuesta al frontend
  const configured = Boolean(process.env.LANGFLOW_WEBHOOK_URL && process.env.LANGFLOW_FLOW_ID);
  if (configured) {
    void notifyTelegramViaLangflow(data).catch(() => {});
  }

  return {
    whatsappUrl,
    message,
    telegramNotificado: configured,
  };
}
