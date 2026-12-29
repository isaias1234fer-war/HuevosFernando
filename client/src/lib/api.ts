const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
const TOKEN_KEY = "hdl_token";

function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function setStoredToken(token?: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  } catch {}
}

async function fetchAPI(endpoint: string, options: RequestInit = {}) {
  const token = getStoredToken();
  const res = await fetch(`${API_URL}${endpoint}`, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
    ...options,
  });

  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: "Error de conexión" }));
    throw new Error(error.error || `Error ${res.status}`);
  }

  return res.json();
}

export const api = {
  login: async (username: string, password: string) => {
    const data = await fetchAPI("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    if (data?.token) setStoredToken(data.token);
    return data;
  },

  register: async (data: {
    nombre: string;
    email: string;
    password: string;
    telefono?: string;
    direccion?: string;
  }) => {
    const res = await fetchAPI("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(data),
    });
    if (res?.token) setStoredToken(res.token);
    return res;
  },

  getMe: () => fetchAPI("/api/auth/me"),

  logout: async () => {
    setStoredToken(null);
    return fetchAPI("/api/auth/logout", { method: "POST" });
  },

  getCalidades: () => fetchAPI("/api/calidades"),

  updateCalidad: (id: number, data: any) =>
    fetchAPI(`/api/calidades/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  createCompra: (data: any) =>
    fetchAPI("/api/compras", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  getCompras: (params?: string) =>
    fetchAPI(`/api/compras${params ? `?${params}` : ""}`),

  deleteCompra: (id: number) =>
    fetchAPI(`/api/compras/${id}`, { method: "DELETE" }),

  createLimpieza: (data: any) =>
    fetchAPI("/api/limpiezas", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  reclasificarLimpieza: (data: {
    compra_id: number;
    destino: "cuarta" | "merma";
    cantidad_jabas?: number;
    huevos_cantidad?: number;
    fecha?: string;
    observaciones?: string;
  }) =>
    fetchAPI("/api/limpiezas/reclasificar", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  getLimpiezas: (params?: string) =>
    fetchAPI(`/api/limpiezas${params ? `?${params}` : ""}`),

  deleteLimpieza: (id: number) =>
    fetchAPI(`/api/limpiezas/${id}`, { method: "DELETE" }),

  createVenta: (data: any) =>
    fetchAPI("/api/ventas", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  createVentaLote: (data: any) =>
    fetchAPI("/api/ventas/lote", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  getVentas: (params?: string) =>
    fetchAPI(`/api/ventas${params ? `?${params}` : ""}`),

  getVentaPagos: (id: number) =>
    fetchAPI(`/api/ventas/${id}/pagos`),

  deleteVenta: (id: number) =>
    fetchAPI(`/api/ventas/${id}`, { method: "DELETE" }),

  createPago: (data: any) =>
    fetchAPI("/api/pagos", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  getInventario: () => fetchAPI("/api/inventario"),

  getCatalogo: () => fetchAPI("/api/inventario/catalogo"),

  getLotes: () => fetchAPI("/api/inventario/lotes"),

  getVencimientos: () => fetchAPI("/api/inventario/vencimientos"),

  getResumen: (params?: string) =>
    fetchAPI(`/api/reportes/resumen${params ? `?${params}` : ""}`),

  createPedido: (data: {
    hora_entrega: string;
    direccion_entrega: string;
    telefono_contacto?: string;
    notas?: string;
    items: {
      calidad_id: number;
      unidad_medida: string;
      cantidad_unidades: number;
    }[];
  }) =>
    fetchAPI("/api/pedidos", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  getPedidos: () => fetchAPI("/api/pedidos"),

  updatePedidoEstado: (id: number, estado: string) =>
    fetchAPI(`/api/pedidos/${id}/estado`, {
      method: "PATCH",
      body: JSON.stringify({ estado }),
    }),

  // Motor Prescriptivo Anti-Merma & Tesis
  getDiagnosticoPrescriptivo: () => fetchAPI("/api/prescriptivo/diagnostico"),

  aplicarOfertaPrescriptiva: (data: {
    calidad_id: number;
    descuento_pct: number;
    duracion_horas?: number;
    motivo?: string;
    compra_id?: number;
    jabas_en_riesgo?: number;
    capital_en_riesgo?: number;
    capital_recuperado_estimado?: number;
  }) =>
    fetchAPI("/api/prescriptivo/aplicar-oferta", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  notificarPrescriptivoTelegram: () =>
    fetchAPI("/api/prescriptivo/notificar", {
      method: "POST",
    }),

  getComparativaTesis: (params?: string) =>
    fetchAPI(`/api/prescriptivo/tesis${params ? `?${params}` : ""}`),

  // Trazabilidad física Code-128 & Poka-Yoke FEFO
  scanBarcode: (codigo: string, operacion: string = "CONSULTA") =>
    fetchAPI(
      `/api/trazabilidad/scan/${encodeURIComponent(codigo)}?operacion=${encodeURIComponent(operacion)}`
    ),

  getTrazabilidadMetricas: () => fetchAPI("/api/trazabilidad/metricas"),
};
