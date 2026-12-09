import asyncio
import logging
import os
import re
import secrets
import socket
from collections import defaultdict
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import List, Optional

from fastapi import (
    Depends,
    FastAPI,
    File,
    HTTPException,
    Query,
    Request,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

logger = logging.getLogger("brewdesk.api")

from auth import OwnerIdentity, _firebase_initialized, get_current_owner, is_super_admin_uid
from admin_routes import (
    get_allow_new_signups,
    infer_auth_provider,
    infer_region,
    record_shop_activity,
    router as admin_router,
    write_audit_log,
)
from firebase_admin import auth as firebase_auth
from database import Base, engine, get_db
from geofence import (
    current_date_key,
    generate_daily_table_token,
    verify_geofence,
)
from media import UPLOADS_DIR, save_compressed_logo, save_compressed_menu_photo
from models import MenuItem, Order, OrderItem, Shop, ShopTable
from schemas import (
    ActiveOrderBrief,
    DailySalesSummary,
    HourlyTrafficBucket,
    MenuItemCreate,
    MenuItemResponse,
    MenuItemUpdate,
    OrderResponse,
    OrderStatusPatch,
    PublicMenuPayload,
    PublicOrderCreate,
    ShopCreate,
    ShopResponse,
    ShopUpdate,
    TableCreate,
    TableResponse,
    TopDrinkSummary,
)
from ws_manager import ws_manager
from security import get_client_ip, public_menu_cache, rate_limiter

MAX_UNPAID_ORDERS_PER_TABLE = 2
MAX_UNPAID_ORDERS_AT_COUNTER = 10


def slugify_shop_name(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return slug or "artisan-cafe"


def ensure_unique_slug(db: Session, desired: str) -> str:
    base = slugify_shop_name(desired)
    candidate = base
    idx = 2
    while db.query(Shop).filter(Shop.shop_slug == candidate).first() is not None:
        candidate = f"{base}-{idx}"
        idx += 1
    return candidate


def ensure_daily_token(db: Session, table: ShopTable) -> ShopTable:
    """Auto-rotate a table's security token when the UTC calendar day rolls over."""
    today = current_date_key()
    if table.token_date != today:
        table.token_date = today
        table.active_token = generate_daily_table_token(
            table.shop_id, table.table_number, today, table.rotation_nonce
        )
        db.commit()
        db.refresh(table)
    return table


def require_owner_shop(db: Session, owner: OwnerIdentity) -> Shop:
    shop = db.query(Shop).filter(Shop.owner_uid == owner.uid).first()
    if not shop:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Coffee shop profile not yet created for this account.",
        )
    return shop


def serialize_order(order: Order) -> dict:
    return OrderResponse.model_validate(order).model_dump(mode="json")


def _ensure_order_columns() -> None:
    """Idempotently add newer columns to existing databases."""
    inspector = inspect(engine)
    with engine.begin() as conn:
        if inspector.has_table("orders"):
            existing_orders = {col["name"] for col in inspector.get_columns("orders")}
            if "customer_device_id" not in existing_orders:
                conn.execute(text("ALTER TABLE orders ADD COLUMN customer_device_id VARCHAR(80)"))
            if "customer_name" not in existing_orders:
                conn.execute(text("ALTER TABLE orders ADD COLUMN customer_name VARCHAR(80)"))
        if inspector.has_table("shops"):
            existing_shops = {col["name"] for col in inspector.get_columns("shops")}
            if "is_open" not in existing_shops:
                conn.execute(text("ALTER TABLE shops ADD COLUMN is_open BOOLEAN NOT NULL DEFAULT TRUE"))
            if "auth_provider" not in existing_shops:
                conn.execute(text("ALTER TABLE shops ADD COLUMN auth_provider VARCHAR(20) NOT NULL DEFAULT 'gmail'"))
            if "approval_status" not in existing_shops:
                conn.execute(text("ALTER TABLE shops ADD COLUMN approval_status VARCHAR(20) NOT NULL DEFAULT 'APPROVED'"))
            if "region" not in existing_shops:
                conn.execute(text("ALTER TABLE shops ADD COLUMN region VARCHAR(60) NOT NULL DEFAULT 'Phnom Penh'"))
            if "last_active_at" not in existing_shops:
                conn.execute(text("ALTER TABLE shops ADD COLUMN last_active_at TIMESTAMP"))
        if inspector.has_table("system_settings"):
            existing_setting = conn.execute(
                text("SELECT setting_key FROM system_settings WHERE setting_key = 'allow_new_signups'")
            ).first()
            if not existing_setting:
                conn.execute(
                    text(
                        "INSERT INTO system_settings (setting_key, setting_value, updated_at) "
                        "VALUES ('allow_new_signups', TRUE, CURRENT_TIMESTAMP)"
                    )
                )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    _ensure_order_columns()
    yield


app = FastAPI(
    title="BrewDesk — Multi-Tenant QR Coffee Shop POS API",
    version="1.0.0",
    lifespan=lifespan,
)

MAX_JSON_BODY_BYTES = 128 * 1024         # 128 KB max for normal API JSON requests
MAX_UPLOAD_BODY_BYTES = 10 * 1024 * 1024 # 10 MB max for logo / menu photo uploads


@app.middleware("http")
async def ddos_protection_middleware(request: Request, call_next):
    path = request.url.path
    method = request.method.upper()

    if method == "OPTIONS" or not path.startswith("/api/"):
        return await call_next(request)

    # 1. Reject oversized payloads before parsing or touching the DB
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            size = int(content_length)
            max_allowed = (
                MAX_UPLOAD_BODY_BYTES
                if path.startswith("/api/uploads/")
                else MAX_JSON_BODY_BYTES
            )
            if size > max_allowed:
                return JSONResponse(
                    status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                    content={"detail": "Request payload too large."},
                )
        except ValueError:
            pass

    # 2. Tiered per-IP sliding-window rate limits (tuned for busy cafés on shared Wi-Fi)
    client_ip = get_client_ip(request)
    if path.startswith("/api/admin/") and method in ("POST", "PATCH", "DELETE"):
        tier, limit, window = "admin_write", 20, 60
    elif path.startswith("/api/admin/"):
        tier, limit, window = "admin_read", 90, 60
    elif path == "/api/shops" and method == "POST":
        # Strict anti-spam cap on new shop creation (max 5 per 10 min per IP)
        tier, limit, window = "create_shop", 5, 600
    elif path == "/api/shops/me" and method == "GET":
        tier, limit, window = "auth_me", 60, 60
    elif path.startswith("/api/public/") and method == "POST":
        tier, limit, window = "pub_order", 30, 60
    elif path.startswith("/api/public/"):
        tier, limit, window = "pub_read", 240, 60
    elif path.startswith("/api/uploads/"):
        tier, limit, window = "upload", 25, 60
    else:
        tier, limit, window = "api", 300, 60

    allowed, retry_after = rate_limiter.allow(f"{tier}:{client_ip}", limit, window)
    if not allowed:
        return JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            headers={"Retry-After": str(retry_after)},
            content={
                "detail": "Too many requests. Please wait a moment and try again."
            },
        )

    response = await call_next(request)
    if path.startswith("/api/admin/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
        response.headers["Pragma"] = "no-cache"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-Content-Type-Options"] = "nosniff"
    return response


# Register CORSMiddleware LAST so it wraps outermost and adds CORS headers even on 413/429 responses
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"https?://.*",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, exc: Exception):
    logger.exception("Unhandled server error: %s", exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected server error occurred. Please try again."},
    )

