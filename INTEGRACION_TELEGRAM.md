# Integración de Telegram con Langflow - Instrucciones

## Resumen de Cambios Realizados

### Archivos Modificados

1. **langflow_avicola.json**
   - Actualizado el componente `NotificarTelegram` para aceptar el formato de datos del backend
   - Ahora procesa correctamente la lista de productos con cantidad, unidad y calidad
   - Formatea la fecha de entrega con zona horaria de Lima
   - Mantiene compatibilidad con formato antiguo como fallback
   - **Credenciales de Telegram ahora se leen desde variables de entorno** (TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID)

2. **D:\Nueva carpeta\TRABAJO DE INVESTIGACION\langflow-main\docker_example\docker-compose.yml**
   - Corregida la sintaxis de las variables de entorno de Telegram
   - Ahora usa `${TELEGRAM_BOT_TOKEN}` y `${TELEGRAM_CHAT_ID}` en lugar de valores hardcoded incorrectos

3. **D:\Nueva carpeta\TRABAJO DE INVESTIGACION\langflow-main\docker_example\.env.example** (nuevo archivo)
   - Creado archivo de ejemplo con las credenciales de Telegram
   - Incluye TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID configurados

4. **server/src/services/notifications.ts**
   - Payload actualizado para incluir todos los campos necesarios
   - Agregado `hora_entrega_formateada` como fallback para Langflow
   - La función `buildLangflowPayload` ahora envía datos completos del pedido

5. **client/src/app/tienda/page.tsx**
   - Actualizado el mensaje de éxito para distinguir "pedido registrado" de "pedido confirmado"
   - Texto de WhatsApp aclarado como "enlace generado" en lugar de "notificación enviada"
   - Estado del pedido mostrado como "Pendiente de confirmación"

6. **server/.env.example**
   - Documentación ampliada sobre configuración local vs producción
   - Instrucciones claras sobre la necesidad de URL pública HTTPS para producción

7. **render.yaml**
   - Comentarios agregados sobre las variables de Langflow
   - Advertencia sobre la imposibilidad de acceder a localhost desde Render

## Variables de Entorno a Configurar

### En Render (Backend)

Configura estas variables en el dashboard de Render:

- `LANGFLOW_WEBHOOK_URL`: URL pública HTTPS de Langflow
  - Local: `http://localhost:7860`
  - Producción: URL de tu despliegue de Langflow (ej: `https://tu-langflow.onrender.com`)

- `LANGFLOW_FLOW_ID`: ID del flujo en Langflow
  - Obtén este ID desde la URL del flujo en la interfaz de Langflow
  - Ejemplo: si la URL es `https://tu-langflow.com/flow/abc123-def456`, el ID es `abc123-def456`

### En Docker/Langflow

Las credenciales de Telegram ya están configuradas en el archivo `.env.example`:

Ubicación: `D:\Nueva carpeta\TRABAJO DE INVESTIGACION\langflow-main\docker_example\.env.example`

Para usarlas localmente:
```bash
cd "D:\Nueva carpeta\TRABAJO DE INVESTIGACION\langflow-main\docker_example"
copy .env.example .env
```

Las credenciales se configuran en el entorno de Docker/Langflow (no en el repositorio):
```env
TELEGRAM_BOT_TOKEN=<TU_BOT_TOKEN_DE_TELEGRAM>
TELEGRAM_CHAT_ID=<TU_CHAT_ID_DE_TELEGRAM>
```

**IMPORTANTE:** También configura `LANGFLOW_SUPERUSER_PASSWORD` con una contraseña segura.

## Cambios Requeridos en el Flujo de Langflow

Ya actualicé el archivo `langflow_avicola.json` con los cambios necesarios. Para aplicarlos:

