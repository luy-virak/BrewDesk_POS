import type {
  AdminLogsData,
  AdminOverviewData,
  AdminRegistrationsData,
  AdminTenantsData,
  DailySalesSummary,
  MenuItem,
  Order,
  ShopTable,
} from "../types";

type SalesPeriod = "day" | "week" | "month" | "year";

interface DashboardCacheState {
  shopId: number | null;
  orders: Order[] | null;
  menu: MenuItem[] | null;
  tables: ShopTable[] | null;
  sales: Partial<Record<SalesPeriod, DailySalesSummary>>;
  adminOverview: Partial<Record<number, AdminOverviewData>>;
  adminTenants: AdminTenantsData | null;
  adminRegistrations: AdminRegistrationsData | null;
  adminLogs: AdminLogsData | null;
}

const cache: DashboardCacheState = {
  shopId: null,
  orders: null,
  menu: null,
  tables: null,
  sales: {},
  adminOverview: {},
  adminTenants: null,
  adminRegistrations: null,
  adminLogs: null,
};

function ensureShopScope(shopId: number | null | undefined): void {
  if (!shopId) return;
  if (cache.shopId !== null && cache.shopId !== shopId) {
    clearDashboardCache();
  }
  cache.shopId = shopId;
}

export function clearDashboardCache(): void {
  cache.shopId = null;
  cache.orders = null;
  cache.menu = null;
  cache.tables = null;
  cache.sales = {};
  cache.adminOverview = {};
  cache.adminTenants = null;
  cache.adminRegistrations = null;
  cache.adminLogs = null;
}

export const dashboardCache = {
  getOrders(shopId?: number | null): Order[] | null {
    if (shopId && cache.shopId !== shopId) return null;
    return cache.orders;
  },
  setOrders(shopId: number | null | undefined, orders: Order[]): void {
    ensureShopScope(shopId);
    cache.orders = orders;
  },

  getMenu(shopId?: number | null): MenuItem[] | null {
    if (shopId && cache.shopId !== shopId) return null;
    return cache.menu;
  },
  setMenu(shopId: number | null | undefined, menu: MenuItem[]): void {
    ensureShopScope(shopId);
    cache.menu = menu;
  },

  getTables(shopId?: number | null): ShopTable[] | null {
    if (shopId && cache.shopId !== shopId) return null;
    return cache.tables;
  },
  setTables(shopId: number | null | undefined, tables: ShopTable[]): void {
    ensureShopScope(shopId);
    cache.tables = tables;
  },

  getSales(
    shopId: number | null | undefined,
    period: SalesPeriod = "day"
  ): DailySalesSummary | null {
    if (shopId && cache.shopId !== shopId) return null;
    return cache.sales[period] ?? null;
  },
  setSales(
    shopId: number | null | undefined,
    period: SalesPeriod,
    summary: DailySalesSummary
  ): void {
    ensureShopScope(shopId);
    cache.sales[period] = summary;
  },

  // Super Admin caches (eliminates reload flashes between tabs & filter clicks)
  getAdminOverview(days: number): AdminOverviewData | null {
    return cache.adminOverview[days] ?? null;
  },
  setAdminOverview(days: number, data: AdminOverviewData): void {
    cache.adminOverview[days] = data;
  },

  getAdminTenants(): AdminTenantsData | null {
    return cache.adminTenants;
  },
  setAdminTenants(data: AdminTenantsData): void {
    cache.adminTenants = data;
  },

  getAdminRegistrations(): AdminRegistrationsData | null {
    return cache.adminRegistrations;
  },
  setAdminRegistrations(data: AdminRegistrationsData): void {
    cache.adminRegistrations = data;
  },

  getAdminLogs(): AdminLogsData | null {
    return cache.adminLogs;
  },
  setAdminLogs(data: AdminLogsData): void {
    cache.adminLogs = data;
  },
};
