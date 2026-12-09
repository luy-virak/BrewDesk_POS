<div align="center">

# ☕ BrewDesk (Brudus) — Multi-Tenant QR Coffee Shop POS & Ordering System

**A real-time, multi-tenant coffee shop Point-of-Sale (POS), Table & Counter QR ordering platform, and Super Admin console built for independent specialty cafés.**

<p>
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-6-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
</p>
<p>
  <img src="https://img.shields.io/badge/Python-3.11+-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python" />
  <img src="https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/PostgreSQL-Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase PostgreSQL" />
  <img src="https://img.shields.io/badge/Firebase_Auth-FFCA28?style=for-the-badge&logo=firebase&logoColor=black" alt="Firebase Auth" />
  <img src="https://img.shields.io/badge/Cloudflare_Pages-F38020?style=for-the-badge&logo=cloudflarepages&logoColor=white" alt="Cloudflare Pages" />
</p>

</div>

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    subgraph Clients["Clients (HTTPS / WSS)"]
        Guest["📱 Customer Phone\n(Table & Counter QR Menu)"]
        Barista["💻 Barista & Owner POS\n(Live Queue, Menu, Sales, QRs)"]
        SuperAdmin["🛡️ Developer Super Admin\n(Overview, Tenants, Gate, Logs)"]
    end

    subgraph Edge["Frontend Hosting"]
        CF["☁️ Cloudflare Pages\nReact 18 + TypeScript + Vite\nMaterial Design 3 UI"]
    end

    subgraph API["Backend Server (FastAPI + Uvicorn)"]
        MW["🔒 Security Middleware\nCORS • Payload Guard • Sliding-Window Rate Limiter"]
        REST["⚡ REST API Routers\nPublic QR • Owner POS • /api/admin/*"]
        WS["🔄 Shop-Scoped WebSocket Manager\nLive Orders • Stock Sync • Store Open/Closed"]
        Media["🖼️ Pillow WebP Pipeline\nAsync Logo & Drink Photo Compression"]
    end

    subgraph Cloud["Managed Cloud Services"]
        FB["🔥 Firebase Auth & Admin SDK\nEmail/Password • Google OAuth • Revocation Checks"]
        PG["🐘 Supabase PostgreSQL\nMulti-Tenant Tables + Audit Logs"]
    end

    Guest & Barista & SuperAdmin --> CF
    CF --> MW
    MW --> REST
    MW --> WS
    REST --> Media
    REST --> FB
    REST --> PG
    REST -. Broadcasts .-> WS
