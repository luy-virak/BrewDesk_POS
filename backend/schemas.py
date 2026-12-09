from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, Field


SugarType = Literal["percentage", "packets", "none"]
PaymentStatus = Literal["UNPAID", "PAID", "CANCELLED"]
OrderStatus = Literal["PENDING", "PREPARING", "READY", "COMPLETED", "CANCELLED"]


class ShopCreate(BaseModel):
    shop_name: str = Field(..., min_length=2, max_length=100)
    shop_slug: Optional[str] = None
    logo_url: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    geofence_radius_m: int = Field(default=50, ge=15, le=500)
    region: Optional[str] = None


class ShopUpdate(BaseModel):
    shop_name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    logo_url: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    geofence_radius_m: Optional[int] = Field(default=None, ge=15, le=500)
    is_open: Optional[bool] = None
    region: Optional[str] = None


class ShopResponse(BaseModel):
    id: int
    owner_uid: str
    owner_contact: str
    shop_name: str
    shop_slug: str
    logo_url: Optional[str]
    latitude: Optional[float]
    longitude: Optional[float]
    geofence_radius_m: int
    is_open: bool = True
    auth_provider: str = "gmail"
    approval_status: str = "APPROVED"
    region: str = "Phnom Penh"
    last_active_at: Optional[datetime] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class MenuItemCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = ""
    price: float = Field(..., gt=0)
    image_url: str = ""
    category: str = "Iced Coffee"
    sugar_type: SugarType = "percentage"
    is_available: bool = True
    is_popular: bool = False


class MenuItemUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    description: Optional[str] = None
    price: Optional[float] = Field(default=None, gt=0)
    image_url: Optional[str] = None
    category: Optional[str] = None
    sugar_type: Optional[SugarType] = None
    is_available: Optional[bool] = None
    is_popular: Optional[bool] = None


class MenuItemResponse(BaseModel):
    id: int
    shop_id: int
    name: str
    description: Optional[str]
    price: float
    image_url: str
    category: str
    sugar_type: str
    is_available: bool
    is_popular: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class TableCreate(BaseModel):
    table_number: int = Field(..., ge=0, le=999)
    zone_name: str = "Main Dining"
    seating_capacity: int = Field(default=4, ge=0, le=24)
    location_tag: Optional[str] = ""


class ActiveOrderBrief(BaseModel):
    id: int
    order_status: str
    payment_status: str
    total_amount: float
    items_summary: str
    created_at: datetime


class TableResponse(BaseModel):
    id: int
    shop_id: int
    table_number: int
    zone_name: str
    seating_capacity: int
    location_tag: Optional[str]
    active_token: str
    token_date: str
    updated_at: datetime
    active_order: Optional[ActiveOrderBrief] = None


class OrderItemInput(BaseModel):
    menu_item_id: int
    quantity: int = Field(default=1, ge=1, le=20)
    sugar_selection: str = "100%"
    ice_level: str = "Normal"
    special_note: Optional[str] = ""


class PublicOrderCreate(BaseModel):
    table_number: int = Field(..., ge=0)
    token: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    device_id: Optional[str] = Field(default=None, max_length=80)
    customer_name: Optional[str] = Field(default=None, max_length=80)
    items: List[OrderItemInput] = Field(..., min_length=1)


class OrderItemResponse(BaseModel):
    id: int
    menu_item_id: Optional[int]
    item_name: str
    item_image_url: Optional[str]
    item_category: Optional[str]
    quantity: int
    sugar_selection: str
    ice_level: str
    special_note: Optional[str]
    unit_price: float

    model_config = {"from_attributes": True}


class OrderResponse(BaseModel):
    id: int
    shop_id: int
    table_number: int
    total_amount: float
    payment_method: str
    payment_status: str
    order_status: str
    customer_device_id: Optional[str] = None
    customer_name: Optional[str] = None
    created_at: datetime
    items: List[OrderItemResponse]

    model_config = {"from_attributes": True}


class OrderStatusPatch(BaseModel):
    payment_status: Optional[PaymentStatus] = None
    order_status: Optional[OrderStatus] = None


