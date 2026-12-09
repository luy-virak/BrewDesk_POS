import React, { useState } from "react";
import { Link } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { MaterialIcon } from "../components/MaterialIcon";

const HERO_IMG =
  "https://lh3.googleusercontent.com/aida-public/AB6AXuBCP7YvFmHwKxdNGTDgRn_UOTrKI0F5-N9JZKEQVjBDRx6UrwBkq10tmJ7KpqvbhXOPnVW2MfAFVN6nZKF8GfOY9VuIOTwcR1cI_2MytSWcwN3IDpUup8042IMS2_6rPPsc7-nuyniBGlVtu8UZyO-NOLAo9OkhphGkSi8J3m4xpPdTuwcYn_Zxj5p0q4GrHFA06dkImDB8vYQ5n9XxE5drFb4mQhqfgd0Gw2hZylo";

const DESKTOP_SCREENS = [
  {
    id: "orders",
    label: "Live Orders",
    icon: "receipt_long",
    image: "/previews/live-orders.webp",
    title: "Live Barista Order Queue",
    caption:
      "Real-time incoming table & counter tickets with bell chime alerts, 1-tap Pay & Complete, and instant Store Open / Closed control.",
  },
  {
    id: "menu",
    label: "Menu Manager",
    icon: "restaurant_menu",
    image: "/previews/menu-manager.webp",
    title: "Menu & Live Stock Manager",
    caption:
      "Create custom drink categories, edit prices inline, compress photos automatically to WebP, and flip Sold Out switches synced live to customer phones.",
  },
  {
    id: "sales",
    label: "Daily Sales",
    icon: "payments",
    image: "/previews/daily-sales.webp",
    title: "Daily Sales & Rush Analytics",
    caption:
      "Track paid revenue, estimated net profit, total cups sold, top-selling drinks, and hourly rush charts (1 Day to 1 Year) with 1-click CSV export.",
  },
  {
    id: "tables",
    label: "Table QRs",
    icon: "qr_code_2",
    image: "/previews/table-qrs.webp",
    title: "Table & Counter QR Studio",
    caption:
      "Generate, save, and print QR codes for every numbered table plus a dedicated Counter QR—protected by daily rotating tokens and GPS geofencing.",
  },
] as const;

const MOBILE_SCREENS = [
  {
    step: "01",
    title: "Table & Counter Menu",
    caption:
      "Guests scan the table or counter QR to browse your branded menu with live stock badges—no app download needed.",
    image: "/previews/table-menu.webp",
  },
  {
    step: "02",
    title: "Drink Customization",
    caption:
      "Select cup count, sugar percentage (0%–125%) or sugar packets, ice level, and special barista notes before adding to bag.",
    image: "/previews/drink-customize.webp",
  },
  {
    step: "03",
    title: "Checkout & Live Tracker",
    caption:
      "Submit directly to the espresso bar with GPS perimeter verification and watch live 3-step order progress from Pending to Ready.",
    image: "/previews/checkout-tracker.webp",
  },
];

const SYSTEM_FEATURES = [
  {
    icon: "receipt_long",
    accentBg: "bg-secondary-fixed/60 text-on-secondary-fixed-variant",
    title: "Live Barista Order Queue",
    description:
      "Incoming table and counter tickets chime instantly. Filter by All Active, Unpaid, or Preparing, settle in 1 tap with Pay, and toggle Store Open / Closed anytime.",
  },
  {
    icon: "qr_code_2",
    accentBg: "bg-primary-fixed/70 text-primary-container",
    title: "Table & Counter QR Studio",
    description:
      "Generate, save, and print QR cards for every numbered table plus a dedicated walk-in Counter QR with daily rotating security tokens.",
  },
  {
    icon: "tune",
    accentBg: "bg-tertiary-fixed/50 text-on-tertiary-fixed-variant",
    title: "Drink Customization & Sugar Modes",
    description:
      "Supports sugar percentages (0%–125%), sugar packets, or no sugar, alongside ice level and custom barista notes—zero misheard orders.",
  },
  {
    icon: "restaurant_menu",
    accentBg: "bg-secondary-fixed/60 text-on-secondary-fixed-variant",
    title: "Menu & Live Stock Manager",
    description:
      "Organize drinks into custom categories, edit prices inline, compress photos automatically to WebP, and sync Sold Out toggles live.",
  },
  {
    icon: "payments",
    accentBg: "bg-primary-fixed/70 text-primary-container",
    title: "Daily Sales & Rush Analytics",
    description:
      "Monitor paid revenue, estimated net profit, total cups sold, top-selling drinks, and hourly rush traffic (5 AM–12 AM) with CSV export.",
  },
  {
    icon: "verified_user",
    accentBg: "bg-tertiary-fixed/50 text-on-tertiary-fixed-variant",
    title: "GPS Geofence & Device Protection",
    description:
      "Pin your café's GPS perimeter (15m–500m) to stop prank orders from outside, with per-device isolation and a 2-unpaid-order cap.",
  },
];