os.makedirs(UPLOADS_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOADS_DIR), name="uploads")
app.include_router(admin_router)


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "firebase_admin_enabled": _firebase_initialized,
        "database_dialect": engine.dialect.name,
    }


@app.get("/api/network-info")
def get_network_info():
    """Detect this machine's LAN IPv4 address so Table QR codes work on phones over Wi-Fi."""
    lan_ip = "127.0.0.1"
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.settimeout(1.0)
        sock.connect(("8.8.8.8", 80))
        lan_ip = sock.getsockname()[0]
        sock.close()
    except Exception:
        pass
    return {"lan_ip": lan_ip}


# ---------------------------------------------------------------------------
# Media Upload Endpoints (Pillow WebP Compression)
# ---------------------------------------------------------------------------
@app.post("/api/uploads/logo")
async def upload_shop_logo(
    file: UploadFile = File(...),
    _owner: OwnerIdentity = Depends(get_current_owner),
):
    max_bytes = 8 * 1024 * 1024
    raw = await file.read(max_bytes + 1)
    if not raw or len(raw) > max_bytes:
        raise HTTPException(status_code=400, detail="Logo file must be under 8 MB.")
    try:
        url = await asyncio.to_thread(save_compressed_logo, raw)
        return {"url": url}
    except Exception as exc:
        raise HTTPException(
            status_code=400, detail=f"Invalid image file: {exc}"
        ) from exc


@app.post("/api/uploads/menu-image")
async def upload_menu_image(
    file: UploadFile = File(...),
    _owner: OwnerIdentity = Depends(get_current_owner),
):
    max_bytes = 10 * 1024 * 1024
    raw = await file.read(max_bytes + 1)
    if not raw or len(raw) > max_bytes:
        raise HTTPException(status_code=400, detail="Drink photo must be under 10 MB.")
    try:
        url = await asyncio.to_thread(save_compressed_menu_photo, raw)
        return {"url": url}
    except Exception as exc:
        raise HTTPException(
            status_code=400, detail=f"Invalid image file: {exc}"
        ) from exc