1. **Importar el flujo actualizado en Langflow:**
   - Abre Langflow en tu navegador (http://localhost:7860)
   - Ve a la sección de Flows
   - Importa el archivo `langflow_avicola.json`
   - Guarda el flujo

2. **Verificar el componente NotificarTelegram:**
   - El código Python del componente ahora procesa correctamente:
     - Lista de productos con cantidad, unidad y calidad
     - Formato de fecha con zona horaria de Lima
     - Todos los campos del pedido (cliente, teléfono, dirección, notas, total, estado)

3. **Obtener el Flow ID:**
   - Una vez importado, Langflow asignará un ID al flujo
   - Copia ese ID desde la URL del flujo
   - Configúralo en `LANGFLOW_FLOW_ID` en Render

## Comandos para Verificar Localmente

```bash
# 1. Configurar el archivo .env de Langflow (si no existe)
cd "D:\Nueva carpeta\TRABAJO DE INVESTIGACION\langflow-main\docker_example"
# Si .env no existe, copia .env.example:
copy .env.example .env
# O crea el archivo .env con tus credenciales reales:
echo TELEGRAM_BOT_TOKEN=<TU_BOT_TOKEN_DE_TELEGRAM> > .env
echo TELEGRAM_CHAT_ID=<TU_CHAT_ID_DE_TELEGRAM> >> .env
echo LANGFLOW_SUPERUSER_PASSWORD=tu_contraseña_segura >> .env

# 2. Iniciar Langflow (si no está corriendo)
docker-compose up -d

# 3. Compilar backend
cd "D:\Nueva carpeta\PROYECTO\HUEVOS_FERNANDO\server"
npm run build

# 4. Compilar frontend
cd ../client
npm run build

# 5. Iniciar backend local
cd ../server
npm start

# 6. Iniciar frontend local
cd ../client
npm run dev
```

## Pasos para Desplegar en Producción

### Opción 1: Desplegar Langflow en Render (Recomendado)

1. Crea un nuevo servicio web en Render para Langflow
2. Usa el Dockerfile de Langflow o configura desde el repositorio oficial
3. Configura las variables de entorno:
   - `LANGFLOW_DATABASE_URL`: URL de base de datos PostgreSQL
   - `LANGFLOW_SUPERUSER_PASSWORD`: Contraseña del superusuario
   - `TELEGRAM_BOT_TOKEN`: `<TU_BOT_TOKEN_DE_TELEGRAM>`
   - `TELEGRAM_CHAT_ID`: `<TU_CHAT_ID_DE_TELEGRAM>`
4. Importa el flujo `langflow_avicola.json` en Langflow desplegado
5. Copia la URL pública y el Flow ID
6. Configura estas variables en tu backend en Render

### Opción 2: Usar Túnel HTTPS (Temporal)

Para pruebas rápidas en producción:

1. Instala ngrok: `choco install ngrok` (Windows)
2. Inicia túnel para Langflow: `ngrok http 7860`
3. Copia la URL HTTPS generada (ej: `https://abc123.ngrok.io`)
4. Configura `LANGFLOW_WEBHOOK_URL` en Render con esa URL
5. **Nota:** Esta opción es temporal, la URL cambia cada vez que reinicias ngrok

### Opción 3: Servicio de Túnel Persistente

Usa servicios como:
- Cloudflare Tunnel (cloudflared)
- localtunnel
- Pagekite

Estos proporcionan URLs HTTPS persistentes gratuitas o de bajo costo.

## Qué Se Verificó

✅ Compilación de TypeScript en backend (sin errores)
✅ Compilación de TypeScript en frontend (sin errores)
✅ Contrato de datos entre backend y Langflow actualizado
✅ Componente NotificarTelegram actualizado para procesar lista de productos
✅ Formato de mensaje de Telegram mejorado con todos los campos
✅ Frontend distingue entre "pedido registrado" y "pedido confirmado"
✅ Texto de WhatsApp aclarado como "enlace generado"
✅ Documentación de variables de entorno actualizada

## Qué Falta Verificar

⚠️ **NO se verificó la integración de extremo a extremo porque:**
- Langflow no está corriendo actualmente
- No se enviaron mensajes de prueba a Telegram
- No se crearon pedidos en producción

**Para verificar completamente:**
1. Inicia Langflow localmente
2. Importa el flujo `langflow_avicola.json`
3. Configura `LANGFLOW_WEBHOOK_URL` y `LANGFLOW_FLOW_ID` en tu backend local
4. Realiza un pedido de prueba desde la tienda
5. Verifica que el mensaje llegue a Telegram con todos los datos correctos
6. Prueba con múltiples productos en un solo pedido
7. Prueba el caso de fallo de Langflow (desconecta Langflow y verifica que el pedido se guarde igual)

## Contrato de Datos Backend → Langflow

El backend envía este payload al webhook de Langflow:

```json
{
  "pedido_id": 123,
  "cliente_nombre": "Juan Pérez",
  "cliente_telefono": "999999999",
  "productos": [
    {
      "cantidad": 2,
      "unidad": "celdas",
      "calidad": "Huevo de Primera Calidad",
      "subtotal": 20.00
    },
    {
      "cantidad": 1,
      "unidad": "paquetes",
      "calidad": "Huevo Manchado (Cuarta Calidad)",
      "subtotal": 35.00
    }
  ],
  "total_jabas": 0.6667,
  "direccion_entrega": "Jr. Ejemplo 123, Bambamarca",
  "hora_entrega": "10:30 a. m. (del 02/11/2026)",
  "hora_entrega_formateada": "10:30 a. m. (del 02/11/2026)",
  "fecha_pedido": "2026-11-02T09:30:00.000Z",
  "total": 55.00,
  "notas": "Llamar al llegar",
  "estado": "Pendiente"
}
```

## Formato del Mensaje en Telegram

El mensaje enviado a Telegram tiene este formato:

```
🥚 NUEVO PEDIDO — AVÍCOLA DON LUCHO

📋 Pedido: #PED-123
👤 Cliente: Juan Pérez
📞 Teléfono: 999999999

📦 Productos:
• 2 celdas de Huevo de Primera Calidad
• 1 paquetes de Huevo Manchado (Cuarta Calidad)

📍 Dirección: Jr. Ejemplo 123, Bambamarca
🕒 Entrega: 02/11/2026, 10:30 a. m.
💰 Total: S/ 55.00
📝 Referencias: Llamar al llegar
⏳ Estado: Pendiente
```

## Notas Importantes

- **El pedido se guarda incluso si Langflow falla:** La notificación es no-bloqueante. Si Langflow no responde, el pedido se guarda igualmente en la base de datos.
- **No hay reintentos automáticos:** Para evitar duplicados de notificación, no se implementan reintentos. Si necesitas reintentos, implementa un sistema de cola persistente.
- **Timeout de 10 segundos:** Las llamadas a Langflow tienen un timeout de 10 segundos para no bloquear la respuesta al cliente.
- **Logs sin datos sensibles:** Los errores se registran sin exponer credenciales ni datos personales completos.
- **WhatsApp es opcional:** El enlace de WhatsApp siempre se genera, pero la notificación de Telegram es automática si Langflow está configurado.
