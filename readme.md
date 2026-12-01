☕ BrewDesk — Multi-Tenant Real-Time QR Coffee Shop POS & Ordering System

BrewDesk is a mobile-first, real-time coffee shop ordering and point-of-sale (POS) platform built with a warm Material Design 3 interface (Plus Jakarta Sans, espresso #2c1e16, cream #fcf9f4, and caramel #fe932c).

Coffee shop owners sign in with Mobile Phone OTP (+855) or Gmail, brand their shop with a custom Name, Logo, and GPS Geofence, and generate table QR codes. Customers scan the table QR code on their phone to browse that shop's visual menu, select cup quantities and sugar levels (0% to 125% or sugar packets), and submit "Pay at Counter" orders—while baristas manage live WebSocket tickets, customize their menu catalog, and track daily revenue.

✨ Key Features

🔐 Owner Login & Multi-Tenant Shop Onboarding (/login & /onboarding)

Passwordless Authentication: Sign in with 1-Tap Gmail or Mobile Phone SMS OTP (+855) via Firebase Auth.

Custom Café Branding: Upload your shop Logo, set your Coffee Shop Name, and pin your Shop GPS Location to launch a dedicated, branded QR menu.

📱 Customer Mobile Ordering (/order/{shop_slug})

Zero-App QR Experience: Opens directly in mobile browsers with the café's logo, name, verified location badge, and locked table indicator (e.g., Table 4).

Visual Menu & Category Filters: Browse All, Iced Coffee, Hot Coffee, Matcha & Tea, and Pastries with high-resolution drink photos and live Sold Out updates.

Drink Customization Bottom Sheet:

Number of Cups: Stepper (- 1 +).

Flexible Sugar Controls: Choose percentage pills (0%, 10%, 25%, 50%, 70%, 75%, 100%, 125%) or Sugar Packets (0, 1, 2, 3...) configured per drink by the barista.

Ice Level & Notes: Less Ice, Normal, Extra Ice, plus custom barista notes.

Pay at Counter Checkout (/checkout): Submit orders without online payment friction and watch a live 3-step WebSocket progress tracker (Order Sent → Preparing → Ready for Pickup).

🧑‍🍳 Barista & Admin POS Dashboard (/barista/*)

Live Order Queue (/barista/orders): Real-time WebSocket ticket board with audio chime, KPI summary strip, highlighted sugar badges, and one-click Mark Paid & Prepare, Mark Ready, and Cancel controls.

Menu Manager (/barista/menu): Add/edit drinks, upload photos, adjust prices inline, switch per-drink sugar modes (Percentage 0–125% vs Sugar Packets), and toggle In Stock / Out of Stock in real time.

Daily Sales & Analytics (/barista/sales): Live tracking for Today's Revenue, Net Profit, Total Cups Sold (Hot vs. Cold split), Peak Rush Window, an Hourly Sales & Order Traffic chart, and a searchable transaction ledger.

Table QRs & Floor Status (/barista/tables): Monitor occupied vs. vacant tables, add new tables, copy/download/print branded QR codes, and rotate daily security tokens.

🛡️ Anti-Abuse & QR Security

Rotating Table Tokens: Invalidates old QR code screenshots taken by pranksters.

GPS Geofence Enforcement: Verifies via HTML5 Geolocation and the Haversine formula that the customer is physically inside the café's perimeter before accepting orders.

Unpaid Order Rate-Limiting: Caps concurrent UNPAID counter orders per table/device.

🛠️ Tech Stack

Frontend: React, TypeScript, Vite, Tailwind CSS, React Router, Material Symbols Outlined

Authentication: Firebase Authentication (Phone SMS OTP + Google OAuth)

Backend & Real-Time: FastAPI (Python) + WebSockets

Database: PostgreSQL / SQLite

Image Optimization: Python Pillow (auto-compresses logos and drink photos to WebP)

🗄️ Multi-Tenant Database Schema

-- 1. Coffee Shops (Created after Phone OTP or Gmail Login)
CREATE TABLE shops (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_uid TEXT UNIQUE NOT NULL,
    owner_contact TEXT NOT NULL,
    shop_name TEXT NOT NULL,
    shop_slug TEXT UNIQUE NOT NULL,
    logo_url TEXT,
    latitude REAL,
    longitude REAL,
    geofence_radius_m INTEGER DEFAULT 50,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Menu Items (Scoped per Shop)
CREATE TABLE menu_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shop_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    price DECIMAL(10, 2) NOT NULL,
    image_url TEXT NOT NULL,
    category TEXT DEFAULT 'Iced Coffee',
    sugar_type TEXT DEFAULT 'percentage', -- 'percentage', 'packets', 'none'
    is_available BOOLEAN DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
);

-- 3. Tables & Rotating QR Security Tokens
CREATE TABLE shop_tables (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shop_id INTEGER NOT NULL,
    table_number INTEGER NOT NULL,
    zone_name TEXT DEFAULT 'Main Dining',
    active_token TEXT NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(shop_id, table_number),
    FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
);

-- 4. Orders (Pay at Counter)
CREATE TABLE orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shop_id INTEGER NOT NULL,
    table_number INTEGER NOT NULL,
    total_amount DECIMAL(10, 2) NOT NULL,
    payment_method TEXT DEFAULT 'Pay at Counter',
    payment_status TEXT DEFAULT 'UNPAID', -- 'UNPAID', 'PAID', 'CANCELLED'
    order_status TEXT DEFAULT 'PENDING',  -- 'PENDING', 'PREPARING', 'READY', 'COMPLETED'
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
);

-- 5. Order Line Items
CREATE TABLE order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    menu_item_id INTEGER NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    sugar_selection TEXT NOT NULL DEFAULT '100%',
    ice_level TEXT DEFAULT 'Normal',
    special_note TEXT,
    unit_price DECIMAL(10, 2) NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (menu_item_id) REFERENCES menu_items(id)
);


🚀 Getting Started

1. Clone the Repository

git clone https://github.com/yourusername/brewdesk-coffee-pos.git
cd brewdesk-coffee-pos


2. Backend Setup (FastAPI)

cd backend
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip install fastapi uvicorn sqlalchemy websockets pillow python-multipart firebase-admin


Place your Firebase Admin service account JSON at /backend/firebase-key.json and start the server:

uvicorn main:app --reload --port 8000


3. Frontend Setup (React + TypeScript + Tailwind)

cd ../frontend
npm install firebase react-router-dom qrcode.react
npm run dev


Owner Login & Onboarding: http://localhost:5173/login

Barista & Admin POS Dashboard: http://localhost:5173/barista/orders

Customer Table QR Menu: http://localhost:5173/order/the-roastery-room?table=4&token=demo

🔒 HTTPS Deployment Note

Deploy both frontend and backend over HTTPS in production so mobile browsers enable the HTML5 Geolocation API for the anti-prank geofence and Firebase Phone OTP reCAPTCHA verification.

📄 License

MIT License