export const LandingPage: React.FC = () => {
  const [activeDesktopTab, setActiveDesktopTab] =
    useState<(typeof DESKTOP_SCREENS)[number]["id"]>("orders");

  const activeDesktop =
    DESKTOP_SCREENS.find((s) => s.id === activeDesktopTab) ||
    DESKTOP_SCREENS[0];

  return (
    <AuthLayout>
      <div className="w-full relative overflow-hidden">
        {/* Ambient Warm Glow Accents */}
        <div className="absolute top-6 -left-24 w-96 h-96 rounded-full bg-secondary-fixed/25 blur-3xl pointer-events-none -z-10" />
        <div className="absolute bottom-12 -right-24 w-96 h-96 rounded-full bg-primary-fixed/30 blur-3xl pointer-events-none -z-10" />

        <div className="w-full max-w-6xl mx-auto flex flex-col gap-20 py-4">
          {/* 1. Clean Hero Section */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center pt-2 relative animate-fade-in">
            <div className="lg:col-span-7 flex flex-col items-start gap-6">
              <h1 className="font-display-lg text-display-lg text-primary leading-[1.1] tracking-tight">
                The complete Coffee POS from table QR to espresso bar.
              </h1>

              <p className="font-body-lg text-body-lg text-on-surface-variant leading-relaxed max-w-xl">
                BrewDesk unites table &amp; counter QR ordering, live barista
                ticket queues, real-time menu &amp; stock control, and daily
                sales analytics—built specifically for independent coffee shops.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <Link
                  to="/login?mode=signup"
                  className="inline-flex items-center gap-2 bg-primary-container text-on-primary hover:bg-primary px-7 py-3.5 rounded-full font-semibold text-sm tracking-wide shadow-sm"
                >
                  <span>Get Started</span>
                  <MaterialIcon
                    name="arrow_forward"
                    className="text-[18px] text-secondary-fixed"
                  />
                </Link>
                <Link
                  to="/login?mode=signin"
                  className="bg-surface-container-lowest text-primary-container border border-primary-container/25 hover:border-primary-container hover:bg-surface-container-low px-7 py-3.5 rounded-full font-semibold text-sm tracking-wide"
                >
                  Login
                </Link>
                <a
                  href="#system-showcase"
                  className="inline-flex items-center gap-1.5 px-4 py-3.5 rounded-full text-on-surface-variant hover:text-primary font-label-lg text-label-lg"
                >
                  <span>Preview the App</span>
                  <MaterialIcon name="expand_more" className="text-[18px]" />
                </a>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-2xl overflow-hidden bg-surface-container-lowest p-2.5 shadow-md border border-outline-variant/40">
                <img
                  src={HERO_IMG}
                  alt="Specialty coffee shop barista at the counter"
                  className="w-full aspect-[4/3] lg:aspect-[4/5] object-cover rounded-xl"
                />
              </div>
            </div>
          </section>

          {/* 2. Interactive Admin & Barista POS Showcase (Real App Screens) */}
          <section
            id="system-showcase"
            className="border-t border-outline-variant/50 pt-14 flex flex-col gap-8 scroll-mt-24"
          >
            <div className="flex flex-col items-center text-center gap-2 max-w-2xl mx-auto">
              <span className="font-label-sm text-label-sm text-secondary tracking-widest uppercase">
                Barista &amp; Owner POS Workspace
              </span>
              <h2 className="font-headline-lg text-headline-lg text-primary tracking-tight">
                Inside the BrewDesk Admin Dashboard
              </h2>
              <p className="font-body-lg text-body-lg text-on-surface-variant">
                Click any tab below to explore every real screen in the coffee
                shop POS dashboard.
              </p>
            </div>

            {/* Interactive Screen Switcher Pills */}
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {DESKTOP_SCREENS.map((screen) => {
                const active = screen.id === activeDesktopTab;
                return (
                  <button
                    key={screen.id}
                    type="button"
                    onClick={() => setActiveDesktopTab(screen.id)}
                    className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-full font-label-lg text-label-lg cursor-pointer ${
                      active
                        ? "bg-primary-container text-on-primary shadow-sm"
                        : "bg-surface-container-low text-on-surface-variant hover:bg-surface-container hover:text-primary"
                    }`}
                  >
                    <MaterialIcon
                      name={screen.icon}
                      className={`text-[18px] ${
                        active ? "text-secondary-fixed" : ""
                      }`}
                    />
                    <span>{screen.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Desktop Browser Preview Frame */}
            <div className="bg-surface-container-lowest rounded-3xl p-3 sm:p-4 shadow-lg border border-outline-variant/40 flex flex-col gap-4">
              <div className="flex items-center justify-between px-2 pt-1">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-outline-variant" />
                  <span className="w-2.5 h-2.5 rounded-full bg-outline-variant" />
                  <span className="w-2.5 h-2.5 rounded-full bg-outline-variant" />
                </div>
                <span className="font-label-sm text-label-sm text-on-surface-variant bg-surface-container-low px-3 py-1 rounded-full">
                  brewdesk / barista / {activeDesktop.id}
                </span>
                <span className="w-10" />
              </div>

              <div
                key={activeDesktop.id}
                className="rounded-2xl overflow-hidden bg-surface-container-low border border-outline-variant/30 animate-fade-in"
              >
                <img
                  src={activeDesktop.image}
                  alt={activeDesktop.title}
                  className="w-full h-auto block object-cover object-top"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-2 pb-1">
                <div className="flex flex-col gap-0.5">
                  <h3 className="font-title-md text-title-md text-primary font-bold">
                    {activeDesktop.title}
                  </h3>
                  <p className="font-body-md text-body-md text-on-surface-variant">
                    {activeDesktop.caption}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* 3. Customer Mobile QR Ordering Screens (All 3 Mobile Pages) */}
          <section className="border-t border-outline-variant/50 pt-14 flex flex-col gap-10">
            <div className="flex flex-col items-center text-center gap-2 max-w-2xl mx-auto">
              <span className="font-label-sm text-label-sm text-secondary tracking-widest uppercase">
                Customer Mobile QR Experience
              </span>
              <h2 className="font-headline-lg text-headline-lg text-primary tracking-tight">
                What your customers see when they scan the QR
              </h2>
              <p className="font-body-lg text-body-lg text-on-surface-variant">
                Fast, branded mobile ordering right in the browser—from browsing
                drinks to customizing sweetness and tracking their cup live.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
              {MOBILE_SCREENS.map((screen) => (
                <div
                  key={screen.step}
                  className="bg-surface-container-lowest rounded-3xl p-5 shadow-sm border border-outline-variant/35 flex flex-col gap-4 hover:shadow-md transition-shadow"
                >
                  <div className="mx-auto w-full max-w-[260px] rounded-[28px] p-2 bg-primary-container shadow-md">
                    <div className="rounded-[22px] overflow-hidden bg-surface aspect-[9/16]">
                      <img
                        src={screen.image}
                        alt={screen.title}
                        className="w-full h-full object-cover object-top"
                      />
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5 text-center px-1">
                    <span className="font-label-sm text-label-sm text-secondary font-bold tracking-wider">
                      STEP {screen.step}
                    </span>
                    <h3 className="font-title-md text-title-md text-primary font-bold">
                      {screen.title}
                    </h3>
                    <p className="font-body-md text-body-md text-on-surface-variant leading-relaxed">
                      {screen.caption}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 4. Complete System Features Grid */}
          <section className="border-t border-outline-variant/50 pt-14 flex flex-col gap-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="flex flex-col gap-2 max-w-2xl">
                <span className="font-label-sm text-label-sm text-secondary tracking-widest uppercase">
                  Everything Included
                </span>
                <h2 className="font-headline-lg text-headline-lg text-primary tracking-tight">
                  Every tool your coffee shop needs in one POS
                </h2>
              </div>
              <Link
                to="/help"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-surface-container-low hover:bg-surface-container text-primary font-label-lg text-label-lg self-start md:self-auto"
              >
                <MaterialIcon name="menu_book" className="text-[18px]" />
                <span>Read Setup Guide</span>
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {SYSTEM_FEATURES.map((feat) => (
                <div
                  key={feat.title}
                  className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm border border-outline-variant/30 flex flex-col gap-4 hover:shadow-md hover:-translate-y-0.5 transition-all"
                >
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center ${feat.accentBg}`}
                  >
                    <MaterialIcon name={feat.icon} className="text-[22px]" />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <h3 className="font-title-md text-title-md text-primary font-bold">
                      {feat.title}
                    </h3>
                    <p className="font-body-md text-body-md text-on-surface-variant leading-relaxed">
                      {feat.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 5. Closing Call-to-Action Banner */}
          <section className="rounded-3xl bg-primary-container text-on-primary p-8 sm:p-12 shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex flex-col gap-2 max-w-xl">
              <span className="font-label-sm text-label-sm text-secondary-fixed tracking-widest uppercase">
                Ready to Brew
              </span>
              <h2 className="font-headline-md text-headline-md text-on-primary">
                Launch your coffee shop POS in under 2 minutes.
              </h2>
              <p className="font-body-md text-body-md text-on-primary/80">
                Create your café profile, upload your menu, print your Table &amp;
                Counter QRs, and start taking live orders today.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                to="/login?mode=signup"
                className="inline-flex items-center gap-2 bg-secondary-container text-on-secondary-container hover:opacity-95 px-6 py-3.5 rounded-full font-bold text-sm shadow-sm"
              >
                <span>Get Started</span>
                <MaterialIcon name="arrow_forward" className="text-[18px]" />
              </Link>
              <Link
                to="/login?mode=signin"
                className="bg-on-primary/10 hover:bg-on-primary/20 text-on-primary px-6 py-3.5 rounded-full font-semibold text-sm"
              >
                Login
              </Link>
            </div>
          </section>
        </div>
      </div>
    </AuthLayout>
  );
};
