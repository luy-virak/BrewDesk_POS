import type {
  AdminLogsData,
  AdminMe,
  AdminOverviewData,
  AdminRegistrationsData,
  AdminTenantDetail,
  AdminTenantsData,
  DailySalesSummary,
  MenuItem,
  Order,
  OrderStatus,
  PaymentStatus,
  PublicMenuPayload,
  RegistrationRow,
  Shop,
  ShopTable,
  SignupSettingData,
  SugarType,
} from "../types";
import { auth } from "./firebase";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const LOCAL_DEV_BACKEND = "http://127.0.0.1:8000";

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

async function resolveBearerToken(fallback?: string | null): Promise<string | null> {
  if (auth?.currentUser) {
    try {
      return await auth.currentUser.getIdToken();
    } catch {
      return fallback || null;
    }
  }
  return fallback || null;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers || {});
  const activeToken = token ? await resolveBearerToken(token) : null;
  if (activeToken) {
    headers.set("Authorization", `Bearer ${activeToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch (networkErr) {
    // In local dev, if Vite's proxy socket resets, retry directly against FastAPI on 127.0.0.1:8000
    const isLocalHost =
      !API_BASE &&
      (window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1");
    if (isLocalHost) {
      try {
        res = await fetch(`${LOCAL_DEV_BACKEND}${path}`, {
          ...options,
          headers,
        });
      } catch {
        throw new Error(
          "Cannot reach the FastAPI backend on http://127.0.0.1:8000. Make sure uvicorn is running."
        );
      }
    } else {
      throw networkErr;
    }
  }

  if (res.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const detail =
      data && typeof data === "object" && "detail" in data
        ? (data as { detail: unknown }).detail
        : "Request failed";
    let msg = "Request failed";
    if (typeof detail === "string") {
      msg = detail;
    } else if (
      detail &&
      typeof detail === "object" &&
      "message" in detail &&
      typeof (detail as { message: unknown }).message === "string"
    ) {
      msg = (detail as { message: string }).message;
    }
    throw new ApiError(res.status, msg, detail);
  }

  return data as T;
}

const DEVICE_ID_STORAGE_KEY = "brewdesk_device_id";

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `dev-${Date.now().toString(36)}`;
  }
}

export function formatTableLabel(tableNumber: number): string {
  return tableNumber === 0 ? "Counter" : `Table ${tableNumber}`;
}

/**
 * Parse backend ISO timestamps as UTC even when PostgreSQL/FastAPI omits the trailing "Z",
 * so relative timers ("Just now", "2m ago") and clock times always match the user's local timezone.
 */
export function parseUtcDate(iso: string): Date {
  if (!iso) return new Date();
  const hasZone = /([zZ]|[+-]\d{2}:\d{2})$/.test(iso);
  return new Date(hasZone ? iso : `${iso}Z`);
}

export function resolveMediaUrl(url: string | null | undefined): string {
  if (!url) return "";
  if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("data:")) {
    return url;
  }
  return `${API_BASE}${url}`;
}

export function buildShopWsUrl(shopSlug: string): string {
  if (API_BASE) {
    const wsBase = API_BASE.replace(/^http/i, "ws");
    return `${wsBase}/ws/shops/${encodeURIComponent(shopSlug)}`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/ws/shops/${encodeURIComponent(shopSlug)}`;
}

export interface ShopWsHandlers {
  onOpen?: () => void;
  onClose?: () => void;
  onMessage?: (event: MessageEvent) => void;
}

/**
 * Opens a shop WebSocket cleanly under React StrictMode and route transitions,
 * with automatic heartbeat pings and exponential-backoff reconnection so
 * baristas running the POS continuously all day never lose Live Sync:
 * - Defers socket creation by one tick so StrictMode's instant mount/unmount cancels cleanly.
 * - Never calls ws.close() while CONNECTING (avoids Vite ws proxy ECONNRESET).
 */
export function connectShopWs(
  shopSlug: string,
  handlers: ShopWsHandlers
): () => void {
  let disposed = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let pingTimer: number | null = null;
  let attempt = 0;

  const clearTimers = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pingTimer !== null) {
      window.clearInterval(pingTimer);
      pingTimer = null;
    }
  };

  const openSocket = () => {
    if (disposed) return;
    ws = new WebSocket(buildShopWsUrl(shopSlug));
    ws.onopen = () => {
      if (disposed) {
        ws?.close(1000, "unmount");
        return;
      }
      attempt = 0;
      handlers.onOpen?.();
      clearTimers();
      pingTimer = window.setInterval(() => {
        if (!disposed && ws && ws.readyState === WebSocket.OPEN) {
          try {
            ws.send("ping");
          } catch {
            // onclose will trigger reconnect
          }
        }
      }, 30_000);
    };
    ws.onclose = () => {
      clearTimers();
      if (disposed) return;
      handlers.onClose?.();
      const delayMs = Math.min(10_000, 1500 * Math.pow(1.6, attempt));
      attempt += 1;
      reconnectTimer = window.setTimeout(openSocket, delayMs);
    };
    ws.onerror = () => {
      // onclose handles state update & reconnect without noisy uncaught errors
    };
    ws.onmessage = (event) => {
      if (!disposed) {
        handlers.onMessage?.(event);
      }
    };
  };

  const initTimer = window.setTimeout(openSocket, 0);

  return () => {
    disposed = true;
    window.clearTimeout(initTimer);
    clearTimers();
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.close(1000, "unmount");
    }
  };
}

