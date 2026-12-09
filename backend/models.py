from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Shop(Base):
    __tablename__ = "shops"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    owner_uid = Column(String, unique=True, nullable=False, index=True)
    owner_contact = Column(String, nullable=False)
    shop_name = Column(String, nullable=False)
    shop_slug = Column(String, unique=True, nullable=False, index=True)
    logo_url = Column(String, nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    geofence_radius_m = Column(Integer, default=50, nullable=False)
    is_open = Column(Boolean, default=True, nullable=False)
    auth_provider = Column(String, default="gmail", nullable=False)  # 'gmail' | 'phone'
    approval_status = Column(
        String, default="APPROVED", nullable=False
    )  # 'PENDING' | 'APPROVED' | 'REJECTED'
    region = Column(String, default="Phnom Penh", nullable=False)
    last_active_at = Column(DateTime, default=utc_now, nullable=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    menu_items = relationship(
        "MenuItem", back_populates="shop", cascade="all, delete-orphan"
    )
    tables = relationship(
        "ShopTable", back_populates="shop", cascade="all, delete-orphan"
    )
    orders = relationship(
        "Order", back_populates="shop", cascade="all, delete-orphan"
    )
    daily_activities = relationship(
        "ShopDailyActivity", back_populates="shop", cascade="all, delete-orphan"
    )


class MenuItem(Base):
    __tablename__ = "menu_items"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    shop_id = Column(
        Integer, ForeignKey("shops.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name = Column(String, nullable=False)
    description = Column(String, nullable=True, default="")
    price = Column(Float, nullable=False)
    image_url = Column(String, nullable=False)
    category = Column(String, default="Iced Coffee", nullable=False)
    sugar_type = Column(
        String, default="percentage", nullable=False
    )  # 'percentage', 'packets', 'none'
    is_available = Column(Boolean, default=True, nullable=False)
    is_popular = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    shop = relationship("Shop", back_populates="menu_items")


class ShopTable(Base):
    __tablename__ = "shop_tables"
    __table_args__ = (
        UniqueConstraint("shop_id", "table_number", name="uq_shop_table_num"),
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    shop_id = Column(
        Integer, ForeignKey("shops.id", ondelete="CASCADE"), nullable=False, index=True
    )
    table_number = Column(Integer, nullable=False)
    zone_name = Column(String, default="Main Dining", nullable=False)
    seating_capacity = Column(Integer, default=4, nullable=False)
    location_tag = Column(String, nullable=True, default="")
    active_token = Column(String, nullable=False)
    token_date = Column(String, nullable=False)
    rotation_nonce = Column(Integer, default=0, nullable=False)
    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now, nullable=False)

    shop = relationship("Shop", back_populates="tables")


class Order(Base):
    __tablename__ = "orders"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    shop_id = Column(
        Integer, ForeignKey("shops.id", ondelete="CASCADE"), nullable=False, index=True
    )
    table_number = Column(Integer, nullable=False)
    total_amount = Column(Float, nullable=False)
    payment_method = Column(String, default="Pay at Counter", nullable=False)
    payment_status = Column(
        String, default="UNPAID", nullable=False
    )  # 'UNPAID', 'PAID', 'CANCELLED'
    order_status = Column(
        String, default="PENDING", nullable=False
    )  # 'PENDING', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED'
    customer_lat = Column(Float, nullable=True)
    customer_lng = Column(Float, nullable=True)
    customer_device_id = Column(String, nullable=True, index=True)
    customer_name = Column(String, nullable=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    shop = relationship("Shop", back_populates="orders")
    items = relationship(
        "OrderItem", back_populates="order", cascade="all, delete-orphan"
    )


class OrderItem(Base):
    __tablename__ = "order_items"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    order_id = Column(
        Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True
    )
    menu_item_id = Column(
        Integer, ForeignKey("menu_items.id", ondelete="SET NULL"), nullable=True
    )
    item_name = Column(String, nullable=False)
    item_image_url = Column(String, nullable=True)
    item_category = Column(String, nullable=True, default="Iced Coffee")
    quantity = Column(Integer, default=1, nullable=False)
    sugar_selection = Column(String, default="100%", nullable=False)
    ice_level = Column(String, default="Normal", nullable=False)
    special_note = Column(String, nullable=True, default="")
    unit_price = Column(Float, nullable=False)

    order = relationship("Order", back_populates="items")


class SystemSetting(Base):
    __tablename__ = "system_settings"

    setting_key = Column(String, primary_key=True)
    setting_value = Column(Boolean, default=True, nullable=False)
    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now, nullable=False)


class ShopDailyActivity(Base):
    __tablename__ = "shop_daily_activity"
    __table_args__ = (
        UniqueConstraint("shop_id", "activity_date", name="uq_shop_activity_day"),
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    shop_id = Column(
        Integer, ForeignKey("shops.id", ondelete="CASCADE"), nullable=False, index=True
    )
    activity_date = Column(String, nullable=False, index=True)  # YYYY-MM-DD (UTC)
    login_count = Column(Integer, default=0, nullable=False)
    orders_processed = Column(Integer, default=0, nullable=False)

    shop = relationship("Shop", back_populates="daily_activities")


class AdminAuditLog(Base):
    __tablename__ = "admin_audit_logs"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    event_type = Column(
        String, nullable=False, index=True
    )  # 'Login' | 'Shop Created' | 'Payment Processed' | 'Error' | 'Admin Action'
    actor_contact = Column(String, nullable=True)
    shop_name = Column(String, nullable=True)
    details = Column(String, nullable=False)
    created_at = Column(DateTime, default=utc_now, nullable=False, index=True)
