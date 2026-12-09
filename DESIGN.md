---
name: Artisan Café (BrewDesk / BrewSync)
stitch_project_id: "6116486416771785382"
color_mode: LIGHT
font: PLUS_JAKARTA_SANS
icons: Material Symbols Outlined
colors:
  surface: "#fcf9f4"
  surface-dim: "#dcdad5"
  surface-bright: "#fcf9f4"
  surface-container-lowest: "#ffffff"
  surface-container-low: "#f6f3ee"
  surface-container: "#f0ede9"
  surface-container-high: "#ebe8e3"
  surface-container-highest: "#e5e2dd"
  surface-variant: "#e5e2dd"
  on-surface: "#1c1c19"
  on-surface-variant: "#4e4540"
  inverse-surface: "#31302d"
  inverse-on-surface: "#f3f0eb"
  outline: "#80756f"
  outline-variant: "#d2c4bd"
  surface-tint: "#6d5a50"
  background: "#fcf9f4"
  on-background: "#1c1c19"
  primary: "#130803"
  on-primary: "#ffffff"
  primary-container: "#2c1e16"
  on-primary-container: "#9a8479"
  inverse-primary: "#dac2b5"
  primary-fixed: "#f7ddd0"
  primary-fixed-dim: "#dac2b5"
  on-primary-fixed: "#261911"
  on-primary-fixed-variant: "#54433a"
  secondary: "#904d00"
  on-secondary: "#ffffff"
  secondary-container: "#fe932c"
  on-secondary-container: "#663500"
  secondary-fixed: "#ffdcc3"
  secondary-fixed-dim: "#ffb77d"
  on-secondary-fixed: "#2f1500"
  on-secondary-fixed-variant: "#6e3900"
  tertiary: "#000e02"
  on-tertiary: "#ffffff"
  tertiary-container: "#00280c"
  on-tertiary-container: "#079e46"
  tertiary-fixed: "#7ffc97"
  tertiary-fixed-dim: "#62df7d"
  on-tertiary-fixed: "#002109"
  on-tertiary-fixed-variant: "#005320"
  error: "#ba1a1a"
  on-error: "#ffffff"
  error-container: "#ffdad6"
  on-error-container: "#93000a"
typography:
  display-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 40px
    fontWeight: "700"
    lineHeight: 48px
    letterSpacing: -0.02em
  display-lg-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 28px
    fontWeight: "700"
    lineHeight: 36px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 32px
    fontWeight: "700"
    lineHeight: 40px
    letterSpacing: -0.015em
  headline-lg-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 24px
    fontWeight: "700"
    lineHeight: 32px
    letterSpacing: -0.015em
  headline-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 24px
    fontWeight: "600"
    lineHeight: 32px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 20px
    fontWeight: "600"
    lineHeight: 28px
  title-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: "600"
    lineHeight: 24px
  body-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: "400"
    lineHeight: 24px
  body-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: "400"
    lineHeight: 20px
  label-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: "600"
    lineHeight: 20px
    letterSpacing: 0.01em
  label-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 12px
    fontWeight: "600"
    lineHeight: 16px
    letterSpacing: 0.02em
rounded:
  DEFAULT: 0.25rem
  lg: 0.5rem
  xl: 0.75rem
  2xl: 1rem
  3xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  margin: 1.5rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

# Artisan Café Ordering & POS — Design System (`DESIGN.md`)

Extracted directly from Google Stitch project **"Artisan Café Ordering & POS"** (`projects/6116486416771785382`) across all 9 reference screens.

## 1. Brand & Aesthetic Direction

This Material Design 3 system powers both a mobile-first specialty coffee table-ordering flow and a high-speed Barista & Admin POS dashboard (**BrewDesk**). The visual language blends **Warm Minimalism** with crisp operational scannability:

- **Guest Experience (`CustomerLayout`):** Unhurried, tactile, and appetizing—set on warm cream surfaces (`#fcf9f4`) with square rounded drink photography, pill category filters, customizable sugar percentage (`0%`–`125%`) or packet controls, and a persistent floating espresso cart bar (`#2c1e16`).
- **Barista & Admin Experience (`DashboardLayout` & `AuthLayout`):** Calm, high-contrast operational clarity—anchored by a `w-64` deep espresso sidebar (`#2c1e16`), caramel active states (`#fe932c`), semantic payment/order badges, tabular numerals, and real-time WebSocket feedback.

---

## 2. Material Design 3 Color Tokens

