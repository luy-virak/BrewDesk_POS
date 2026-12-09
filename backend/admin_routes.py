import csv
import io
import logging
import math
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from firebase_admin import auth as firebase_auth
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from auth import OwnerIdentity, _firebase_initialized, get_super_admin
from database import get_db
from models import (
    AdminAuditLog,
    MenuItem,
    Order,
    Shop,
    ShopDailyActivity,
    SystemSetting,
)
from schemas import (
    AdminAuditLogRow,
    AdminCatalogCategoryGroup,
    AdminLogsResponse,
    AdminMeResponse,
    AdminOverviewResponse,
    AdminRegistrationsResponse,
    AdminTenantDetailResponse,
    AdminTenantsResponse,
    AdminTenantSummary,
    DailyOrderPoint,
    MenuItemResponse,
    RegionDistributionItem,
    RegistrationDecisionPatch,
    RegistrationRow,
    SignupSettingPatch,
    SignupSettingResponse,
)
from security import public_menu_cache

logger = logging.getLogger("brewdesk.admin")

SERVER_STARTED_AT = datetime.now(timezone.utc)
SIGNUP_SETTING_KEY = "allow_new_signups"

router = APIRouter(prefix="/api/admin", tags=["Super Admin"])

# Known Cambodian hub coordinates for automatic region detection from GPS
_CAMBODIA_REGIONS = [
    ("Phnom Penh", 11.5564, 104.9282),
    ("Siem Reap", 13.3633, 103.8564),
    ("Battambang", 13.0957, 103.2022),
    ("Kampot & Coastal", 10.6104, 104.1815),
    ("Kampot & Coastal", 10.6275, 103.5221),  # Sihanoukville coastal hub
]


def infer_region(
    explicit_region: Optional[str],
    latitude: Optional[float],
    longitude: Optional[float],
) -> str:
    if explicit_region and explicit_region.strip():
        return explicit_region.strip()[:60]
    if latitude is None or longitude is None:
        return "Phnom Penh"
    best_name = "Other"
    best_dist = float("inf")
    for name, lat0, lng0 in _CAMBODIA_REGIONS:
        d = math.hypot(latitude - lat0, longitude - lng0)
        if d < best_dist:
            best_dist = d
            best_name = name
    # Within ~1.2 degrees (~130km) snaps to nearest hub, otherwise "Other"
    return best_name if best_dist <= 1.2 else "Other"


def infer_auth_provider(provider: str, contact: str) -> str:
    p = (provider or "").lower()
    if "phone" in p or (contact or "").strip().startswith("+"):
        return "phone"
    return "gmail"


def get_allow_new_signups(db: Session) -> tuple[bool, Optional[datetime]]:
    row = (
        db.query(SystemSetting)
        .filter(SystemSetting.setting_key == SIGNUP_SETTING_KEY)
        .first()
    )
    if not row:
        row = SystemSetting(setting_key=SIGNUP_SETTING_KEY, setting_value=True)
        db.add(row)
        db.commit()
        db.refresh(row)
    return bool(row.setting_value), row.updated_at


def write_audit_log(
    db: Session,
    event_type: str,
    details: str,
    actor_contact: Optional[str] = None,
    shop_name: Optional[str] = None,
    commit: bool = True,
) -> AdminAuditLog:
    entry = AdminAuditLog(
        event_type=event_type,
        actor_contact=actor_contact,
        shop_name=shop_name,
        details=details,
    )
    db.add(entry)
    if commit:
        db.commit()
        db.refresh(entry)
    return entry


def record_shop_activity(
    db: Session,
    shop: Shop,
    login_delta: int = 0,
    orders_delta: int = 0,
    commit: bool = True,
) -> bool:
    """
    Update shop.last_active_at and today's ShopDailyActivity row.
    Returns True if this is the first login recorded for this shop today.
    """
    now = datetime.now(timezone.utc)
    today_str = now.strftime("%Y-%m-%d")
    shop.last_active_at = now

    row = (
        db.query(ShopDailyActivity)
        .filter(
            ShopDailyActivity.shop_id == shop.id,
            ShopDailyActivity.activity_date == today_str,
        )
        .first()
    )
    first_login_today = False
    if row is None:
        first_login_today = login_delta > 0
        row = ShopDailyActivity(
            shop_id=shop.id,
            activity_date=today_str,
            login_count=max(0, login_delta),
            orders_processed=max(0, orders_delta),
        )
        db.add(row)
    else:
        if login_delta > 0 and row.login_count == 0:
            first_login_today = True
        row.login_count = (row.login_count or 0) + max(0, login_delta)
        row.orders_processed = (row.orders_processed or 0) + max(0, orders_delta)

    if commit:
        db.commit()
    return first_login_today


