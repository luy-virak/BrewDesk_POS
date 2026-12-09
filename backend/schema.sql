-- BrewDesk Multi-Tenant Coffee Shop POS & QR Ordering Schema (PostgreSQL / Supabase)
-- Note: FastAPI/SQLAlchemy automatically creates & migrates these tables on startup.
-- This file serves as the authoritative SQL reference matching backend/models.py.

-- 1. Coffee Shops (Created after Email/Password or Gmail Login)
CREATE TABLE IF NOT EXISTS shops (
    id SERIAL PRIMARY KEY,
    owner_uid VARCHAR NOT NULL UNIQUE,
    owner_contact VARCHAR NOT NULL,
    shop_name VARCHAR NOT NULL,
    shop_slug VARCHAR NOT NULL UNIQUE,
    logo_url VARCHAR,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    geofence_radius_m INTEGER NOT NULL DEFAULT 50,
    is_open BOOLEAN NOT NULL DEFAULT TRUE,
    auth_provider VARCHAR(20) NOT NULL DEFAULT 'gmail',
    approval_status VARCHAR(20) NOT NULL DEFAULT 'APPROVED',
    region VARCHAR(60) NOT NULL DEFAULT 'Phnom Penh',
    last_active_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. Menu Items (Scoped per Shop, supports custom categories)
CREATE TABLE IF NOT EXISTS menu_items (
    id SERIAL PRIMARY KEY,
    shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    name VARCHAR NOT NULL,
    description VARCHAR DEFAULT '',
    price DOUBLE PRECISION NOT NULL,
    image_url VARCHAR NOT NULL DEFAULT '',
    category VARCHAR NOT NULL DEFAULT 'Iced Coffee',
    sugar_type VARCHAR NOT NULL DEFAULT 'percentage', -- 'percentage', 'packets', 'none'
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    is_popular BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS ix_menu_items_shop_id ON menu_items(shop_id);

-- 3. Tables & Counter QR Codes (table_number = 0 represents Counter Pickup QR)
CREATE TABLE IF NOT EXISTS shop_tables (
    id SERIAL PRIMARY KEY,
    shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    table_number INTEGER NOT NULL,
    zone_name VARCHAR NOT NULL DEFAULT 'Main Dining',
    seating_capacity INTEGER NOT NULL DEFAULT 4,
    location_tag VARCHAR DEFAULT '',
    active_token VARCHAR NOT NULL,
    token_date VARCHAR NOT NULL,
    rotation_nonce INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_shop_table_num UNIQUE (shop_id, table_number)
);

CREATE INDEX IF NOT EXISTS ix_shop_tables_shop_id ON shop_tables(shop_id);

-- 4. Orders (Pay at Counter, Per-Device Isolation & Optional Counter Pickup Name)
CREATE TABLE IF NOT EXISTS orders (
    id SERIAL PRIMARY KEY,
    shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    table_number INTEGER NOT NULL,
    total_amount DOUBLE PRECISION NOT NULL,
    payment_method VARCHAR NOT NULL DEFAULT 'Pay at Counter',
    payment_status VARCHAR NOT NULL DEFAULT 'UNPAID', -- 'UNPAID', 'PAID', 'CANCELLED'
    order_status VARCHAR NOT NULL DEFAULT 'PENDING',  -- 'PENDING', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED'
    customer_lat DOUBLE PRECISION,
    customer_lng DOUBLE PRECISION,
    customer_device_id VARCHAR(80),
    customer_name VARCHAR(80),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS ix_orders_shop_id ON orders(shop_id);
CREATE INDEX IF NOT EXISTS ix_orders_customer_device_id ON orders(customer_device_id);
CREATE INDEX IF NOT EXISTS ix_orders_created_at ON orders(created_at);

-- 5. Order Line Items (Snapshotted item metadata for historical receipts & sales)
CREATE TABLE IF NOT EXISTS order_items (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    menu_item_id INTEGER REFERENCES menu_items(id) ON DELETE SET NULL,
    item_name VARCHAR NOT NULL,
    item_image_url VARCHAR,
    item_category VARCHAR DEFAULT 'Iced Coffee',
    quantity INTEGER NOT NULL DEFAULT 1,
    sugar_selection VARCHAR NOT NULL DEFAULT '100%',
    ice_level VARCHAR NOT NULL DEFAULT 'Normal',
    special_note VARCHAR DEFAULT '',
    unit_price DOUBLE PRECISION NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_order_items_order_id ON order_items(order_id);

-- 6. Global Platform System Settings (e.g., allow_new_signups)
CREATE TABLE IF NOT EXISTS system_settings (
    setting_key VARCHAR PRIMARY KEY,
    setting_value BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 7. Daily Shop Activity (7-Day Streak & Daily Active Tracking)
CREATE TABLE IF NOT EXISTS shop_daily_activity (
    id SERIAL PRIMARY KEY,
    shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    activity_date VARCHAR(10) NOT NULL,
    login_count INTEGER NOT NULL DEFAULT 0,
    orders_processed INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT uq_shop_activity_day UNIQUE (shop_id, activity_date)
);

CREATE INDEX IF NOT EXISTS ix_shop_daily_activity_shop_id ON shop_daily_activity(shop_id);
CREATE INDEX IF NOT EXISTS ix_shop_daily_activity_date ON shop_daily_activity(activity_date);

-- 8. Super Admin Audit & System Logs
CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id SERIAL PRIMARY KEY,
    event_type VARCHAR(40) NOT NULL,
    actor_contact VARCHAR,
    shop_name VARCHAR,
    details TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS ix_admin_audit_logs_event_type ON admin_audit_logs(event_type);
CREATE INDEX IF NOT EXISTS ix_admin_audit_logs_created_at ON admin_audit_logs(created_at);