| Token | Hex | Role & Usage |
| :--- | :--- | :--- |
| `surface` / `background` | `#fcf9f4` | Primary warm cream canvas for mobile menus, headers, and auth pages |
| `surface-container-lowest` | `#ffffff` | Elevated cards, order tickets, modals, bottom sheets, KPI tiles |
| `surface-container-low` | `#f6f3ee` | POS main workspace backdrop, input backgrounds, nested ticket rows |
| `surface-container` | `#f0ede9` | Subtle badges, dividers, inactive controls, secondary containers |
| `surface-container-high` | `#ebe8e3` | Hover states on neutral pills, progress track backgrounds |
| `surface-container-highest` / `surface-variant` | `#e5e2dd` | Hairline dividers, drag handles, inactive switches |
| `surface-dim` | `#dcdad5` | Disabled switch tracks and muted surfaces |
| `primary` | `#130803` | Deepest roast espresso for primary headings, active pills, dark hovers |
| `primary-container` | `#2c1e16` | Core brand container: POS sidebar, primary CTAs, floating cart bar, locked table pill |
| `on-primary` | `#ffffff` | Crisp white text & icons on `primary` / `primary-container` |
| `on-primary-container` | `#9a8479` | Muted warm taupe subtext inside dark espresso hero cards |
| `primary-fixed` / `primary-fixed-dim` | `#f7ddd0` / `#dac2b5` | Warm latte tint for sugar-packet pills, table badges, ambient blurs |
| `on-primary-fixed` / `on-primary-fixed-variant` | `#261911` / `#54433a` | High-contrast text inside `primary-fixed` badges |
| `secondary` | `#904d00` | Roasted caramel accent text, prices, icons, links |
| `secondary-container` | `#fe932c` | Vibrant caramel accent: active sidebar nav, "Popular" badges, OTP verify CTA, chart highlights |
| `on-secondary-container` | `#663500` | Dark amber text on `secondary-container` |
| `secondary-fixed` / `secondary-fixed-dim` | `#ffdcc3` / `#ffb77d` | Soft caramel pill fill (`75% Sugar`, `PAID • PREPARING`, `Barista Pick`) |
| `on-secondary-fixed` / `on-secondary-fixed-variant` | `#2f1500` / `#6e3900` | Dark warm brown text on `secondary-fixed` pills |
| `tertiary` / `tertiary-container` | `#000e02` / `#00280c` | Deep botanical green for confirmed order button transitions |
| `on-tertiary-container` | `#079e46` | Emerald status indicator dots, `In Stock` toggle switches, GPS verified shields, `+12%` sparklines |
| `tertiary-fixed` / `tertiary-fixed-dim` | `#7ffc97` / `#62df7d` | Mint green fill for `PAID`, `READY FOR PICKUP`, `Mark Paid & Prepare` buttons |
| `on-tertiary-fixed` / `on-tertiary-fixed-variant` | `#002109` / `#005320` | Deep forest text on `tertiary-fixed` badges and buttons |
| `error` / `on-error` | `#ba1a1a` / `#ffffff` | Crimson alert text, `Out of Stock` labels, unpaid table totals |
| `error-container` / `on-error-container` | `#ffdad6` / `#93000a` | Soft crimson fill & dark red text for `UNPAID • PAY AT COUNTER`, `Sold Out`, and `Cancel` buttons |
| `on-surface` / `on-surface-variant` | `#1c1c19` / `#4e4540` | Body copy, drink titles, descriptions, metadata |
| `outline` / `outline-variant` | `#80756f` / `#d2c4bd` | Input placeholders, subtle card borders (`border-outline-variant`), dashed chart gridlines |

---

## 3. Typography Scale (`Plus Jakarta Sans`)

Google Font import:
```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
```

| Token Class | Size | Line Height | Weight | Letter Spacing | Primary Use |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `text-display-lg` | `40px` | `48px` | `700` | `-0.02em` | Desktop POS KPI hero figures (`$482.50`, `138 Cups`) |
| `text-display-lg-mobile` | `28px` | `36px` | `700` | `-0.02em` | Mobile Order Ticket number (`#104`) |
| `text-headline-lg` | `32px` | `40px` | `700` | `-0.015em` | Page headers (`Menu & Catalog Manager`, `Set Up Your Coffee Shop`) |
| `text-headline-lg-mobile` | `24px` | `32px` | `700` | `-0.015em` | Drink Customization bottom-sheet title |
| `text-headline-md` | `24px` | `32px` | `600` | `-0.01em` | Section headers (`Live Order Queue`, `Welcome back`) |
| `text-headline-sm` | `20px` | `28px` | `600` | `0em` | Ticket table headers (`TABLE 4`), drink card titles, brand wordmark |
| `text-title-md` | `16px` | `24px` | `600` | `0em` | Primary button labels, line-item names, prices |
| `text-body-lg` | `16px` | `24px` | `400` | `0em` | Primary form inputs (`The Roastery Room`) |
| `text-body-md` | `14px` | `20px` | `400` | `0em` | Drink descriptions, helper copy, table rows |
| `text-label-lg` | `14px` | `20px` | `600` | `0.01em` | Category filter pills, sugar/ice pills, sidebar nav links |
| `text-label-sm` | `12px` | `16px` | `600` | `0.02em` | Status badges, KPI eyebrows, sugar tags, timestamps |

- **Tabular Numerals:** Apply `tabular-nums` on prices, cup steppers, timers, OTP inputs, and revenue totals.

---

## 4. Iconography (`Material Symbols Outlined`)