def _current_week_dates() -> List[str]:
    """Return ISO date strings [Mon..Sun] for the current UTC week."""
    today = datetime.now(timezone.utc).date()
    monday = today - timedelta(days=today.weekday())
    return [(monday + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(7)]


def _compute_streak_for_shop(
    activity_dates: set[str], week_dates: List[str]
) -> List[bool]:
    return [d in activity_dates for d in week_dates]


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


# ---------------------------------------------------------------------------
# 1. Super Admin Identity Check
# ---------------------------------------------------------------------------
@router.get("/me", response_model=AdminMeResponse)
def get_admin_identity(admin: OwnerIdentity = Depends(get_super_admin)):
    return AdminMeResponse(uid=admin.uid, contact=admin.contact, is_super_admin=True)


# ---------------------------------------------------------------------------
# 2. Platform Overview (GET /api/admin/overview?days=30)
# ---------------------------------------------------------------------------
@router.get("/overview", response_model=AdminOverviewResponse)
def get_platform_overview(
    days: int = Query(default=30, ge=7, le=365),
    _admin: OwnerIdentity = Depends(get_super_admin),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    today_date = now.date()
    start_date = today_date - timedelta(days=days - 1)
    start_dt = datetime(
        start_date.year, start_date.month, start_date.day, tzinfo=timezone.utc
    )
    prev_start_dt = start_dt - timedelta(days=days)

    # Fetch orders in current + previous window for real revenue & growth %
    current_orders = (
        db.query(Order)
        .filter(Order.created_at >= start_dt, Order.order_status != "CANCELLED")
        .all()
    )
    prev_paid_revenue = (
        db.query(func.coalesce(func.sum(Order.total_amount), 0.0))
        .filter(
            Order.created_at >= prev_start_dt,
            Order.created_at < start_dt,
            Order.payment_status == "PAID",
        )
        .scalar()
        or 0.0
    )

    total_revenue = round(
        sum(o.total_amount for o in current_orders if o.payment_status == "PAID"), 2
    )
    if prev_paid_revenue > 0:
        revenue_change_pct = round(
            ((total_revenue - prev_paid_revenue) / prev_paid_revenue) * 100.0, 1
        )
    elif total_revenue > 0:
        revenue_change_pct = 100.0
    else:
        revenue_change_pct = 0.0

    # Daily order volume grouped by UTC date across the selected window
    counts_by_day: dict[str, int] = defaultdict(int)
    rev_by_day: dict[str, float] = defaultdict(float)
    for o in current_orders:
        dt_utc = _as_utc(o.created_at)
        if not dt_utc:
            continue
        key = dt_utc.strftime("%Y-%m-%d")
        counts_by_day[key] += 1
        if o.payment_status == "PAID":
            rev_by_day[key] += o.total_amount

    daily_volume: List[DailyOrderPoint] = []
    for i in range(days):
        d = start_date + timedelta(days=i)
        key = d.strftime("%Y-%m-%d")
        daily_volume.append(
            DailyOrderPoint(
                date=key,
                label=d.strftime("%b %d"),
                order_count=counts_by_day[key],
                revenue=round(rev_by_day[key], 2),
            )
        )

    # Shops & regional distribution
    all_shops = db.query(Shop).all()
    approved_shops = [s for s in all_shops if (s.approval_status or "APPROVED") == "APPROVED"]
    total_shops_count = len(approved_shops)

    today_str = today_date.strftime("%Y-%m-%d")
    active_today_rows = (
        db.query(ShopDailyActivity)
        .filter(ShopDailyActivity.activity_date == today_str)
        .all()
    )
    active_shop_ids = {
        r.shop_id
        for r in active_today_rows
        if (r.login_count or 0) > 0 or (r.orders_processed or 0) > 0
    }
    # Also include shops with orders today or last_active_at today
    today_start = datetime(
        today_date.year, today_date.month, today_date.day, tzinfo=timezone.utc
    )
    for s in approved_shops:
        la = _as_utc(s.last_active_at)
        if la and la >= today_start:
            active_shop_ids.add(s.id)

    # Distinct active customer devices + active shop owners today
    today_orders = [
        o for o in current_orders if (_as_utc(o.created_at) or now) >= today_start
    ]
    distinct_customer_devices = {
        o.customer_device_id for o in today_orders if o.customer_device_id
    }
    active_daily_users = len(active_shop_ids) + len(distinct_customer_devices)

    month_cutoff = now - timedelta(days=30)
    week_cutoff = now - timedelta(days=7)
    new_signups_month = sum(
        1 for s in all_shops if (_as_utc(s.created_at) or now) >= month_cutoff
    )
    new_signups_week = sum(
        1 for s in all_shops if (_as_utc(s.created_at) or now) >= week_cutoff
    )

    region_counts: dict[str, int] = defaultdict(int)
    for s in approved_shops:
        reg = (s.region or "Phnom Penh").strip() or "Phnom Penh"
        region_counts[reg] += 1

    region_distribution: List[RegionDistributionItem] = []
    for reg, cnt in sorted(region_counts.items(), key=lambda x: (-x[1], x[0])):
        pct = round((cnt / total_shops_count) * 100.0, 1) if total_shops_count > 0 else 0.0
        region_distribution.append(
            RegionDistributionItem(region=reg, shop_count=cnt, percentage=pct)
        )

    uptime_seconds = max(1, int((now - SERVER_STARTED_AT).total_seconds()))
    # Real error ratio over last 24h from admin_audit_logs to compute health uptime %
    day_cutoff = now - timedelta(days=1)
    total_logs_24h = (
        db.query(func.count(AdminAuditLog.id))
        .filter(AdminAuditLog.created_at >= day_cutoff)
        .scalar()
        or 0
    )
    error_logs_24h = (
        db.query(func.count(AdminAuditLog.id))
        .filter(
            AdminAuditLog.created_at >= day_cutoff,
            AdminAuditLog.event_type == "Error",
        )
        .scalar()
        or 0
    )
    if total_logs_24h > 0:
        uptime_pct = round(max(0.0, 100.0 - (error_logs_24h / total_logs_24h) * 5.0), 2)
    else:
        uptime_pct = 100.0

    return AdminOverviewResponse(
        days=days,
        total_revenue=total_revenue,
        revenue_change_pct=revenue_change_pct,
        active_daily_users=active_daily_users,
        active_shops_count=len(active_shop_ids),
        total_shops_count=total_shops_count,
        new_signups_month=new_signups_month,
        new_signups_week=new_signups_week,
        system_uptime_pct=uptime_pct,
        uptime_seconds=uptime_seconds,
        total_orders_period=len(current_orders),
        daily_order_volume=daily_volume,
        region_distribution=region_distribution,
    )


# ---------------------------------------------------------------------------
# 3. Coffee Shops & Users Monitor (GET /api/admin/tenants)
# ---------------------------------------------------------------------------
@router.get("/tenants", response_model=AdminTenantsResponse)
def list_admin_tenants(
    _admin: OwnerIdentity = Depends(get_super_admin),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    today_date = now.date()
    today_str = today_date.strftime("%Y-%m-%d")
    today_start = datetime(
        today_date.year, today_date.month, today_date.day, tzinfo=timezone.utc
    )
    week_cutoff = now - timedelta(days=7)
    week_dates = _current_week_dates()

    shops = (
        db.query(Shop)
        .filter(or_(Shop.approval_status == "APPROVED", Shop.approval_status.is_(None)))
        .order_by(Shop.created_at.desc())
        .all()
    )
    shop_ids = [s.id for s in shops]

    # Menu item counts & distinct categories per shop
    drinks_by_shop: dict[int, int] = defaultdict(int)
    cats_by_shop: dict[int, set[str]] = defaultdict(set)
    if shop_ids:
        menu_rows = (
            db.query(MenuItem.shop_id, MenuItem.category)
            .filter(MenuItem.shop_id.in_(shop_ids))
            .all()
        )
        for sid, cat in menu_rows:
            drinks_by_shop[sid] += 1
            if cat and cat.strip():
                cats_by_shop[sid].add(cat.strip().lower())

    # Orders today per shop
    orders_today_by_shop: dict[int, int] = defaultdict(int)
    if shop_ids:
        today_order_rows = (
            db.query(Order.shop_id, func.count(Order.id))
            .filter(
                Order.shop_id.in_(shop_ids),
                Order.created_at >= today_start,
                Order.order_status != "CANCELLED",
            )
            .group_by(Order.shop_id)
            .all()
        )
        for sid, cnt in today_order_rows:
            orders_today_by_shop[sid] = int(cnt)

    # Current week activity dates per shop for real 7-day [Mon..Sun] streak
    activity_by_shop: dict[int, set[str]] = defaultdict(set)
    if shop_ids:
        act_rows = (
            db.query(ShopDailyActivity)
            .filter(
                ShopDailyActivity.shop_id.in_(shop_ids),
                ShopDailyActivity.activity_date.in_(week_dates),
            )
            .all()
        )
        for r in act_rows:
            if (r.login_count or 0) > 0 or (r.orders_processed or 0) > 0:
                activity_by_shop[r.shop_id].add(r.activity_date)

        # Also backfill any days in current week that had real orders
        monday_dt = datetime.strptime(week_dates[0], "%Y-%m-%d").replace(
            tzinfo=timezone.utc
        )
        week_orders = (
            db.query(Order.shop_id, Order.created_at)
            .filter(Order.shop_id.in_(shop_ids), Order.created_at >= monday_dt)
            .all()
        )
        for sid, created_at in week_orders:
            dt_u = _as_utc(created_at)
            if dt_u:
                activity_by_shop[sid].add(dt_u.strftime("%Y-%m-%d"))

    tenants: List[AdminTenantSummary] = []
    daily_active_shops = 0
    gmail_count = 0
    phone_count = 0
    total_drinks = 0
    total_categories = 0
    new_this_week = 0

    for s in shops:
        provider = (s.auth_provider or infer_auth_provider("", s.owner_contact)).lower()
        if provider == "phone":
            phone_count += 1
        else:
            gmail_count += 1

        d_count = drinks_by_shop[s.id]
        c_count = len(cats_by_shop[s.id])
        total_drinks += d_count
        total_categories += c_count

        ord_today = orders_today_by_shop[s.id]
        last_act = _as_utc(s.last_active_at)
        if last_act and last_act >= today_start:
            activity_by_shop[s.id].add(today_str)

        streak = _compute_streak_for_shop(activity_by_shop[s.id], week_dates)
        active_today = (
            (today_str in activity_by_shop[s.id])
            or ord_today > 0
            or (last_act is not None and last_act >= today_start)
        )
        if active_today:
            daily_active_shops += 1

        ref_time = last_act or _as_utc(s.created_at) or now
        inactive_7d = (now - ref_time) >= timedelta(days=7)

        if (_as_utc(s.created_at) or now) >= week_cutoff:
            new_this_week += 1

        tenants.append(
            AdminTenantSummary(
                id=s.id,
                shop_name=s.shop_name,
                shop_slug=s.shop_slug,
                logo_url=s.logo_url,
                owner_contact=s.owner_contact,
                auth_provider=provider,
                region=s.region or "Phnom Penh",
                approval_status=s.approval_status or "APPROVED",
                drink_count=d_count,
                category_count=c_count,
                orders_today=ord_today,
                last_active_at=s.last_active_at,
                created_at=s.created_at,
                active_today=active_today,
                inactive_7d=inactive_7d,
                streak=streak,
            )
        )

    total_shops = len(shops)
    daily_usage_rate = (
        round((daily_active_shops / total_shops) * 100.0, 1) if total_shops > 0 else 0.0
    )
    allow_signups, _ = get_allow_new_signups(db)

    return AdminTenantsResponse(
        total_shops=total_shops,
        new_this_week=new_this_week,
        daily_active_shops=daily_active_shops,
        daily_usage_rate=daily_usage_rate,
        gmail_count=gmail_count,
        phone_count=phone_count,
        total_drinks=total_drinks,
        total_categories=total_categories,
        allow_new_signups=allow_signups,
        tenants=tenants,
    )


# ---------------------------------------------------------------------------
# 4. Inspect Tenant Drawer & Cascade Delete (GET / DELETE /api/admin/tenants/{id})
# ---------------------------------------------------------------------------
@router.get("/tenants/{shop_id}", response_model=AdminTenantDetailResponse)
def inspect_admin_tenant(
    shop_id: int,
    _admin: OwnerIdentity = Depends(get_super_admin),
    db: Session = Depends(get_db),
):
    shop = db.query(Shop).filter(Shop.id == shop_id).first()
    if not shop:
        raise HTTPException(status_code=404, detail="Coffee shop not found.")

    now = datetime.now(timezone.utc)
    today_date = now.date()
    today_start = datetime(
        today_date.year, today_date.month, today_date.day, tzinfo=timezone.utc
    )
    week_dates = _current_week_dates()

    items = (
        db.query(MenuItem)
        .filter(MenuItem.shop_id == shop.id)
        .order_by(MenuItem.category.asc(), MenuItem.name.asc())
        .all()
    )
    grouped: dict[str, List[MenuItemResponse]] = defaultdict(list)
    for item in items:
        cat_label = (item.category or "Uncategorized").strip() or "Uncategorized"
        grouped[cat_label].append(MenuItemResponse.model_validate(item))

    catalog_breakdown = [
        AdminCatalogCategoryGroup(category=cat, count=len(drinks), drinks=drinks)
        for cat, drinks in sorted(grouped.items(), key=lambda x: (-len(x[1]), x[0]))
    ]

    orders_today = (
        db.query(func.count(Order.id))
        .filter(
            Order.shop_id == shop.id,
            Order.created_at >= today_start,
            Order.order_status != "CANCELLED",
        )
        .scalar()
        or 0
    )
    total_orders = (
        db.query(func.count(Order.id))
        .filter(Order.shop_id == shop.id, Order.order_status != "CANCELLED")
        .scalar()
        or 0
    )

    act_rows = (
        db.query(ShopDailyActivity)
        .filter(
            ShopDailyActivity.shop_id == shop.id,
            ShopDailyActivity.activity_date.in_(week_dates),
        )
        .all()
    )
    active_dates = {
        r.activity_date
        for r in act_rows
        if (r.login_count or 0) > 0 or (r.orders_processed or 0) > 0
    }
    la = _as_utc(shop.last_active_at)
    if la and la >= today_start:
        active_dates.add(today_date.strftime("%Y-%m-%d"))

    streak = _compute_streak_for_shop(active_dates, week_dates)

    return AdminTenantDetailResponse(
        id=shop.id,
        owner_uid=shop.owner_uid,
        owner_contact=shop.owner_contact,
        auth_provider=shop.auth_provider or "gmail",
        shop_name=shop.shop_name,
        shop_slug=shop.shop_slug,
        logo_url=shop.logo_url,
        region=shop.region or "Phnom Penh",
        approval_status=shop.approval_status or "APPROVED",
        latitude=shop.latitude,
        longitude=shop.longitude,
        geofence_radius_m=shop.geofence_radius_m,
        is_open=bool(shop.is_open),
        created_at=shop.created_at,
        last_active_at=shop.last_active_at,
        orders_today=int(orders_today),
        total_orders=int(total_orders),
        total_drinks=len(items),
        total_categories=len(grouped),
        streak=streak,
        catalog_breakdown=catalog_breakdown,
    )


@router.delete("/tenants/{shop_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_admin_tenant(
    shop_id: int,
    admin: OwnerIdentity = Depends(get_super_admin),
    db: Session = Depends(get_db),
):
    shop = db.query(Shop).filter(Shop.id == shop_id).first()
    if not shop:
        raise HTTPException(status_code=404, detail="Coffee shop not found.")

    if shop.owner_uid == admin.uid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete the developer Super Admin's own account from this panel.",
        )

    owner_uid = shop.owner_uid
    owner_contact = shop.owner_contact
    shop_name = shop.shop_name
    shop_slug = shop.shop_slug

    # 1. Revoke / delete user in Firebase Auth (non-fatal if user already removed in Firebase)
    firebase_note = "Firebase user revoked"
    if _firebase_initialized and owner_uid:
        try:
            firebase_auth.delete_user(owner_uid)
        except Exception as exc:
            logger.warning("Firebase delete_user(%s) skipped/failed: %s", owner_uid, exc)
            firebase_note = "Firebase user already absent or skipped"

    # 2. Cascade delete shop & all menus, tables, orders, daily activity
    db.delete(shop)
    write_audit_log(
        db,
        event_type="Admin Action",
        actor_contact=admin.contact,
        shop_name=shop_name,
        details=f"Deleted coffee shop '{shop_name}' ({owner_contact}) and all data ({firebase_note})",
        commit=False,
    )
    db.commit()
    public_menu_cache.invalidate(shop_slug)


# ---------------------------------------------------------------------------
# 5. Global New Shop Registrations Toggle (GET / PATCH /api/admin/settings/signup)
# ---------------------------------------------------------------------------
@router.get("/settings/signup", response_model=SignupSettingResponse)
def read_signup_setting(
    _admin: OwnerIdentity = Depends(get_super_admin),
    db: Session = Depends(get_db),
):
    allow, updated_at = get_allow_new_signups(db)
    return SignupSettingResponse(allow_new_signups=allow, updated_at=updated_at)


@router.patch("/settings/signup", response_model=SignupSettingResponse)
def update_signup_setting(
    payload: SignupSettingPatch,
    admin: OwnerIdentity = Depends(get_super_admin),
    db: Session = Depends(get_db),
):
    row = (
        db.query(SystemSetting)
        .filter(SystemSetting.setting_key == SIGNUP_SETTING_KEY)
        .first()
    )
    if row is None:
        row = SystemSetting(
            setting_key=SIGNUP_SETTING_KEY, setting_value=payload.allow_new_signups
        )
        db.add(row)
    else:
        row.setting_value = payload.allow_new_signups
        row.updated_at = datetime.now(timezone.utc)

    state_label = "OPEN" if payload.allow_new_signups else "PAUSED (Login Only)"
    write_audit_log(
        db,
        event_type="Admin Action",
        actor_contact=admin.contact,
        shop_name="Brudus Platform",
        details=f"Toggled New Shop Registrations to {state_label}",
        commit=False,
    )
    db.commit()
    db.refresh(row)
    return SignupSettingResponse(
        allow_new_signups=bool(row.setting_value), updated_at=row.updated_at
    )


# ---------------------------------------------------------------------------
# 6. Registration Gate (GET / PATCH /api/admin/registrations)
# ---------------------------------------------------------------------------
@router.get("/registrations", response_model=AdminRegistrationsResponse)
def list_registrations(
    _admin: OwnerIdentity = Depends(get_super_admin),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    cutoff_30d = now - timedelta(days=30)

    all_shops = db.query(Shop).order_by(Shop.created_at.desc()).all()
    pending: List[RegistrationRow] = []
    history: List[RegistrationRow] = []
    approved_30d = 0

    for s in all_shops:
        st = (s.approval_status or "APPROVED").upper()
        row = RegistrationRow(
            id=s.id,
            shop_name=s.shop_name,
            shop_slug=s.shop_slug,
            owner_contact=s.owner_contact,
            auth_provider=s.auth_provider or "gmail",
            region=s.region or "Phnom Penh",
            approval_status=st,
            created_at=s.created_at,
        )
        if st == "PENDING":
            pending.append(row)
        else:
            history.append(row)
            if st == "APPROVED" and (_as_utc(s.created_at) or now) >= cutoff_30d:
                approved_30d += 1

    return AdminRegistrationsResponse(
        pending_count=len(pending),
        approved_30d=approved_30d,
        pending=pending,
        history=history,
    )


@router.patch("/registrations/{shop_id}", response_model=RegistrationRow)
def decide_registration(
    shop_id: int,
    payload: RegistrationDecisionPatch,
    admin: OwnerIdentity = Depends(get_super_admin),
    db: Session = Depends(get_db),
):
    shop = db.query(Shop).filter(Shop.id == shop_id).first()
    if not shop:
        raise HTTPException(status_code=404, detail="Registration request not found.")

    shop.approval_status = payload.approval_status
    verb = "Approved" if payload.approval_status == "APPROVED" else "Rejected"
    write_audit_log(
        db,
        event_type="Admin Action",
        actor_contact=admin.contact,
        shop_name=shop.shop_name,
        details=f"{verb} onboarding request for '{shop.shop_name}' ({shop.owner_contact})",
        commit=False,
    )
    db.commit()
    db.refresh(shop)
    return RegistrationRow(
        id=shop.id,
        shop_name=shop.shop_name,
        shop_slug=shop.shop_slug,
        owner_contact=shop.owner_contact,
        auth_provider=shop.auth_provider or "gmail",
        region=shop.region or "Phnom Penh",
        approval_status=shop.approval_status,
        created_at=shop.created_at,
    )


# ---------------------------------------------------------------------------
# 7. System Logs & CSV Export (GET /api/admin/logs & /api/admin/logs/export.csv)
# ---------------------------------------------------------------------------
def _query_logs(
    db: Session,
    event_type: Optional[str],
    search: Optional[str],
    limit: int = 200,
) -> List[AdminAuditLog]:
    q = db.query(AdminAuditLog)
    if event_type and event_type.strip() and event_type.strip().lower() != "all":
        q = q.filter(AdminAuditLog.event_type == event_type.strip())
    if search and search.strip():
        pat = f"%{search.strip()}%"
        q = q.filter(
            or_(
                AdminAuditLog.shop_name.ilike(pat),
                AdminAuditLog.actor_contact.ilike(pat),
                AdminAuditLog.details.ilike(pat),
                AdminAuditLog.event_type.ilike(pat),
            )
        )
    return q.order_by(AdminAuditLog.created_at.desc(), AdminAuditLog.id.desc()).limit(limit).all()


@router.get("/logs", response_model=AdminLogsResponse)
def list_admin_logs(
    event_type: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    limit: int = Query(default=200, ge=1, le=500),
    _admin: OwnerIdentity = Depends(get_super_admin),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    cutoff_24h = now - timedelta(hours=24)

    logs_24h = (
        db.query(AdminAuditLog.created_at)
        .filter(AdminAuditLog.created_at >= cutoff_24h)
        .all()
    )
    # 8 buckets of 3 hours each across the last 24h for the live sparkline
    sparkline = [0] * 8
    for (ts,) in logs_24h:
        dt_u = _as_utc(ts)
        if not dt_u:
            continue
        elapsed_h = max(0.0, (now - dt_u).total_seconds() / 3600.0)
        bucket_from_end = min(7, int(elapsed_h // 3))
        sparkline[7 - bucket_from_end] += 1

    rows = _query_logs(db, event_type=event_type, search=search, limit=limit)
    return AdminLogsResponse(
        events_24h=len(logs_24h),
        sparkline=sparkline,
        total_matching=len(rows),
        logs=[AdminAuditLogRow.model_validate(r) for r in rows],
    )


@router.get("/logs/export.csv")
def export_admin_logs_csv(
    event_type: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    _admin: OwnerIdentity = Depends(get_super_admin),
    db: Session = Depends(get_db),
):
    rows = _query_logs(db, event_type=event_type, search=search, limit=2000)

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Timestamp (UTC)", "Event Type", "Shop", "Actor Contact", "Details"])
    for r in rows:
        ts = _as_utc(r.created_at)
        writer.writerow(
            [
                ts.strftime("%Y-%m-%d %H:%M:%S") if ts else "",
                r.event_type,
                r.shop_name or "",
                r.actor_contact or "",
                r.details,
            ]
        )

    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="brudus-system-logs.csv"'
        },
    )
