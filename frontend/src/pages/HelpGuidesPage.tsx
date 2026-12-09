import React, { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { MaterialIcon } from "../components/MaterialIcon";
import { useAuth } from "../contexts/AuthContext";

const HELP_HERO_IMG =
  "https://lh3.googleusercontent.com/aida-public/AB6AXuBdOLWC_-t_i3en3BuHySptZPj-fGm8WiBXsKtS2xPkcpHN0uERWRepb8D77kiitboCmAiy1VKaXzIXYGuUrlLYDobTbILCor_StU6hJJ9ZTdcyxdmvIMVLJznM6nuo8mRxnMCmQrjGHXtg3XlLxDq31tGZLL_EvqDKYfR66uUBJK--m6x7O80UPcRmzX3-VHVgR1XoZY1XHYusjNaYn_LyJJWLjEcqZb3GTxuLC_Y";

interface GuideSectionMeta {
  id: string;
  number: string;
  tocLabel: string;
  keywords: string;
}

const GUIDE_SECTIONS: GuideSectionMeta[] = [
  {
    id: "section-01",
    number: "01",
    tocLabel: "01 Navigating BrewDesk",
    keywords:
      "navigating brewdesk workspace sidebar barista admin pos live orders menu manager table qrs daily sales top bar profile",
  },
  {
    id: "section-02",
    number: "02",
    tocLabel: "02 Setting Up Your POS",
    keywords:
      "setting up pos system onboarding cafe profile drinks categories modifiers sugar ice menu manager printable table qr codes counter qr geofence gps",
  },
  {
    id: "section-03",
    number: "03",
    tocLabel: "03 Managing Live Orders",
    keywords:
      "managing live orders service flow table-side qr counter pickup live order queue pay prepare mark ready complete cancel barista stations synced websocket",
  },
  {
    id: "section-04",
    number: "04",
    tocLabel: "04 Daily Sales & Analytics",
    keywords:
      "daily sales reports analytics insights revenue order volume top-selling drinks hourly traffic rush hour 1 day 1 week 1 month 1 year csv export receipts",
  },
];

export const HelpGuidesPage: React.FC = () => {
  const { session, shop } = useAuth();
  const isOwnerReady = Boolean(session && shop);

  const [searchQuery, setSearchQuery] = useState("");
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const visibleIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return new Set(GUIDE_SECTIONS.map((s) => s.id));
    return new Set(
      GUIDE_SECTIONS.filter(
        (s) =>
          s.tocLabel.toLowerCase().includes(q) ||
          s.keywords.toLowerCase().includes(q)
      ).map((s) => s.id)
    );
  }, [searchQuery]);

  const handleTocClick = (id: string) => {
    if (searchQuery.trim()) {
      setSearchQuery("");
    }
    window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 30);
  };

  return (
    <AuthLayout>
      <div className="flex flex-col w-full">
        {/* Hero Header + Live Search */}
        <section className="w-full max-w-6xl mx-auto pt-2 pb-10 animate-fade-in">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-7 flex flex-col gap-3">
              <span className="font-label-sm text-label-sm uppercase tracking-widest text-secondary">
                Knowledge Base &amp; Tutorials
              </span>
              <h1 className="font-display-lg text-display-lg text-primary">
                Help &amp; Guides
              </h1>
              <p className="font-body-lg text-body-lg text-on-surface-variant max-w-xl">
                Everything you need to set up your café, run calm morning
                rushes, and understand your daily numbers.
              </p>
            </div>

            <div className="lg:col-span-5 w-full">
              <div className="relative flex items-center bg-surface-container-lowest rounded-full shadow-md px-5 py-3.5 transition-shadow focus-within:shadow-xl">
                <MaterialIcon
                  name="search"
                  className="text-on-surface-variant text-[20px] mr-3"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search guides, POS setup, or order workflows..."
                  className="w-full bg-transparent font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearchQuery("");
                      searchInputRef.current?.focus();
                    }}
                    className="text-on-surface-variant hover:text-primary transition-colors ml-2 flex items-center"
                  >
                    <MaterialIcon name="close" className="text-[18px]" />
                  </button>
                )}
              </div>

              {searchQuery.trim() && (
                <div className="mt-2 px-4 font-label-sm text-label-sm text-secondary animate-fade-in">
                  {visibleIds.size === 0
                    ? `No guides matched "${searchQuery.trim()}". Try "POS", "QR", "Orders", or "Sales".`
                    : `Showing ${visibleIds.size} of ${GUIDE_SECTIONS.length} guides`}
                </div>
              )}
            </div>
          </div>

          {/* Editorial Manual Banner */}
          <div className="mt-10 relative rounded-xl overflow-hidden shadow-xl bg-surface-container-low">
            <img
              src={HELP_HERO_IMG}
              alt="BrewDesk Artisan Café POS Counter"
              className="w-full h-72 sm:h-96 lg:h-[420px] object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-primary/65 via-transparent to-transparent pointer-events-none" />
            <div className="absolute bottom-6 left-6 right-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-on-primary">
              <div className="flex items-center gap-3">
                <span className="px-3 py-1 rounded-full bg-surface/90 text-primary font-label-sm text-label-sm shadow-sm">
                  Edition 2026
                </span>
                <span className="font-body-md text-body-md text-on-primary/90">
                  Barista &amp; Owner Operations Manual
                </span>
              </div>
              <span className="font-label-sm text-label-sm text-on-primary/80">
                4 Core Workflows • 8 Min Read
              </span>
            </div>
          </div>
        </section>

        {/* Table of Contents Pills */}
        <section className="w-full max-w-6xl mx-auto py-4">
          <div className="flex flex-wrap items-center gap-3">
            {GUIDE_SECTIONS.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => handleTocClick(sec.id)}
                className="px-5 py-2.5 rounded-full bg-surface-container-lowest text-primary font-label-lg text-label-lg shadow-sm hover:bg-primary-container hover:text-on-primary transition-all active:scale-[0.98] cursor-pointer"
              >
                {sec.tocLabel}
              </button>
            ))}
          </div>
        </section>

        {/* Guide Sections */}
        <div className="w-full max-w-6xl mx-auto flex flex-col gap-20 py-10">
          {visibleIds.size === 0 && (
            <div className="py-16 text-center space-y-3 animate-fade-in">
              <MaterialIcon
                name="search_off"
                className="text-[40px] text-outline"
              />
              <p className="font-title-md text-title-md text-primary">
                No matching guides found
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="px-5 py-2 rounded-full bg-primary-container text-on-primary font-label-lg text-sm"
              >
                Show All Guides
              </button>
            </div>
          )}

          {/* 01 Navigating BrewDesk */}
          {visibleIds.has("section-01") && (
            <section
              id="section-01"
              className="scroll-mt-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start animate-fade-in"
            >
              <div className="lg:col-span-4 flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <span className="font-headline-lg text-headline-lg text-secondary-container">
                    01
                  </span>
                  <span className="font-label-sm text-label-sm uppercase tracking-widest text-on-surface-variant">
                    Workspace
                  </span>
                </div>
                <h2 className="font-headline-lg text-headline-lg text-primary">
                  Navigating BrewDesk
                </h2>
                <p className="font-body-md text-body-md text-on-surface-variant">
                  Designed for high-speed morning rushes, every tool sits one
                  tap away without cluttering your counter display.
                </p>
              </div>

              <div className="lg:col-span-8 flex flex-col gap-6">
                <div className="bg-surface-container-lowest rounded-xl p-8 shadow-sm flex flex-col gap-6">
                  <p className="font-body-lg text-body-lg text-on-surface">
                    Your fixed left-hand sidebar anchors the four pillars of
                    daily café operations:{" "}
                    <strong className="font-title-md text-primary">
                      Live Orders
                    </strong>{" "}
                    for incoming table and counter tickets,{" "}
                    <strong className="font-title-md text-primary">
                      Menu Manager
                    </strong>{" "}
                    for custom categories and instant stock toggles,{" "}
                    <strong className="font-title-md text-primary">
                      Table QRs
                    </strong>{" "}
                    for table &amp; walk-in counter codes, and{" "}
                    <strong className="font-title-md text-primary">
                      Daily Sales
                    </strong>{" "}
                    for end-of-shift reconciliation.
                  </p>
                  <p className="font-body-lg text-body-lg text-on-surface-variant">
                    Across the top bar, your live sync status, notification
                    chime toggle, and account profile menu stay pinned so
                    baristas never lose context when switching between espresso
                    prep and register duties.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                    {[
                      {
                        to: "/barista/orders",
                        icon: "point_of_sale",
                        iconBg: "bg-primary-container text-on-primary",
                        title: "Live Orders POS",
                        desc: "Real-time barista ticket queue & counter pay.",
                      },
                      {
                        to: "/barista/menu",
                        icon: "restaurant_menu",
                        iconBg: "bg-secondary-fixed text-on-secondary-fixed",
                        title: "Menu Manager",
                        desc: "Drinks, custom categories, sugar modes & stock.",
                      },
                      {
                        to: "/barista/tables",
                        icon: "qr_code_2",
                        iconBg: "bg-secondary-fixed text-on-secondary-fixed",
                        title: "Table & Counter QRs",
                        desc: "Printable QR codes & geofence settings.",
                      },
                      {
                        to: "/barista/sales",
                        icon: "analytics",
                        iconBg: "bg-primary-container text-on-primary",
                        title: "Daily Sales",
                        desc: "Revenue, rush-hour traffic & CSV exports.",
                      },
                    ].map((card) =>
                      isOwnerReady ? (
                        <Link
                          key={card.title}
                          to={card.to}
                          className="bg-surface-container-low hover:bg-surface-container rounded-xl p-5 flex items-start gap-4 transition-colors"
                        >
                          <div
                            className={`w-10 h-10 rounded-lg ${card.iconBg} flex items-center justify-center shrink-0`}
                          >
                            <MaterialIcon
                              name={card.icon}
                              className="text-[20px]"
                            />
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-title-md text-title-md text-primary">
                              {card.title}
                            </h3>
                            <p className="font-body-md text-body-md text-on-surface-variant mt-1">
                              {card.desc}
                            </p>
                          </div>
                        </Link>
                      ) : (
                        <div
                          key={card.title}
                          className="bg-surface-container-low rounded-xl p-5 flex items-start gap-4"
                        >
                          <div
                            className={`w-10 h-10 rounded-lg ${card.iconBg} flex items-center justify-center shrink-0`}
                          >
                            <MaterialIcon
                              name={card.icon}
                              className="text-[20px]"
                            />
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-title-md text-title-md text-primary">
                              {card.title}
                            </h3>
                            <p className="font-body-md text-body-md text-on-surface-variant mt-1">
                              {card.desc}
                            </p>
                          </div>
                        </div>
                      )
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* 02 Setting Up Your POS */}
          {visibleIds.has("section-02") && (
            <section
              id="section-02"
              className="scroll-mt-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start animate-fade-in"
            >
              <div className="lg:col-span-4 flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <span className="font-headline-lg text-headline-lg text-secondary-container">
                    02
                  </span>
                  <span className="font-label-sm text-label-sm uppercase tracking-widest text-on-surface-variant">
                    Onboarding
                  </span>
                </div>
                <h2 className="font-headline-lg text-headline-lg text-primary">
                  Setting Up Your POS System
                </h2>
                <p className="font-body-md text-body-md text-on-surface-variant">
                  Go from signing in to accepting your first pour-over order in
                  under five minutes.
                </p>
              </div>

              <div className="lg:col-span-8 flex flex-col gap-6">
                <div className="bg-surface-container-lowest rounded-xl p-8 shadow-sm flex flex-col gap-6">
                  <p className="font-body-lg text-body-lg text-on-surface">
                    Sign in with{" "}
                    <strong className="font-title-md text-primary">
                      Gmail or Email &amp; Password
                    </strong>
                    , then create your Café Profile with your shop name, logo,
                    and optional GPS geofence perimeter. Next, open{" "}
                    <strong className="font-title-md text-primary">
                      Menu Manager
                    </strong>{" "}
                    to add drinks, create custom categories, and choose sugar
                    customization modes (Percentage, Sugar Packets, or None).
                  </p>
                  <p className="font-body-lg text-body-lg text-on-surface-variant">
                    Once your menu is live, head to{" "}
                    <strong className="font-title-md text-primary">
                      Table QRs
                    </strong>{" "}
                    to add numbered tables or a{" "}
                    <strong className="font-title-md text-primary">
                      Counter Pickup QR
                    </strong>{" "}
                    for walk-in and mobile coffee carts—and adjust your geofence
                    radius anytime by clicking the Code Security card.
                  </p>

                  <div className="bg-surface-container-low rounded-xl p-6 flex flex-col gap-4">
                    <span className="font-label-sm text-label-sm uppercase tracking-wider text-secondary">
                      Quick Setup Checklist
                    </span>
                    <div className="flex items-start gap-4">
                      <span className="w-7 h-7 rounded-full bg-primary-container text-on-primary font-label-sm text-label-sm flex items-center justify-center shrink-0">
                        1
                      </span>
                      <p className="font-body-md text-body-md text-on-surface pt-0.5">
                        Create your café profile with shop name, logo, and GPS
                        geofence during{" "}
                        <span className="font-label-lg text-label-lg text-primary">
                          Onboarding
                        </span>
                        .
                      </p>
                    </div>
                    <div className="flex items-start gap-4">
                      <span className="w-7 h-7 rounded-full bg-primary-container text-on-primary font-label-sm text-label-sm flex items-center justify-center shrink-0">
                        2
                      </span>
                      <p className="font-body-md text-body-md text-on-surface pt-0.5">
                        Add signature drinks, custom categories, and sugar modes
                        in{" "}
                        <span className="font-label-lg text-label-lg text-primary">
                          Menu Manager
                        </span>
                        .
                      </p>
                    </div>
                    <div className="flex items-start gap-4">
                      <span className="w-7 h-7 rounded-full bg-primary-container text-on-primary font-label-sm text-label-sm flex items-center justify-center shrink-0">
                        3
                      </span>
                      <p className="font-body-md text-body-md text-on-surface pt-0.5">
                        Generate &amp; print{" "}
                        <span className="font-label-lg text-label-lg text-primary">
                          Table QRs &amp; Counter QR
                        </span>{" "}
                        for instant smartphone ordering.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* 03 Managing Live Orders */}
          {visibleIds.has("section-03") && (
            <section
              id="section-03"
              className="scroll-mt-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start animate-fade-in"
            >
              <div className="lg:col-span-4 flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <span className="font-headline-lg text-headline-lg text-secondary-container">
                    03
                  </span>
                  <span className="font-label-sm text-label-sm uppercase tracking-widest text-on-surface-variant">
                    Service Flow
                  </span>
                </div>
                <h2 className="font-headline-lg text-headline-lg text-primary">
                  Managing Live Orders
                </h2>
                <p className="font-body-md text-body-md text-on-surface-variant">
                  Keep espresso bar, pour-over station, and counter tickets
                  synchronized in real time.
                </p>
              </div>

              <div className="lg:col-span-8 flex flex-col gap-6">
                <div className="bg-surface-container-lowest rounded-xl p-8 shadow-sm flex flex-col gap-6">
                  <p className="font-body-lg text-body-lg text-on-surface">
                    Both table-side QR orders and walk-in counter tickets flow
                    directly into the{" "}
                    <strong className="font-title-md text-primary">
                      Live Order Queue
                    </strong>{" "}
                    with a bell chime. Each ticket shows the table or counter
                    pickup name, live local elapsed time, and every drink's
                    sugar, ice, and special notes.
                  </p>
                  <p className="font-body-lg text-body-lg text-on-surface-variant">
                    Tap{" "}
                    <strong className="font-title-md text-primary">
                      Prepare
                    </strong>{" "}
                    when you start brewing and{" "}
                    <strong className="font-title-md text-primary">
                      Mark Ready
                    </strong>{" "}
                    when it's on the pass—the customer's phone animates live
                    through all 3 steps. Tap{" "}
                    <strong className="font-title-md text-primary">Pay</strong>{" "}
                    to settle and complete the order in one tap, or{" "}
                    <strong className="font-title-md text-primary">
                      Cancel
                    </strong>{" "}
                    to void a ticket.
                  </p>

                  <div className="bg-surface-container-low rounded-xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="flex flex-col gap-1">
                      <span className="font-label-sm text-label-sm text-on-surface-variant">
                        TICKET LIFECYCLE
                      </span>
                      <span className="font-title-md text-title-md text-primary">
                        Real-Time Station Sync
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-3.5 py-1.5 rounded-full bg-surface-container-highest text-on-surface font-label-sm text-label-sm">
                        New Order
                      </span>
                      <MaterialIcon
                        name="arrow_forward"
                        className="text-outline text-[16px]"
                      />
                      <span className="px-3.5 py-1.5 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-sm text-label-sm">
                        Preparing
                      </span>
                      <MaterialIcon
                        name="arrow_forward"
                        className="text-outline text-[16px]"
                      />
                      <span className="px-3.5 py-1.5 rounded-full bg-secondary-container text-on-secondary-container font-label-sm text-label-sm">
                        Ready
                      </span>
                      <MaterialIcon
                        name="arrow_forward"
                        className="text-outline text-[16px]"
                      />
                      <span className="px-3.5 py-1.5 rounded-full bg-emerald-100 text-emerald-900 font-label-sm text-label-sm">
                        Paid &amp; Done
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* 04 Daily Sales & Analytics */}
          {visibleIds.has("section-04") && (
            <section
              id="section-04"
              className="scroll-mt-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start animate-fade-in"
            >
              <div className="lg:col-span-4 flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <span className="font-headline-lg text-headline-lg text-secondary-container">
                    04
                  </span>
                  <span className="font-label-sm text-label-sm uppercase tracking-widest text-on-surface-variant">
                    Insights
                  </span>
                </div>
                <h2 className="font-headline-lg text-headline-lg text-primary">
                  Daily Sales Reports &amp; Analytics
                </h2>
                <p className="font-body-md text-body-md text-on-surface-variant">
                  Turn every shift into clear, actionable numbers for smarter
                  roasting and staffing.
                </p>
              </div>

              <div className="lg:col-span-8 flex flex-col gap-6">
                <div className="bg-surface-container-lowest rounded-xl p-8 shadow-sm flex flex-col gap-6">
                  <p className="font-body-lg text-body-lg text-on-surface">
                    Open{" "}
                    <strong className="font-title-md text-primary">
                      Daily Sales
                    </strong>{" "}
                    at close—or mid-morning—to review paid revenue, estimated
                    net profit, hot vs. cold cup breakdown, and average ticket
                    size. Switch between{" "}
                    <strong className="font-title-md text-primary">
                      1 Day, 1 Week, 1 Month, and 1 Year
                    </strong>{" "}
                    to track rush hours from 5:00 AM to 12:00 AM in your local
                    timezone.
                  </p>
                  <p className="font-body-lg text-body-lg text-on-surface-variant">
                    Review recent transactions, print customer receipts, or
                    click{" "}
                    <strong className="font-title-md text-primary">
                      Export CSV
                    </strong>{" "}
                    to download your shift report for accounting.
                  </p>

                  <div className="bg-surface-container-low rounded-xl p-6 flex flex-col sm:flex-row items-center justify-between gap-6">
                    <div className="flex flex-col gap-1">
                      <span className="font-label-sm text-label-sm uppercase tracking-wider text-secondary">
                        Sample Shift Snapshot
                      </span>
                      <div className="flex items-baseline gap-3 mt-1 tabular-nums">
                        <span className="font-headline-lg text-headline-lg text-primary">
                          $1,842.50
                        </span>
                        <span className="font-label-sm text-label-sm text-on-tertiary-container">
                          +12% vs last Tue
                        </span>
                      </div>
                      <span className="font-body-md text-body-md text-on-surface-variant">
                        214 orders • Top: Oat Flat White (68)
                      </span>
                    </div>
                    <svg
                      aria-hidden="true"
                      className="w-44 h-14 text-secondary-container shrink-0"
                      viewBox="0 0 180 56"
                    >
                      <rect fill="currentColor" height="22" opacity="0.35" rx="4" width="16" x="4" y="34" />
                      <rect fill="currentColor" height="34" opacity="0.55" rx="4" width="16" x="28" y="22" />
                      <rect fill="currentColor" height="48" rx="4" width="16" x="52" y="8" />
                      <rect fill="currentColor" height="42" opacity="0.85" rx="4" width="16" x="76" y="14" />
                      <rect fill="currentColor" height="30" opacity="0.5" rx="4" width="16" x="100" y="26" />
                      <rect fill="currentColor" height="26" opacity="0.4" rx="4" width="16" x="124" y="30" />
                      <rect fill="currentColor" height="18" opacity="0.25" rx="4" width="16" x="148" y="38" />
                    </svg>
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Closing Support CTA */}
        <section className="w-full max-w-6xl mx-auto pt-4 pb-8">
          <div className="bg-surface-container-low rounded-xl p-8 sm:p-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 shadow-sm">
            <div className="flex flex-col gap-2 max-w-lg">
              <h3 className="font-headline-md text-headline-md text-primary">
                Still need a hand?
              </h3>
              <p className="font-body-md text-body-md text-on-surface-variant">
                Our café specialists are available Monday through Saturday to
                help with hardware pairing, menu imports, or custom QR stands.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSupportModalOpen(true)}
              className="px-7 py-3.5 rounded-full bg-primary-container text-on-primary font-label-lg text-label-lg shadow-sm hover:bg-primary active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
            >
              Contact Support
            </button>
          </div>
        </section>
      </div>

      {/* Contact Support Modal */}
      {supportModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-primary/45 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setSupportModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="bg-surface-container-lowest rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-outline-variant/30 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-secondary-fixed text-on-secondary-fixed flex items-center justify-center">
                  <MaterialIcon name="support_agent" className="text-[20px]" />
                </div>
                <h3 className="font-headline-sm text-headline-sm text-primary">
                  BrewDesk Support
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSupportModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center text-on-surface-variant"
              >
                <MaterialIcon name="close" />
              </button>
            </div>

            <div className="space-y-3 text-sm text-on-surface-variant">
              <p>
                Need help setting up your tables, menu, or counter display?
                Reach our team directly:
              </p>
              <div className="p-3.5 rounded-xl bg-surface-container-low space-y-2">
                <div className="flex items-center gap-2.5 text-primary font-semibold">
                  <MaterialIcon
                    name="mail"
                    className="text-[18px] text-secondary"
                  />
                  <span>support@brewdesk.app</span>
                </div>
                <div className="flex items-center gap-2.5 text-on-surface-variant text-xs">
                  <MaterialIcon
                    name="schedule"
                    className="text-[16px] text-outline"
                  />
                  <span>Mon – Sat • 7:00 AM – 8:00 PM (Local)</span>
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setSupportModalOpen(false)}
                className="px-5 py-2 rounded-full bg-primary-container hover:bg-primary text-on-primary font-label-lg text-sm font-semibold transition-all"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </AuthLayout>
  );
};