class PublicMenuPayload(BaseModel):
    shop: ShopResponse
    table_number: int
    zone_name: str
    menu_items: List[MenuItemResponse]
    active_table_orders: List[OrderResponse]


class HourlyTrafficBucket(BaseModel):
    hour_label: str
    hour_24: int
    revenue: float
    order_count: int


class TopDrinkSummary(BaseModel):
    name: str
    image_url: Optional[str]
    cups_sold: int


class DailySalesSummary(BaseModel):
    today_revenue: float
    estimated_net_profit: float
    total_cups_sold: int
    hot_cups: int
    cold_cups: int
    unpaid_orders_count: int
    unpaid_amount_total: float
    average_ticket_size: float
    peak_rush_window: str
    top_drink: Optional[TopDrinkSummary]
    hourly_buckets: List[HourlyTrafficBucket]
    recent_orders: List[OrderResponse]


# ---------------------------------------------------------------------------
# Super Admin Schemas
# ---------------------------------------------------------------------------
class AdminMeResponse(BaseModel):
    uid: str
    contact: str
    is_super_admin: bool = True


class DailyOrderPoint(BaseModel):
    date: str
    label: str
    order_count: int
    revenue: float


class RegionDistributionItem(BaseModel):
    region: str
    shop_count: int
    percentage: float


class AdminOverviewResponse(BaseModel):
    days: int
    total_revenue: float
    revenue_change_pct: float
    active_daily_users: int
    active_shops_count: int
    total_shops_count: int
    new_signups_month: int
    new_signups_week: int
    system_uptime_pct: float
    uptime_seconds: int
    total_orders_period: int
    daily_order_volume: List[DailyOrderPoint]
    region_distribution: List[RegionDistributionItem]


class AdminTenantSummary(BaseModel):
    id: int
    shop_name: str
    shop_slug: str
    logo_url: Optional[str]
    owner_contact: str
    auth_provider: str
    region: str
    approval_status: str
    drink_count: int
    category_count: int
    orders_today: int
    last_active_at: Optional[datetime]
    created_at: datetime
    active_today: bool
    inactive_7d: bool
    streak: List[bool]


class AdminTenantsResponse(BaseModel):
    total_shops: int
    new_this_week: int
    daily_active_shops: int
    daily_usage_rate: float
    gmail_count: int
    phone_count: int
    total_drinks: int
    total_categories: int
    allow_new_signups: bool
    tenants: List[AdminTenantSummary]


class AdminCatalogCategoryGroup(BaseModel):
    category: str
    count: int
    drinks: List[MenuItemResponse]


class AdminTenantDetailResponse(BaseModel):
    id: int
    owner_uid: str
    owner_contact: str
    auth_provider: str
    shop_name: str
    shop_slug: str
    logo_url: Optional[str]
    region: str
    approval_status: str
    latitude: Optional[float]
    longitude: Optional[float]
    geofence_radius_m: int
    is_open: bool
    created_at: datetime
    last_active_at: Optional[datetime]
    orders_today: int
    total_orders: int
    total_drinks: int
    total_categories: int
    streak: List[bool]
    catalog_breakdown: List[AdminCatalogCategoryGroup]


class SignupSettingResponse(BaseModel):
    allow_new_signups: bool
    updated_at: Optional[datetime] = None


class SignupSettingPatch(BaseModel):
    allow_new_signups: bool


class RegistrationRow(BaseModel):
    id: int
    shop_name: str
    shop_slug: str
    owner_contact: str
    auth_provider: str
    region: str
    approval_status: str
    created_at: datetime


class AdminRegistrationsResponse(BaseModel):
    pending_count: int
    approved_30d: int
    pending: List[RegistrationRow]
    history: List[RegistrationRow]


class RegistrationDecisionPatch(BaseModel):
    approval_status: Literal["APPROVED", "REJECTED"]


class AdminAuditLogRow(BaseModel):
    id: int
    event_type: str
    actor_contact: Optional[str]
    shop_name: Optional[str]
    details: str
    created_at: datetime

    model_config = {"from_attributes": True}


class AdminLogsResponse(BaseModel):
    events_24h: int
    sparkline: List[int]
    total_matching: int
    logs: List[AdminAuditLogRow]