```

---

## ✨ Core Features

### 📱 Customer Mobile QR Ordering (`/order/:shopSlug`)
- **Zero-App QR Experience:** Guests scan a numbered **Table QR** or walk-in **Counter QR** (`table=0`) to browse the café's branded menu with live stock badges.
- **Drink Customization Sheet:** Cup quantity stepper, per-drink sugar modes (`0%–125%` percentage pills, sugar packets, or no sugar), ice level (`Less / Normal / Extra`), and barista notes.
- **Checkout & Live 3-Step Tracker:** Submit *Pay at Counter* orders with optional pickup name, GPS geofence verification, per-device order isolation, and live WebSocket status updates (`Pending → Preparing → Ready`).
- **Real-Time Store Closed Guard:** If a barista switches the shop to **Store Closed**, open guest menus immediately display a closed notice and block new orders (`403`).

### ☕ Barista & Café Admin POS Dashboard (`/barista/*`)
- **Live Order Queue (`/barista/orders`):** Real-time WebSocket ticket board with bell chime, `All Active / Unpaid / Preparing` sliding tabs, 1-tap `Pay` & `Complete`, and header **Store Open / Closed** toggle.
- **Menu & Stock Manager (`/barista/menu`):** Custom drink categories, inline price editing, automatic WebP photo compression, and live `In Stock / Sold Out` switches synced instantly to customer phones.
- **Daily Sales & Analytics (`/barista/sales`):** Real-time revenue, estimated net profit, total cups sold, top-selling drink, 5:00 AM–12:00 AM hourly rush chart (`1 Day / 1 Week / 1 Month / 1 Year`, timezone-aware), and CSV export.
- **Table & Counter QRs (`/barista/tables`):** Create numbered tables or Counter QR, monitor occupancy, save/print QR cards, configure GPS geofence radius (`15m–500m`), and rotate daily HMAC security tokens.

### 🛡️ Developer Super Admin Console (`/admin/*`)
- **Platform Overview (`/admin/overview`):** Live total revenue across all cafés, daily active users, new sign-ups, server uptime, interactive daily order volume chart, and regional distribution donut chart.
- **Coffee Shops & Users (`/admin/tenants`):** Global **New Shop Registrations** toggle (`OPEN` vs `PAUSED`), searchable/filterable tenant table, real 7-day `[Mon–Sun]` activity streaks, slide-over **Inspect** drawer, and cascade **Delete** (revokes Firebase user + deletes all shop data).
- **Registration Gate (`/admin/registration-gate`):** Pending onboarding review queue with `Approve` / `Reject` actions and decision history.
- **System Logs (`/admin/logs`):** Live chronological audit stream (`Login`, `Shop Created`, `Payment Processed`, `Admin Action`, `Error`) with 24h sparkline, search/filters, and server CSV export.

---

## 🔒 Security & Anti-Abuse Architecture

| Layer | Protection |
| --- | --- |
| **QR Token Rotation** | HMAC-SHA256 daily rotating tokens per table prevent remote screenshot reuse. |
| **GPS Geofence** | Haversine distance validation (`15m–500m` configurable per café) with graceful QR fallback. |
| **Per-Device Caps** | Max 2 concurrent unpaid orders per device (`customer_device_id`) without blocking other counter guests. |
| **DDoS & Concurrency** | Thread-safe sliding-window per-IP rate limiter, payload size caps, WebSocket caps, and PostgreSQL `statement_timeout`. |
| **Super Admin Lock** | Triple-claim check (`check_revoked=True` + constant-time `SUPER_ADMIN_UID` + verified `SUPER_ADMIN_EMAIL`), unauthorized intrusion logging, no-cache headers, and 30-min idle auto-lock. |

---

## 🗄️ Multi-Tenant Database Schema (PostgreSQL)

Full SQL reference lives in [`backend/schema.sql`](backend/schema.sql) and SQLAlchemy models in [`backend/models.py`](backend/models.py):

| Table | Purpose |
| --- | --- |
| `shops` | Café profiles, branding, GPS geofence, `is_open`, `region`, `auth_provider`, `approval_status`, `last_active_at` |
| `menu_items` | Scoped per shop (`shop_id` FK cascade), price, category, `sugar_type`, live stock & popularity flags |
| `shop_tables` | Numbered tables + Counter QR (`table_number = 0`), rotating `active_token`, `token_date`, `rotation_nonce` |
| `orders` | Order tickets, `payment_status`, `order_status`, `customer_device_id`, `customer_name`, GPS coords |
| `order_items` | Snapshotted line items (`ON DELETE SET NULL` on `menu_item_id` to preserve historical receipts) |
| `system_settings` | Global platform flags (e.g., `allow_new_signups`) |
| `shop_daily_activity` | Per-shop daily login & order counts powering 7-day streaks |
| `admin_audit_logs` | Real-time security & platform audit trail |

---

## 📁 Project Structure

```text
coffe_POS_system/
├── backend/
│   ├── main.py             # FastAPI app, POS & public QR endpoints, WebSockets, middleware
│   ├── admin_routes.py     # Super Admin /api/admin/* endpoints & audit helpers
│   ├── auth.py             # Firebase Admin verification & strict Super Admin guard
│   ├── models.py           # SQLAlchemy ORM models (8 multi-tenant tables)
│   ├── schemas.py          # Pydantic request/response schemas
│   ├── database.py         # PostgreSQL / SQLite engine & connection pooling
│   ├── geofence.py         # Haversine GPS perimeter & HMAC daily QR tokens
│   ├── media.py            # Pillow WebP compression (logos & drink photos)
│   ├── security.py         # Thread-safe sliding-window rate limiter & TTL cache
│   ├── ws_manager.py       # Shop-scoped WebSocket connection manager
│   └── schema.sql          # Authoritative PostgreSQL schema reference
└── frontend/
    ├── public/previews/    # Optimized WebP app previews for the landing page
    └── src/
        ├── App.tsx         # Routes, RequireShopOwner & RequireSuperAdmin guards
        ├── components/     # DashboardLayout, AdminLayout, AuthLayout, DrinkCustomizationSheet
        ├── contexts/       # AuthContext (Firebase), CartContext (sessionStorage)
        ├── lib/            # api.ts (REST + auto-reconnecting WS), firebase.ts, dashboardCache.ts
        └── pages/          # Landing, Help, Login, Onboarding, TableMenu, Checkout,
                            # BaristaOrders, MenuManager, DailySales, TableQRs,
                            # PlatformOverview, TenantsMonitor, RegistrationGate, SystemLogs
```

---

## 🚀 Local Development Setup

### 1. Clone the Repository
```bash
git clone https://github.com/<your-username>/brudus-coffee-pos.git
cd brudus-coffee-pos
```

### 2. Backend Setup (FastAPI)
```powershell
cd backend
python -m venv venv
.\venv\Scripts\activate
pip install -r requirements.txt
```

Create `backend/.env`:
```env
DATABASE_URL=postgresql://...
FIREBASE_CREDENTIALS_PATH=firebase-key.json
TOKEN_ROTATION_SECRET=change-this-to-a-long-random-secret
SUPER_ADMIN_UID=<your-firebase-uid>
SUPER_ADMIN_EMAIL=<your-developer-email>
```

Start FastAPI:
```powershell
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

### 3. Frontend Setup (React + Vite)
```powershell
cd frontend
npm install
```

Create `frontend/.env`:
```env
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
```

Start Vite:
```powershell
npm run dev -- --host
```

Open:
- **Landing & Login:** `http://localhost:5173`
- **Barista POS Dashboard:** `http://localhost:5173/barista/orders`
- **Super Admin Console:** `http://localhost:5173/admin/overview`

---

## ☁️ Production Deployment (Cloudflare Pages + Render/Railway)

1. **Backend (`backend/`):** Deploy on **Render** or **Railway** with `uvicorn main:app --host 0.0.0.0 --port $PORT`, setting `DATABASE_URL`, `TOKEN_ROTATION_SECRET`, `SUPER_ADMIN_UID`, `SUPER_ADMIN_EMAIL`, and `FIREBASE_SERVICE_ACCOUNT_JSON`.
2. **Frontend (`frontend/`):** Connect your GitHub repo to **Cloudflare Pages**:
   - **Root directory:** `frontend`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Environment variables:** `VITE_API_BASE_URL=https://<your-backend-url>` + all `VITE_FIREBASE_*` keys.
3. **Firebase Auth:** Add your `*.pages.dev` (and custom domain) under **Firebase Console → Authentication → Settings → Authorized domains**.

---

## 📄 License

MIT License
