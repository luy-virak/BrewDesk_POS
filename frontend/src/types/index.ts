export type SugarType = "percentage" | "packets" | "none";
export type PaymentStatus = "UNPAID" | "PAID" | "CANCELLED";
export type OrderStatus =
  | "PENDING"
  | "PREPARING"
  | "READY"
  | "COMPLETED"
  | "CANCELLED";

export interface Shop {
  id: number;
  owner_uid: string;
  owner_contact: string;
  shop_name: string;
  shop_slug: string;
  logo_url: string | null;
  latitude: number | null;
  longitude: number | null;
  geofence_radius_m: number;
  is_open: boolean;
  created_at: string;
}

export interface MenuItem {
  id: number;
  shop_id: number;
  name: string;
  description: string | null;
  price: number;
  image_url: string;
  category: string;
  sugar_type: SugarType;
  is_available: boolean;
  is_popular: boolean;
  created_at: string;
}

export interface ActiveOrderBrief {
  id: number;
  order_status: OrderStatus;
  payment_status: PaymentStatus;
  total_amount: number;
  items_summary: string;
  created_at: string;
}

export interface ShopTable {
  id: number;
  shop_id: number;
  table_number: number;
  zone_name: string;
  seating_capacity: number;
  location_tag: string | null;
  active_token: string;
  token_date: string;
  updated_at: string;
  active_order: ActiveOrderBrief | null;
}

export interface OrderItem {
  id: number;
  menu_item_id: number | null;
  item_name: string;
  item_image_url: string | null;
  item_category: string | null;
  quantity: number;
  sugar_selection: string;
  ice_level: string;
  special_note: string | null;
  unit_price: number;
}

export interface Order {
  id: number;
  shop_id: number;
  table_number: number;
  total_amount: number;
  payment_method: string;
  payment_status: PaymentStatus;
  order_status: OrderStatus;
  customer_device_id?: string | null;
  customer_name?: string | null;
  created_at: string;
  items: OrderItem[];
}

export interface PublicMenuPayload {
  shop: Shop;
  table_number: number;
  zone_name: string;
  menu_items: MenuItem[];
  active_table_orders: Order[];
}

export interface HourlyTrafficBucket {
  hour_label: string;
  hour_24: number;
  revenue: number;
  order_count: number;
}

export interface TopDrinkSummary {
  name: string;
  image_url: string | null;
  cups_sold: number;
}

export interface DailySalesSummary {
  today_revenue: number;
  estimated_net_profit: number;
  total_cups_sold: number;
  hot_cups: number;
  cold_cups: number;
  unpaid_orders_count: number;
  unpaid_amount_total: number;
  average_ticket_size: number;
  peak_rush_window: string;
  top_drink: TopDrinkSummary | null;
  hourly_buckets: HourlyTrafficBucket[];
  recent_orders: Order[];
}

export interface CartItem {
  cartKey: string;
  menuItem: MenuItem;
  quantity: number;
  sugarSelection: string;
  iceLevel: string;
  specialNote: string;
}

export interface WsEvent<T = unknown> {
  type:
    | "CONNECTED"
    | "PONG"
    | "NEW_ORDER"
    | "ORDER_UPDATED"
    | "MENU_UPDATED"
    | "MENU_DELETED"
    | "TABLES_UPDATED"
    | "TABLES_UPDATED_ALL"
    | "TABLE_DELETED"
    | "SHOP_UPDATED";
  payload: T;
}

// ---------------------------------------------------------------------------
// Super Admin Types (100% Real Backend Data)
// ---------------------------------------------------------------------------
export interface AdminMe {
  uid: string;
  contact: string;
  is_super_admin: boolean;
}

export interface DailyOrderPoint {
  date: string;
  label: string;
  order_count: number;
  revenue: number;
}

export interface RegionDistributionItem {
  region: string;
  shop_count: number;
  percentage: number;
}

export interface AdminOverviewData {
  days: number;
  total_revenue: number;
  revenue_change_pct: number;
  active_daily_users: number;
  active_shops_count: number;
  total_shops_count: number;
  new_signups_month: number;
  new_signups_week: number;
  system_uptime_pct: number;
  uptime_seconds: number;
  total_orders_period: number;
  daily_order_volume: DailyOrderPoint[];
  region_distribution: RegionDistributionItem[];
}

export interface AdminTenantSummary {
  id: number;
  shop_name: string;
  shop_slug: string;
  logo_url: string | null;
  owner_contact: string;
  auth_provider: string;
  region: string;
  approval_status: string;
  drink_count: number;
  category_count: number;
  orders_today: number;
  last_active_at: string | null;
  created_at: string;
  active_today: boolean;
  inactive_7d: boolean;
  streak: boolean[];
}

export interface AdminTenantsData {
  total_shops: number;
  new_this_week: number;
  daily_active_shops: number;
  daily_usage_rate: number;
  gmail_count: number;
  phone_count: number;
  total_drinks: number;
  total_categories: number;
  allow_new_signups: boolean;
  tenants: AdminTenantSummary[];
}

export interface AdminCatalogCategoryGroup {
  category: string;
  count: number;
  drinks: MenuItem[];
}

export interface AdminTenantDetail {
  id: number;
  owner_uid: string;
  owner_contact: string;
  auth_provider: string;
  shop_name: string;
  shop_slug: string;
  logo_url: string | null;
  region: string;
  approval_status: string;
  latitude: number | null;
  longitude: number | null;
  geofence_radius_m: number;
  is_open: boolean;
  created_at: string;
  last_active_at: string | null;
  orders_today: number;
  total_orders: number;
  total_drinks: number;
  total_categories: number;
  streak: boolean[];
  catalog_breakdown: AdminCatalogCategoryGroup[];
}

export interface SignupSettingData {
  allow_new_signups: boolean;
  updated_at: string | null;
}

export interface RegistrationRow {
  id: number;
  shop_name: string;
  shop_slug: string;
  owner_contact: string;
  auth_provider: string;
  region: string;
  approval_status: "PENDING" | "APPROVED" | "REJECTED";
  created_at: string;
}

export interface AdminRegistrationsData {
  pending_count: number;
  approved_30d: number;
  pending: RegistrationRow[];
  history: RegistrationRow[];
}

export interface AdminAuditLogRow {
  id: number;
  event_type: string;
  actor_contact: string | null;
  shop_name: string | null;
  details: string;
  created_at: string;
}

export interface AdminLogsData {
  events_24h: number;
  sparkline: number[];
  total_matching: number;
  logs: AdminAuditLogRow[];
}