Google Font setup:
```html
<link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=swap" rel="stylesheet" />
```

CSS utility rules:
```css
.material-symbols-outlined {
  font-family: 'Material Symbols Outlined';
  font-weight: normal;
  font-style: normal;
  line-height: 1;
  letter-spacing: normal;
  text-transform: none;
  display: inline-block;
  white-space: nowrap;
  word-wrap: normal;
  direction: ltr;
  font-variation-settings: 'FILL' 0, 'wght' 400, 'GRAD' 0, 'opsz' 24;
}

.material-symbols-filled {
  font-variation-settings: 'FILL' 1, 'wght' 400, 'GRAD' 0, 'opsz' 24;
}
```

Key icons used across the 9 Stitch screens:
- **Brand & Auth:** `coffee`, `local_cafe`, `storefront`, `smartphone`, `mark_chat_read`, `verified_user`, `my_location`, `near_me`, `add_a_photo`, `photo_camera`
- **Mobile Ordering:** `lock`, `restaurant_menu`, `shopping_bag`, `add`, `remove`, `close`, `water_drop`, `grain`, `point_of_sale`, `check`, `coffee_maker`, `notifications_active`
- **Barista POS & Analytics:** `receipt_long`, `payments`, `qr_code_2`, `trending_up`, `schedule`, `check_circle`, `edit`, `edit_note`, `add_circle`, `search`, `bar_chart`, `print`, `download`, `content_copy`, `table_restaurant`, `room_service`, `chair`, `qr_code_scanner`, `sync`

---

## 5. Stitch Screen Inventory (All 9 Screens)

1. **Coffee Shop Owner Login** (`/login`, `bc4a6d7487b14b378b49565777af8802`) — `web_standard` dual-column card with live POS ticket preview (`bg-primary-container`), 1-tap Gmail login, and `+855` Cambodia Phone SMS OTP flow.
2. **Create Your Coffee Shop Profile** (`/onboarding`, `c54bfaf9b1ad408f91e73c1d6d7a2e67`) — `web_standard` centered setup card with circular logo dropzone, shop name & slug generator, and GPS Geofence sync (`50m` / `100m` / `150m`).
3. **Table Menu** (`/order/:shopSlug`, `aa99828fceb34348bb4936f461a9e701`) — `mobile_tab` guest menu with dynamic café logo/name, Verified Table Location shield + locked `Table {num}` pill, category pills, 2-column drink grid, floating `bg-primary-container` cart bar, and bottom tab bar.
4. **Drink Customization** (Modal on `/order/:shopSlug`, `5987914351d9440ba613ebcd37608e65`) — `rounded-t-3xl` bottom sheet over `bg-primary/45` scrim with cup stepper (`- 1 +`), sugar percentage pills (`0%`, `10%`, `25%`, `50%`, `70%`, `75%`, `100%`, `125%`) or sugar packet counter, ice level pills (`Less Ice`, `Normal`, `Extra Ice`), special note input, and `Add to Order — $X.XX` CTA.
5. **Checkout & Pay at Counter Confirmation** (`/order/:shopSlug/checkout`, `a10d11bf949d437897ae5f80ed4117d3`) — `mobile_stack` itemized order list with sugar pills, Pay at Counter banner, `Place Order (Pay at Counter)` CTA, and live WebSocket Order Ticket (`#104`) with 3-step horizontal tracker (`Order Sent` → `Preparing` → `Ready for Pickup`).
6. **Barista & Admin POS Dashboard** (`/barista/orders`, `a49d9607891f4c748cc8f12c5176be5b`) — `web_dashboard` with `w-64` espresso sidebar, 4-card KPI strip, 3-column live WebSocket ticket queue (`Mark Paid & Prepare`, `Mark Ready`/`Complete`, `Cancel`) with audio chime, and quick menu stock controls.
7. **Menu Manager** (`/barista/menu`, `c60bdc9ca78c4e619663a4ee3585c37a`) — 4-column catalog grid with category chips, search/sort controls, inline price editing, sugar mode selector (`percentage`, `packets`, `none`), instant `In Stock` / `Out of Stock` switch, and Add/Edit Drink modal with WebP upload.
8. **Daily Sales** (`/barista/sales`, `504c56c2f40c491ba69214f7f8986aa2`) — Store intelligence KPI bento grid (Total Revenue, Net Profit, Total Cups Sold with Hot/Cold split, Peak Rush Window), interactive 7 AM – 5 PM Hourly Sales & Order Traffic bar chart, and searchable Recent Transactions table with inline `Collect` action for unpaid counter orders and receipt printing.
9. **Table QRs** (`/barista/tables`, `fd94c48ca83444ee970bce53da82458d`) — Dine-in KPI cards, search & zone/occupancy filters, Add New Table modal, and 4-column table QR cards with live active order status, café-branded QR code (`/order/{shopSlug}?table={num}&token={dailyToken}`), Copy Link, Download QR, Print QR, and Rotate Token actions.