# ---------------------------------------------------------------------------
# Multi-Tenant Shop Onboarding & Profile
# ---------------------------------------------------------------------------
@app.get("/api/shops/me", response_model=ShopResponse)
def get_my_shop(
    owner: OwnerIdentity = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    shop = require_owner_shop(db, owner)
    now = datetime.now(timezone.utc)
    prev_active = shop.last_active_at
    if prev_active is not None and prev_active.tzinfo is None:
        prev_active = prev_active.replace(tzinfo=timezone.utc)
    first_today = record_shop_activity(db, shop, login_delta=1, commit=False)
    if first_today or prev_active is None or (now - prev_active) >= timedelta(minutes=30):
        provider_label = "Phone OTP" if (shop.auth_provider or "gmail") == "phone" else "Gmail"
        write_audit_log(
            db,
            event_type="Login",
            actor_contact=owner.contact,
            shop_name=shop.shop_name,
            details=f"Owner signed in via {provider_label}",
            commit=False,
        )
    db.commit()
    db.refresh(shop)
    return shop


@app.post("/api/shops", response_model=ShopResponse, status_code=status.HTTP_201_CREATED)
def create_my_shop(
    payload: ShopCreate,
    owner: OwnerIdentity = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    existing = db.query(Shop).filter(Shop.owner_uid == owner.uid).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A coffee shop is already registered for this owner.",
        )

    # Enforce global New Shop Registrations toggle (existing owners are unaffected)
    allow_signups, _ = get_allow_new_signups(db)
    if not allow_signups and not is_super_admin_uid(owner.uid):
        if _firebase_initialized:
            try:
                firebase_auth.delete_user(owner.uid)
            except Exception as exc:
                logger.warning("Could not delete blocked signup Firebase user %s: %s", owner.uid, exc)
        write_audit_log(
            db,
            event_type="Error",
            actor_contact=owner.contact,
            shop_name=payload.shop_name.strip(),
            details=f"Blocked new shop registration '{payload.shop_name.strip()}' while sign-ups are paused",
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="New shop registrations are currently paused by the platform administrator.",
        )

    provider = infer_auth_provider(owner.provider, owner.contact)
    region = infer_region(payload.region, payload.latitude, payload.longitude)
    base_input = payload.shop_slug or payload.shop_name
    for attempt in range(4):
        slug = (
            ensure_unique_slug(db, base_input)
            if attempt == 0
            else f"{slugify_shop_name(base_input)}-{secrets.token_hex(2)}"
        )
        shop = Shop(
            owner_uid=owner.uid,
            owner_contact=owner.contact,
            shop_name=payload.shop_name.strip(),
            shop_slug=slug,
            logo_url=payload.logo_url,
            latitude=payload.latitude,
            longitude=payload.longitude,
            geofence_radius_m=payload.geofence_radius_m,
            auth_provider=provider,
            approval_status="APPROVED",
            region=region,
            last_active_at=datetime.now(timezone.utc),
        )
        db.add(shop)
        try:
            db.flush()
            record_shop_activity(db, shop, login_delta=1, commit=False)
            write_audit_log(
                db,
                event_type="Shop Created",
                actor_contact=owner.contact,
                shop_name=shop.shop_name,
                details=f"Registered new coffee shop in {region} (/{slug})",
                commit=False,
            )
            db.commit()
            db.refresh(shop)
            return shop
        except IntegrityError:
            db.rollback()
            if db.query(Shop).filter(Shop.owner_uid == owner.uid).first():
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A coffee shop is already registered for this owner.",
                )
    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail="Could not reserve a unique shop URL right now. Please try again.",
    )