// --- Owner / Shop ---
export const api = {
  getNetworkInfo: () => request<{ lan_ip: string }>("/api/network-info"),

  getMyShop: (token: string) => request<Shop>("/api/shops/me", {}, token),

  createShop: (
    token: string,
    body: {
      shop_name: string;
      shop_slug?: string;
      logo_url?: string | null;
      latitude?: number | null;
      longitude?: number | null;
      geofence_radius_m: number;
    }
  ) =>
    request<Shop>(
      "/api/shops",
      { method: "POST", body: JSON.stringify(body) },
      token
    ),

  updateMyShop: (
    token: string,
    body: Partial<{
      shop_name: string;
      logo_url: string | null;
      latitude: number | null;
      longitude: number | null;
      geofence_radius_m: number;
      is_open: boolean;
    }>
  ) =>
    request<Shop>(
      "/api/shops/me",
      { method: "PATCH", body: JSON.stringify(body) },
      token
    ),

  uploadLogo: (token: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{ url: string }>(
      "/api/uploads/logo",
      { method: "POST", body: form },
      token
    );
  },

  uploadMenuImage: (token: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{ url: string }>(
      "/api/uploads/menu-image",
      { method: "POST", body: form },
      token
    );
  },

  // --- Menu ---
  listMyMenu: (token: string) =>
    request<MenuItem[]>("/api/shops/me/menu", {}, token),

  createMenuItem: (
    token: string,
    body: {
      name: string;
      description?: string;
      price: number;
      image_url: string;
      category: string;
      sugar_type: SugarType;
      is_available: boolean;
      is_popular: boolean;
    }
  ) =>
    request<MenuItem>(
      "/api/shops/me/menu",
      { method: "POST", body: JSON.stringify(body) },
      token
    ),

  updateMenuItem: (
    token: string,
    itemId: number,
    body: Partial<{
      name: string;
      description: string;
      price: number;
      image_url: string;
      category: string;
      sugar_type: SugarType;
      is_available: boolean;
      is_popular: boolean;
    }>
  ) =>
    request<MenuItem>(
      `/api/shops/me/menu/${itemId}`,
      { method: "PATCH", body: JSON.stringify(body) },
      token
    ),

  deleteMenuItem: (token: string, itemId: number) =>
    request<void>(`/api/shops/me/menu/${itemId}`, { method: "DELETE" }, token),

  // --- Orders & Sales ---
  listMyOrders: (token: string) =>
    request<Order[]>("/api/shops/me/orders", {}, token),

  patchOrderStatus: (
    token: string,
    orderId: number,
    body: { payment_status?: PaymentStatus; order_status?: OrderStatus }
  ) =>
    request<Order>(
      `/api/shops/me/orders/${orderId}`,
      { method: "PATCH", body: JSON.stringify(body) },
      token
    ),

  getDailySales: (
    token: string,
    period: "day" | "week" | "month" | "year" = "day"
  ) => {
    // Signed UTC offset in minutes (e.g. +420 for UTC+7, -300 for UTC-5, +330 for UTC+5:30)
    const tzOffsetMinutes = -new Date().getTimezoneOffset();
    return request<DailySalesSummary>(
      `/api/shops/me/sales?period=${encodeURIComponent(period)}&tz_offset=${tzOffsetMinutes}`,
      {},
      token
    );
  },

  // --- Tables & QRs ---
  listMyTables: (token: string) =>
    request<ShopTable[]>("/api/shops/me/tables", {}, token),

  createTable: (
    token: string,
    body: {
      table_number: number;
      zone_name: string;
      seating_capacity: number;
      location_tag?: string;
    }
  ) =>
    request<ShopTable>(
      "/api/shops/me/tables",
      { method: "POST", body: JSON.stringify(body) },
      token
    ),

  rotateTableToken: (token: string, tableId: number) =>
    request<ShopTable>(
      `/api/shops/me/tables/${tableId}/rotate-token`,
      { method: "POST" },
      token
    ),

  rotateAllTableTokens: (token: string) =>
    request<ShopTable[]>(
      "/api/shops/me/tables/rotate-all",
      { method: "POST" },
      token
    ),

  deleteTable: (token: string, tableId: number) =>
    request<void>(`/api/shops/me/tables/${tableId}`, { method: "DELETE" }, token),

  // --- Public Customer QR Menu & Order ---
  getPublicMenu: (shopSlug: string, table: number, token: string) => {
    const deviceId = getOrCreateDeviceId();
    return request<PublicMenuPayload>(
      `/api/public/${encodeURIComponent(shopSlug)}/menu?table=${table}&token=${encodeURIComponent(token)}&device_id=${encodeURIComponent(deviceId)}`
    );
  },

  getPublicOrder: (shopSlug: string, orderId: number) =>
    request<Order>(
      `/api/public/${encodeURIComponent(shopSlug)}/orders/${orderId}`
    ),

  placePublicOrder: (
    shopSlug: string,
    body: {
      table_number: number;
      token: string;
      latitude: number | null;
      longitude: number | null;
      customer_name?: string;
      items: Array<{
        menu_item_id: number;
        quantity: number;
        sugar_selection: string;
        ice_level: string;
        special_note: string;
      }>;
    }
  ) =>
    request<Order>(`/api/public/${encodeURIComponent(shopSlug)}/orders`, {
      method: "POST",
      body: JSON.stringify({
        ...body,
        device_id: getOrCreateDeviceId(),
      }),
    }),

  // --- Super Admin ---
  getAdminMe: (token: string) =>
    request<AdminMe>("/api/admin/me", {}, token),

  getAdminOverview: (token: string, days: number = 30) =>
    request<AdminOverviewData>(`/api/admin/overview?days=${days}`, {}, token),

  getAdminTenants: (token: string) =>
    request<AdminTenantsData>("/api/admin/tenants", {}, token),

  inspectAdminTenant: (token: string, shopId: number) =>
    request<AdminTenantDetail>(`/api/admin/tenants/${shopId}`, {}, token),

  deleteAdminTenant: (token: string, shopId: number) =>
    request<void>(`/api/admin/tenants/${shopId}`, { method: "DELETE" }, token),

  getSignupSetting: (token: string) =>
    request<SignupSettingData>("/api/admin/settings/signup", {}, token),

  updateSignupSetting: (token: string, allowNewSignups: boolean) =>
    request<SignupSettingData>(
      "/api/admin/settings/signup",
      {
        method: "PATCH",
        body: JSON.stringify({ allow_new_signups: allowNewSignups }),
      },
      token
    ),

  getAdminRegistrations: (token: string) =>
    request<AdminRegistrationsData>("/api/admin/registrations", {}, token),

  decideAdminRegistration: (
    token: string,
    shopId: number,
    approvalStatus: "APPROVED" | "REJECTED"
  ) =>
    request<RegistrationRow>(
      `/api/admin/registrations/${shopId}`,
      {
        method: "PATCH",
        body: JSON.stringify({ approval_status: approvalStatus }),
      },
      token
    ),

  getAdminLogs: (
    token: string,
    params?: { event_type?: string; search?: string }
  ) => {
    const qs = new URLSearchParams();
    if (params?.event_type && params.event_type !== "all") {
      qs.set("event_type", params.event_type);
    }
    if (params?.search?.trim()) {
      qs.set("search", params.search.trim());
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request<AdminLogsData>(`/api/admin/logs${suffix}`, {}, token);
  },

  downloadAdminLogsCsv: async (
    token: string,
    params?: { event_type?: string; search?: string }
  ): Promise<void> => {
    const activeToken = await resolveBearerToken(token);
    const qs = new URLSearchParams();
    if (params?.event_type && params.event_type !== "all") {
      qs.set("event_type", params.event_type);
    }
    if (params?.search?.trim()) {
      qs.set("search", params.search.trim());
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    const headers: Record<string, string> = {};
    if (activeToken) {
      headers["Authorization"] = `Bearer ${activeToken}`;
    }
    const res = await fetch(`${API_BASE}/api/admin/logs/export.csv${suffix}`, {
      headers,
    });
    if (!res.ok) {
      throw new ApiError(res.status, "Could not export system logs CSV.");
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "brudus-system-logs.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },
};

let sharedAudioCtx: AudioContext | null = null;

/**
 * Play a warm two-tone barista bell chime via Web Audio API when a new order arrives.
 * Reuses a single AudioContext so 24/7 shifts never leak browser audio resources.
 */
export function playNewOrderChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
      sharedAudioCtx = new AudioCtx();
    }
    const ctx = sharedAudioCtx;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    const notes = [659.25, 880.0]; // E5 -> A5 crisp café bell
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.46);
    });
  } catch {
    // Audio playback blocked before user gesture; fail silently
  }
}