@app.patch("/api/shops/me", response_model=ShopResponse)
async def update_my_shop(
    payload: ShopUpdate,
    owner: OwnerIdentity = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    shop = require_owner_shop(db, owner)
    data = payload.model_dump(exclude_unset=True)
    for field, value in data.items():
        setattr(shop, field, value)
    db.commit()
    db.refresh(shop)
    public_menu_cache.invalidate(shop.shop_slug)

    await ws_manager.broadcast(
        shop.shop_slug,
        "SHOP_UPDATED",
        ShopResponse.model_validate(shop).model_dump(mode="json"),
    )
    return shop


# ---------------------------------------------------------------------------
# Barista Menu Manager (CRUD + Instant Real-Time Stock Sync)
# ---------------------------------------------------------------------------
@app.get("/api/shops/me/menu", response_model=List[MenuItemResponse])
def list_my_menu(
    owner: OwnerIdentity = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    shop = require_owner_shop(db, owner)
    return (
        db.query(MenuItem)
        .filter(MenuItem.shop_id == shop.id)
        .order_by(MenuItem.id.asc())
        .all()
    )


@app.post(
    "/api/shops/me/menu",
    response_model=MenuItemResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_menu_item(
    payload: MenuItemCreate,
    owner: OwnerIdentity = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    shop = require_owner_shop(db, owner)
    item = MenuItem(
        shop_id=shop.id,
        name=payload.name.strip(),
        description=(payload.description or "").strip(),
        price=round(payload.price, 2),
        image_url=payload.image_url,
        category=payload.category,
        sugar_type=payload.sugar_type,
        is_available=payload.is_available,
        is_popular=payload.is_popular,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    public_menu_cache.invalidate(shop.shop_slug)

    await ws_manager.broadcast(
        shop.shop_slug,
        "MENU_UPDATED",
        MenuItemResponse.model_validate(item).model_dump(mode="json"),
    )
    return item


@app.patch("/api/shops/me/menu/{item_id}", response_model=MenuItemResponse)
async def update_menu_item(
    item_id: int,
    payload: MenuItemUpdate,
    owner: OwnerIdentity = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    shop = require_owner_shop(db, owner)
    item = (
        db.query(MenuItem)
        .filter(MenuItem.id == item_id, MenuItem.shop_id == shop.id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Menu item not found.")

    updates = payload.model_dump(exclude_unset=True)
    if "price" in updates and updates["price"] is not None:
        updates["price"] = round(float(updates["price"]), 2)
    for k, v in updates.items():
        setattr(item, k, v)

    db.commit()
    db.refresh(item)
    public_menu_cache.invalidate(shop.shop_slug)

    await ws_manager.broadcast(
        shop.shop_slug,
        "MENU_UPDATED",
        MenuItemResponse.model_validate(item).model_dump(mode="json"),
    )
    return item


@app.delete("/api/shops/me/menu/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_menu_item(
    item_id: int,
    owner: OwnerIdentity = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    shop = require_owner_shop(db, owner)
    item = (
        db.query(MenuItem)
        .filter(MenuItem.id == item_id, MenuItem.shop_id == shop.id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Menu item not found.")
    # Detach historical order line items (which already snapshot item_name/price) before deleting
    db.query(OrderItem).filter(OrderItem.menu_item_id == item_id).update(
        {OrderItem.menu_item_id: None}, synchronize_session=False
    )
    db.delete(item)
    db.commit()
    public_menu_cache.invalidate(shop.shop_slug)
    await ws_manager.broadcast(
        shop.shop_slug, "MENU_DELETED", {"id": item_id}
    )


# ---------------------------------------------------------------------------
# Barista Live Orders & Daily Sales Analytics
# ---------------------------------------------------------------------------
@app.get("/api/shops/me/orders", response_model=List[OrderResponse])
def list_my_orders(
    owner: OwnerIdentity = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    shop = require_owner_shop(db, owner)
    orders = (
        db.query(Order)
        .options(joinedload(Order.items))
        .filter(Order.shop_id == shop.id)
        .order_by(Order.created_at.desc(), Order.id.desc())
        .limit(100)
        .all()
    )
    return orders


@app.patch("/api/shops/me/orders/{order_id}", response_model=OrderResponse)
async def update_order_status(
    order_id: int,
    payload: OrderStatusPatch,
    owner: OwnerIdentity = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    shop = require_owner_shop(db, owner)
    order = (
        db.query(Order)
        .options(joinedload(Order.items))
        .filter(Order.id == order_id, Order.shop_id == shop.id)
        .first()
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order ticket not found.")

    was_unpaid = order.payment_status != "PAID"
    if payload.payment_status is not None:
        order.payment_status = payload.payment_status
    if payload.order_status is not None:
        order.order_status = payload.order_status

    if was_unpaid and order.payment_status == "PAID":
        t_label = "Counter" if order.table_number == 0 else f"Table #{order.table_number}"
        write_audit_log(
            db,
            event_type="Payment Processed",
            actor_contact=owner.contact,
            shop_name=shop.shop_name,
            details=f"Settled Order #{order.id} ({t_label}, ${order.total_amount:.2f}) via {order.payment_method}",
            commit=False,
        )

    db.commit()
    db.refresh(order)

    serialized = serialize_order(order)
    await ws_manager.broadcast(shop.shop_slug, "ORDER_UPDATED", serialized)
    return order


def _format_hour_short(hour_24: int) -> str:
    h = hour_24 % 24
    if h == 0:
        return "12 AM"
    if h < 12:
        return f"{h} AM"
    if h == 12:
        return "12 PM"
    return f"{h - 12} PM"


def _format_hour_full(hour_24: int) -> str:
    h = hour_24 % 24
    if h == 0:
        return "12:00 AM"
    if h < 12:
        return f"{h}:00 AM"
    if h == 12:
        return "12:00 PM"
    return f"{h - 12}:00 PM"


@app.get("/api/shops/me/sales", response_model=DailySalesSummary)
def get_daily_sales(
    period: str = Query(default="day", pattern="^(day|week|month|year)$"),
    tz_offset: int = Query(default=0, ge=-720, le=840),
    owner: OwnerIdentity = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    shop = require_owner_shop(db, owner)
    local_tz = timezone(timedelta(minutes=tz_offset))
    now_local = datetime.now(local_tz)
    if period == "day":
        start_local = now_local.replace(hour=0, minute=0, second=0, microsecond=0)
    elif period == "week":
        start_local = now_local - timedelta(days=7)
    elif period == "month":
        start_local = now_local - timedelta(days=30)
    else:
        start_local = now_local - timedelta(days=365)

    cutoff_utc = start_local.astimezone(timezone.utc)

    orders = (
        db.query(Order)
        .options(joinedload(Order.items))
        .filter(Order.shop_id == shop.id, Order.created_at >= cutoff_utc)
        .order_by(Order.created_at.desc(), Order.id.desc())
        .all()
    )

    paid_orders = [o for o in orders if o.payment_status == "PAID"]
    unpaid_orders = [
        o
        for o in orders
        if o.payment_status == "UNPAID" and o.order_status != "CANCELLED"
    ]
    valid_orders = [o for o in orders if o.order_status != "CANCELLED"]

    today_revenue = round(sum(o.total_amount for o in paid_orders), 2)
    estimated_net_profit = round(today_revenue * 0.674, 2)
    unpaid_total = round(sum(o.total_amount for o in unpaid_orders), 2)
    avg_ticket = (
        round(today_revenue / len(paid_orders), 2) if paid_orders else 0.0
    )

    total_cups = 0
    hot_cups = 0
    cold_cups = 0
    drink_counts: dict[str, dict] = {}

    for o in valid_orders:
        for line in o.items:
            total_cups += line.quantity
            cat = (line.item_category or "").lower()
            if "hot" in cat or "espresso" in cat:
                hot_cups += line.quantity
            else:
                cold_cups += line.quantity

            entry = drink_counts.setdefault(
                line.item_name,
                {"name": line.item_name, "image_url": line.item_image_url, "cups_sold": 0},
            )
            entry["cups_sold"] += line.quantity

    top_drink_obj = None
    if drink_counts:
        best = max(drink_counts.values(), key=lambda x: x["cups_sold"])
        top_drink_obj = TopDrinkSummary(**best)

    hourly_rev: dict[int, float] = defaultdict(float)
    hourly_cnt: dict[int, int] = defaultdict(int)
    business_hours = list(range(5, 24)) + [0]  # 5:00 AM -> 12:00 AM (midnight)
    business_hours_set = set(business_hours)

    for o in valid_orders:
        dt = o.created_at
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        local_hour = dt.astimezone(local_tz).hour
        if local_hour in business_hours_set:
            hourly_cnt[local_hour] += 1
            if o.payment_status == "PAID":
                hourly_rev[local_hour] += o.total_amount

    buckets: List[HourlyTrafficBucket] = []
    best_hour = 9
    best_hour_orders = 0
    for h in business_hours:
        cnt = hourly_cnt[h]
        rev = round(hourly_rev[h], 2)
        if cnt > best_hour_orders:
            best_hour_orders = cnt
            best_hour = h
        buckets.append(
            HourlyTrafficBucket(
                hour_label=_format_hour_short(h),
                hour_24=h,
                revenue=rev,
                order_count=cnt,
            )
        )

    if best_hour_orders > 0:
        peak_window = (
            f"{_format_hour_full(best_hour)} – {_format_hour_full((best_hour + 2) % 24)}"
        )
    else:
        peak_window = "No orders yet"

    return DailySalesSummary(
        today_revenue=today_revenue,
        estimated_net_profit=estimated_net_profit,
        total_cups_sold=total_cups,
        hot_cups=hot_cups,
        cold_cups=cold_cups,
        unpaid_orders_count=len(unpaid_orders),
        unpaid_amount_total=unpaid_total,
        average_ticket_size=avg_ticket,
        peak_rush_window=peak_window,
        top_drink=top_drink_obj,
        hourly_buckets=buckets,
        recent_orders=orders[:50],
    )


# ---------------------------------------------------------------------------
# Barista Table QRs & Rotating Security Tokens
# ---------------------------------------------------------------------------
def _build_table_responses(db: Session, shop: Shop) -> List[TableResponse]:
    tables = (
        db.query(ShopTable)
        .filter(ShopTable.shop_id == shop.id)
        .order_by(ShopTable.table_number.asc())
        .all()
    )
    active_orders = (
        db.query(Order)
        .options(joinedload(Order.items))
        .filter(
            Order.shop_id == shop.id,
            Order.order_status.in_(["PENDING", "PREPARING", "READY"]),
        )
        .order_by(Order.created_at.desc())
        .all()
    )
    latest_by_table: dict[int, Order] = {}
    for o in active_orders:
        if o.table_number not in latest_by_table:
            latest_by_table[o.table_number] = o

    results: List[TableResponse] = []
    for t in tables:
        ensure_daily_token(db, t)
        act = latest_by_table.get(t.table_number)
        brief = None
        if act:
            summary = ", ".join(f"{i.quantity}x {i.item_name}" for i in act.items)
            brief = ActiveOrderBrief(
                id=act.id,
                order_status=act.order_status,
                payment_status=act.payment_status,
                total_amount=act.total_amount,
                items_summary=summary,
                created_at=act.created_at,
            )
        results.append(
            TableResponse(
                id=t.id,
                shop_id=t.shop_id,
                table_number=t.table_number,
                zone_name=t.zone_name,
                seating_capacity=t.seating_capacity,
                location_tag=t.location_tag,
                active_token=t.active_token,
                token_date=t.token_date,
                updated_at=t.updated_at,
                active_order=brief,
            )
        )
    return results


@app.get("/api/shops/me/tables", response_model=List[TableResponse])
def list_my_tables(
    owner: OwnerIdentity = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    shop = require_owner_shop(db, owner)
    return _build_table_responses(db, shop)


@app.post(
    "/api/shops/me/tables",
    response_model=TableResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_table(
    payload: TableCreate,
    owner: OwnerIdentity = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    shop = require_owner_shop(db, owner)
    dup = (
        db.query(ShopTable)
        .filter(
            ShopTable.shop_id == shop.id,
            ShopTable.table_number == payload.table_number,
        )
        .first()
    )
    if dup:
        label = (
            "Counter QR"
            if payload.table_number == 0
            else f"Table {payload.table_number}"
        )
        raise HTTPException(
            status_code=409,
            detail=f"{label} already exists in {shop.shop_name}.",
        )

    today = current_date_key()
    token = generate_daily_table_token(shop.id, payload.table_number, today, 0)
    t = ShopTable(
        shop_id=shop.id,
        table_number=payload.table_number,
        zone_name=payload.zone_name,
        seating_capacity=payload.seating_capacity,
        location_tag=payload.location_tag or "",
        active_token=token,
        token_date=today,
        rotation_nonce=0,
    )
    db.add(t)
    try:
        db.commit()
        db.refresh(t)
    except IntegrityError:
        db.rollback()
        label = (
            "Counter QR"
            if payload.table_number == 0
            else f"Table {payload.table_number}"
        )
        raise HTTPException(
            status_code=409,
            detail=f"{label} already exists in {shop.shop_name}.",
        )

    resp = TableResponse(
        id=t.id,
        shop_id=t.shop_id,
        table_number=t.table_number,
        zone_name=t.zone_name,
        seating_capacity=t.seating_capacity,
        location_tag=t.location_tag,
        active_token=t.active_token,
        token_date=t.token_date,
        updated_at=t.updated_at,
        active_order=None,
    )
    await ws_manager.broadcast(
        shop.shop_slug, "TABLES_UPDATED", resp.model_dump(mode="json")
    )
    return resp


@app.post(
    "/api/shops/me/tables/{table_id}/rotate-token",
    response_model=TableResponse,
)
async def rotate_table_token(
    table_id: int,
    owner: OwnerIdentity = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    shop = require_owner_shop(db, owner)
    t = (
        db.query(ShopTable)
        .filter(ShopTable.id == table_id, ShopTable.shop_id == shop.id)
        .first()
    )
    if not t:
        raise HTTPException(status_code=404, detail="Table not found.")

    today = current_date_key()
    t.rotation_nonce = (t.rotation_nonce or 0) + 1
    t.token_date = today
    t.active_token = generate_daily_table_token(
        shop.id, t.table_number, today, t.rotation_nonce
    )
    t.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(t)

    all_tables = _build_table_responses(db, shop)
    updated = next(x for x in all_tables if x.id == t.id)
    await ws_manager.broadcast(
        shop.shop_slug, "TABLES_UPDATED", updated.model_dump(mode="json")
    )
    return updated


@app.post("/api/shops/me/tables/rotate-all", response_model=List[TableResponse])
async def rotate_all_table_tokens(
    owner: OwnerIdentity = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    shop = require_owner_shop(db, owner)
    tables = db.query(ShopTable).filter(ShopTable.shop_id == shop.id).all()
    today = current_date_key()
    now = datetime.now(timezone.utc)
    for t in tables:
        t.rotation_nonce = (t.rotation_nonce or 0) + 1
        t.token_date = today
        t.active_token = generate_daily_table_token(
            shop.id, t.table_number, today, t.rotation_nonce
        )
        t.updated_at = now
    db.commit()

    resp = _build_table_responses(db, shop)
    await ws_manager.broadcast(
        shop.shop_slug,
        "TABLES_UPDATED_ALL",
        [r.model_dump(mode="json") for r in resp],
    )
    return resp


@app.delete("/api/shops/me/tables/{table_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_table(
    table_id: int,
    owner: OwnerIdentity = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    shop = require_owner_shop(db, owner)
    t = (
        db.query(ShopTable)
        .filter(ShopTable.id == table_id, ShopTable.shop_id == shop.id)
        .first()
    )
    if not t:
        raise HTTPException(status_code=404, detail="Table not found.")
    db.delete(t)
    db.commit()
    await ws_manager.broadcast(shop.shop_slug, "TABLE_DELETED", {"id": table_id})


# ---------------------------------------------------------------------------
# Public Customer QR Menu & Anti-Abuse Order Submission
# ---------------------------------------------------------------------------
def _validate_public_qr_access(
    db: Session, shop_slug: str, table_number: int, token: str
) -> tuple[Shop, ShopTable]:
    shop = db.query(Shop).filter(Shop.shop_slug == shop_slug).first()
    if not shop:
        raise HTTPException(status_code=404, detail="Coffee shop not found.")

    table = (
        db.query(ShopTable)
        .filter(
            ShopTable.shop_id == shop.id,
            ShopTable.table_number == table_number,
        )
        .first()
    )
    if not table:
        label = "Counter QR" if table_number == 0 else f"Table {table_number}"
        raise HTTPException(
            status_code=404,
            detail=f"{label} is not registered at {shop.shop_name}.",
        )

    ensure_daily_token(db, table)
    if not token or token != table.active_token:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Invalid or expired QR security token. Please scan the live QR code "
                "on your café table."
            ),
        )
    return shop, table


@app.get("/api/public/{shop_slug}/menu", response_model=PublicMenuPayload)
def get_public_table_menu(
    shop_slug: str,
    table: int = Query(..., ge=0),
    token: str = Query(...),
    device_id: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    shop, shop_table = _validate_public_qr_access(db, shop_slug, table, token)

    cached_catalog = public_menu_cache.get(shop.shop_slug)
    if cached_catalog is None:
        items_db = (
            db.query(MenuItem)
            .filter(MenuItem.shop_id == shop.id)
            .order_by(MenuItem.id.asc())
            .all()
        )
        cached_catalog = {
            "shop": ShopResponse.model_validate(shop),
            "menu_items": [MenuItemResponse.model_validate(m) for m in items_db],
        }
        public_menu_cache.set(shop.shop_slug, cached_catalog)

    clean_device = (device_id or "").strip()
    if clean_device:
        active_orders = (
            db.query(Order)
            .options(joinedload(Order.items))
            .filter(
                Order.shop_id == shop.id,
                Order.table_number == table,
                Order.customer_device_id == clean_device,
                Order.order_status.in_(["PENDING", "PREPARING", "READY"]),
            )
            .order_by(Order.created_at.desc())
            .all()
        )
    elif table == 0:
        # Never leak another customer's counter orders when no device_id is present
        active_orders = []
    else:
        active_orders = (
            db.query(Order)
            .options(joinedload(Order.items))
            .filter(
                Order.shop_id == shop.id,
                Order.table_number == table,
                Order.order_status.in_(["PENDING", "PREPARING", "READY"]),
            )
            .order_by(Order.created_at.desc())
            .all()
        )
    return PublicMenuPayload(
        shop=cached_catalog["shop"],
        table_number=shop_table.table_number,
        zone_name=shop_table.zone_name,
        menu_items=cached_catalog["menu_items"],
        active_table_orders=active_orders,
    )


@app.get("/api/public/{shop_slug}/orders/{order_id}", response_model=OrderResponse)
def get_public_order_status(
    shop_slug: str,
    order_id: int,
    db: Session = Depends(get_db),
):
    shop = db.query(Shop).filter(Shop.shop_slug == shop_slug).first()
    if not shop:
        raise HTTPException(status_code=404, detail="Coffee shop not found.")

    order = (
        db.query(Order)
        .options(joinedload(Order.items))
        .filter(Order.id == order_id, Order.shop_id == shop.id)
        .first()
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order ticket not found.")
    return order


@app.post(
    "/api/public/{shop_slug}/orders",
    response_model=OrderResponse,
    status_code=status.HTTP_201_CREATED,
)
async def place_public_table_order(
    shop_slug: str,
    payload: PublicOrderCreate,
    db: Session = Depends(get_db),
):
    # 1. Validate rotating daily table token
    shop, _table = _validate_public_qr_access(
        db, shop_slug, payload.table_number, payload.token
    )

    if not shop.is_open:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"{shop.shop_name} is currently closed and not accepting new orders.",
        )

    # 2. Enforce Haversine GPS Geofence (50m default or shop's configured radius)
    allowed, distance_m, geo_msg = verify_geofence(
        payload.latitude,
        payload.longitude,
        shop.latitude,
        shop.longitude,
        shop.geofence_radius_m,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "OUTSIDE_GEOFENCE",
                "message": geo_msg,
                "distance_m": distance_m,
                "geofence_radius_m": shop.geofence_radius_m,
            },
        )

    # 3. Enforce max 2 concurrent UNPAID orders per device (so multiple customers at a busy counter never block each other)
    clean_device = (payload.device_id or "").strip()[:80] or None
    clean_name = (payload.customer_name or "").strip()[:80] or None

    if clean_device:
        unpaid_count = (
            db.query(Order)
            .filter(
                Order.shop_id == shop.id,
                Order.customer_device_id == clean_device,
                Order.payment_status == "UNPAID",
                Order.order_status != "CANCELLED",
            )
            .count()
        )
        if unpaid_count >= MAX_UNPAID_ORDERS_PER_TABLE:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=(
                    f"You already have {unpaid_count} unpaid counter orders "
                    f"(max {MAX_UNPAID_ORDERS_PER_TABLE}). Please pay at the counter "
                    "before submitting another order."
                ),
            )
    else:
        unpaid_count = (
            db.query(Order)
            .filter(
                Order.shop_id == shop.id,
                Order.table_number == payload.table_number,
                Order.payment_status == "UNPAID",
                Order.order_status != "CANCELLED",
            )
            .count()
        )
        max_unpaid = (
            MAX_UNPAID_ORDERS_AT_COUNTER
            if payload.table_number == 0
            else MAX_UNPAID_ORDERS_PER_TABLE
        )
        if unpaid_count >= max_unpaid:
            label = (
                "The counter"
                if payload.table_number == 0
                else f"Table {payload.table_number}"
            )
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=(
                    f"{label} already has {unpaid_count} unpaid counter "
                    f"orders (max {max_unpaid}). Please pay at the counter "
                    "before submitting another order."
                ),
            )

    # 4. Validate menu items & compute total
    menu_ids = [line.menu_item_id for line in payload.items]
    db_items = (
        db.query(MenuItem)
        .filter(MenuItem.shop_id == shop.id, MenuItem.id.in_(menu_ids))
        .all()
    )
    items_by_id = {m.id: m for m in db_items}

    total_amount = 0.0
    order_lines: list[OrderItem] = []

    for line in payload.items:
        menu_item = items_by_id.get(line.menu_item_id)
        if not menu_item:
            raise HTTPException(
                status_code=400,
                detail=f"Menu item #{line.menu_item_id} does not belong to this café.",
            )
        if not menu_item.is_available:
            raise HTTPException(
                status_code=409,
                detail=f"Sorry, '{menu_item.name}' just sold out.",
            )
        line_total = menu_item.price * line.quantity
        total_amount += line_total
        order_lines.append(
            OrderItem(
                menu_item_id=menu_item.id,
                item_name=menu_item.name,
                item_image_url=menu_item.image_url,
                item_category=menu_item.category,
                quantity=line.quantity,
                sugar_selection=line.sugar_selection,
                ice_level=line.ice_level,
                special_note=(line.special_note or "").strip(),
                unit_price=menu_item.price,
            )
        )

    new_order = Order(
        shop_id=shop.id,
        table_number=payload.table_number,
        total_amount=round(total_amount, 2),
        payment_method="Pay at Counter",
        payment_status="UNPAID",
        order_status="PENDING",
        customer_lat=payload.latitude,
        customer_lng=payload.longitude,
        customer_device_id=clean_device,
        customer_name=clean_name,
        items=order_lines,
    )
    db.add(new_order)
    record_shop_activity(db, shop, orders_delta=1, commit=False)
    db.commit()
    db.refresh(new_order)

    serialized = serialize_order(new_order)
    await ws_manager.broadcast(shop.shop_slug, "NEW_ORDER", serialized)
    return new_order


# ---------------------------------------------------------------------------
# Shop-Scoped Real-Time WebSocket Endpoint
# ---------------------------------------------------------------------------
@app.websocket("/ws/shops/{shop_slug}")
async def shop_websocket_endpoint(websocket: WebSocket, shop_slug: str):
    client_ip = (
        websocket.headers.get("cf-connecting-ip")
        or (websocket.headers.get("x-forwarded-for") or "").split(",")[0].strip()
        or (websocket.client.host if websocket.client else "unknown")
    )
    accepted = await ws_manager.connect(shop_slug, websocket, client_ip)
    if not accepted:
        return
    try:
        await websocket.send_json(
            {
                "type": "CONNECTED",
                "payload": {
                    "shop_slug": shop_slug,
                    "connections": ws_manager.connection_count(shop_slug),
                },
            }
        )
        while True:
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_json({"type": "PONG", "payload": {}})
    except WebSocketDisconnect:
        ws_manager.disconnect(shop_slug, websocket)
    except Exception:
        ws_manager.disconnect(shop_slug, websocket)
