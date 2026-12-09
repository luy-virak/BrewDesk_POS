import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { DashboardLayout } from "../components/DashboardLayout";
import { MaterialIcon } from "../components/MaterialIcon";
import { useAuth } from "../contexts/AuthContext";
import {
  api,
  connectShopWs,
  formatTableLabel,
  parseUtcDate,
  playNewOrderChime,
  resolveMediaUrl,
} from "../lib/api";
import { dashboardCache } from "../lib/dashboardCache";
import type {
  DailySalesSummary,
  MenuItem,
  Order,
  Shop,
  SugarType,
  WsEvent,
} from "../types";

function formatElapsed(createdAt: string, nowMs: number): string {
  const created = parseUtcDate(createdAt).getTime();
  const diffMin = Math.max(0, Math.floor((nowMs - created) / 60000));
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  return `${hrs}h ${diffMin % 60}m ago`;
}

function formatLocalClock(createdAt: string): string {
  return parseUtcDate(createdAt).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const BaristaOrdersPage: React.FC = () => {
  const { session, shop, setShop } = useAuth();
  const [orders, setOrders] = useState<Order[]>(
    () => dashboardCache.getOrders(shop?.id) ?? []
  );
  const [menuItems, setMenuItems] = useState<MenuItem[]>(
    () => dashboardCache.getMenu(shop?.id) ?? []
  );
  const [sales, setSales] = useState<DailySalesSummary | null>(
    () => dashboardCache.getSales(shop?.id, "day")
  );
  const [filter, setFilter] = useState<"all" | "unpaid" | "preparing">("all");
  const [wsConnected, setWsConnected] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const [loading, setLoading] = useState(
    () => dashboardCache.getOrders(shop?.id) === null
  );
  const [confirmPaidOrder, setConfirmPaidOrder] = useState<Order | null>(null);
  const [confirmingComplete, setConfirmingComplete] = useState(false);
  const [exitingOrderIds, setExitingOrderIds] = useState<
    Record<number, boolean>
  >({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(interval);
  }, []);

  const loadData = useCallback(async () => {
    if (!session) return;
    try {
      const [ordList, menuList, salesData] = await Promise.all([
        api.listMyOrders(session.token),
        api.listMyMenu(session.token),
        api.getDailySales(session.token, "day"),
      ]);
      setOrders(ordList);
      setMenuItems(menuList);
      setSales(salesData);
      dashboardCache.setOrders(shop?.id, ordList);
      dashboardCache.setMenu(shop?.id, menuList);
      dashboardCache.setSales(shop?.id, "day", salesData);

      // Warm Table QRs cache silently in background so first visit is also instant
      if (dashboardCache.getTables(shop?.id) === null) {
        void api
          .listMyTables(session.token)
          .then((list) => dashboardCache.setTables(shop?.id, list))
          .catch(() => {});
      }
    } catch (err) {
      console.warn("Could not refresh barista dashboard:", err);
    } finally {
      setLoading(false);
    }
  }, [session, shop?.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Live WebSocket subscription
  useEffect(() => {
    if (!shop?.shop_slug || !session) return;
    return connectShopWs(shop.shop_slug, {
      onOpen: () => setWsConnected(true),
      onClose: () => setWsConnected(false),
      onMessage: (event) => {
        try {
          const msg = JSON.parse(event.data) as WsEvent<unknown>;
          if (msg.type === "NEW_ORDER") {
            const newOrd = msg.payload as Order;
            setOrders((prev) => [
              newOrd,
              ...prev.filter((o) => o.id !== newOrd.id),
            ]);
            if (soundEnabledRef.current) playNewOrderChime();
            void api.getDailySales(session.token).then(setSales).catch(() => {});
          } else if (msg.type === "ORDER_UPDATED") {
            const updated = msg.payload as Order;
            setOrders((prev) =>
              prev.map((o) => (o.id === updated.id ? updated : o))
            );
            void api.getDailySales(session.token).then(setSales).catch(() => {});
          } else if (msg.type === "MENU_UPDATED") {
            const updatedItem = msg.payload as MenuItem;
            setMenuItems((prev) =>
              prev.map((m) => (m.id === updatedItem.id ? updatedItem : m))
            );
          } else if (msg.type === "SHOP_UPDATED") {
            setShop(msg.payload as Shop);
          }
        } catch {
          // ignore
        }
      },
    });
  }, [shop?.shop_slug, session, setShop]);

  const activeOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.order_status !== "COMPLETED" && o.order_status !== "CANCELLED"
      ),
    [orders]
  );

  const filteredOrders = useMemo(() => {
    if (filter === "unpaid") {
      return activeOrders.filter((o) => o.payment_status === "UNPAID");
    }
    if (filter === "preparing") {
      return activeOrders.filter((o) => o.order_status === "PREPARING");
    }
    return activeOrders;
  }, [activeOrders, filter]);

  const handleMarkPaid = async (order: Order) => {
    // Paying at the counter completes & smoothly clears the ticket in one step
    await completeOrderSmoothly(order.id);
  };

  const handleStartPrepare = async (order: Order) => {
    if (!session) return;
    try {
      const updated = await api.patchOrderStatus(session.token, order.id, {
        order_status: "PREPARING",
      });
      setOrders((prev) => prev.map((o) => (o.id === order.id ? updated : o)));
    } catch (err) {
      console.warn("Could not start preparing order:", err);
    }
  };

  const handleMarkReady = async (order: Order) => {
    if (!session) return;
    try {
      const updated = await api.patchOrderStatus(session.token, order.id, {
        order_status: "READY",
      });
      setOrders((prev) => prev.map((o) => (o.id === order.id ? updated : o)));
    } catch (err) {
      console.warn("Could not mark order ready:", err);
    }
  };

  const completeOrderSmoothly = async (orderId: number) => {
    if (!session) return;
    setExitingOrderIds((prev) => ({ ...prev, [orderId]: true }));
    await new Promise((resolve) => setTimeout(resolve, 240));
    try {
      const updated = await api.patchOrderStatus(session.token, orderId, {
        payment_status: "PAID",
        order_status: "COMPLETED",
      });
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
    } catch (err) {
      console.warn("Could not complete order:", err);
    } finally {
      setExitingOrderIds((prev) => {
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
    }
  };

  const handleCompleteClick = (order: Order) => {
    // If already paid (e.g. Mark Paid & Prepare clicked), complete immediately
    if (order.payment_status === "PAID") {
      void completeOrderSmoothly(order.id);
      return;
    }
    // Otherwise ask barista whether the customer has paid
    setConfirmPaidOrder(order);
  };

  const handleConfirmPaidAndComplete = async () => {
    if (!confirmPaidOrder) return;
    setConfirmingComplete(true);
    const targetId = confirmPaidOrder.id;
    setConfirmPaidOrder(null);
    try {
      await completeOrderSmoothly(targetId);
    } finally {
      setConfirmingComplete(false);
    }
  };

  const handleCancel = async (orderId: number) => {
    if (!session) return;
    setExitingOrderIds((prev) => ({ ...prev, [orderId]: true }));
    await new Promise((resolve) => setTimeout(resolve, 240));
    try {
      const updated = await api.patchOrderStatus(session.token, orderId, {
        payment_status: "CANCELLED",
        order_status: "CANCELLED",
      });
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
    } catch (err) {
      console.warn("Could not cancel order:", err);
    } finally {
      setExitingOrderIds((prev) => {
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
    }
  };

  const handleQuickToggleStock = async (item: MenuItem) => {
    if (!session) return;
    try {
      const updated = await api.updateMenuItem(session.token, item.id, {
        is_available: !item.is_available,
      });
      setMenuItems((prev) => prev.map((m) => (m.id === item.id ? updated : m)));
    } catch (err) {
      console.warn("Could not toggle item stock:", err);
    }
  };

  const handleQuickSugarCycle = async (item: MenuItem) => {
    if (!session) return;
    const order: SugarType[] = ["percentage", "packets", "none"];
    const next = order[(order.indexOf(item.sugar_type) + 1) % order.length];
    try {
      const updated = await api.updateMenuItem(session.token, item.id, {
        sugar_type: next,
      });
      setMenuItems((prev) => prev.map((m) => (m.id === item.id ? updated : m)));
    } catch (err) {
      console.warn("Could not update sugar type:", err);
    }
  };

  const handleQuickPriceBlur = async (item: MenuItem, rawValue: string) => {
    if (!session) return;
    const parsed = parseFloat(rawValue.replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed === item.price) return;
    try {
      const updated = await api.updateMenuItem(session.token, item.id, {
        price: parsed,
      });
      setMenuItems((prev) => prev.map((m) => (m.id === item.id ? updated : m)));
    } catch (err) {
      console.warn("Could not update item price:", err);
    }
  };

  const unpaidCount = activeOrders.filter(
    (o) => o.payment_status === "UNPAID"
  ).length;
  const totalCups = sales?.total_cups_sold ?? 0;
  const hotPct =
    totalCups > 0 ? Math.round(((sales?.hot_cups ?? 0) / totalCups) * 100) : 50;

  return (
    <DashboardLayout
      wsConnected={wsConnected}
      soundEnabled={soundEnabled}
      onToggleSound={() => setSoundEnabled((s) => !s)}
    >
      <div className="flex flex-col w-full gap-space-xl py-space-lg">
        {/* 1. Top Daily Sales Summary Strip (4 KPI Cards) */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-space-md">
          {/* Card 1: Today's Revenue */}
          <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col justify-between gap-space-sm transition-transform hover:-translate-y-0.5">
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant">
                Today's Revenue
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed font-label-sm text-label-sm">
                <MaterialIcon name="trending_up" className="text-[14px]" />
                Live
              </span>
            </div>
            <div className="flex items-end justify-between gap-space-sm">
              <span className="font-display-lg text-display-lg text-on-surface tabular-nums">
                ${(sales?.today_revenue ?? 0).toFixed(2)}
              </span>
              <svg
                aria-hidden="true"
                className="w-20 h-8 text-on-tertiary-container"
                fill="none"
                viewBox="0 0 80 32"
              >
                <path
                  d="M2 26C12 24 16 14 26 16C36 18 42 8 52 10C62 12 68 4 78 2"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2.5"
                />
              </svg>
            </div>
          </div>

          {/* Card 2: Total Cups Sold */}
          <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col justify-between gap-space-sm transition-transform hover:-translate-y-0.5">
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant">
                Total Cups Sold
              </span>
              <span className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-primary">
                <MaterialIcon name="local_cafe" className="text-[18px]" />
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-display-lg text-display-lg text-on-surface tabular-nums">
                {totalCups}
              </span>
              <span className="font-title-md text-title-md text-on-surface-variant">
                Cups
              </span>
            </div>
            <div className="w-full h-1.5 bg-surface-container rounded-full overflow-hidden">
              <div
                className="h-full bg-primary-container rounded-full transition-all"
                style={{ width: `${Math.max(12, hotPct)}%` }}
              />
            </div>
          </div>

          {/* Card 3: Top Selling Drink */}
          <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex items-center gap-space-md transition-transform hover:-translate-y-0.5">
            {sales?.top_drink?.image_url ? (
              <img
                src={resolveMediaUrl(sales.top_drink.image_url)}
                alt={sales.top_drink.name}
                className="w-16 h-16 rounded-xl object-cover shrink-0 bg-surface-container"
              />
            ) : (
              <div className="w-16 h-16 rounded-xl bg-surface-container flex items-center justify-center shrink-0 text-primary">
                <MaterialIcon name="coffee" className="text-[28px]" />
              </div>
            )}
            <div className="flex flex-col min-w-0">
              <span className="font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant">
                Top Selling Drink
              </span>
              <span className="font-title-md text-title-md text-on-surface truncate mt-0.5">
                {sales?.top_drink?.name || "No drinks sold yet"}
              </span>
              <span className="font-body-md text-body-md text-secondary font-semibold mt-0.5 tabular-nums">
                {sales?.top_drink
                  ? `${sales.top_drink.cups_sold} cups sold`
                  : "Waiting for first ticket"}
              </span>
            </div>
          </div>

          {/* Card 4: Unpaid Counter Orders */}
          <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col justify-between gap-space-sm transition-transform hover:-translate-y-0.5">
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant">
                Unpaid Counter Orders
              </span>
              <span className="w-2.5 h-2.5 rounded-full bg-secondary-container animate-pulse" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-display-lg text-display-lg text-secondary tabular-nums">
                {unpaidCount}
              </span>
              <span className="font-title-md text-title-md text-secondary">
                Pending
              </span>
            </div>
            <span className="font-label-sm text-label-sm text-on-surface-variant">
              Requires counter payment
            </span>
          </div>
        </section>

        {/* 2. Live Order Queue (3-Column Ticket Grid) */}
        <section className="flex flex-col gap-space-md">
          <div className="flex flex-wrap items-center justify-between gap-space-md">
            <div className="flex items-center gap-space-sm">
              <span className="w-3 h-3 rounded-full bg-on-tertiary-container animate-pulse" />
              <h2 className="font-headline-md text-headline-md text-on-surface font-bold tracking-tight">
                Live Order Queue
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-surface-container-highest text-on-surface-variant font-label-sm text-label-sm font-semibold tabular-nums">
                {activeOrders.length} Active
              </span>
            </div>

            {/* Smooth Sliding 3-Tab Filter Control */}
            <div className="relative grid grid-cols-3 p-1 rounded-full bg-surface-container min-w-[310px] sm:min-w-[350px] shadow-inner">
              <div
                aria-hidden="true"
                className="absolute top-1 bottom-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-full bg-primary shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none"
                style={{
                  transform: `translateX(${
                    filter === "all"
                      ? "0%"
                      : filter === "unpaid"
                      ? "100%"
                      : "200%"
                  })`,
                }}
              />
              {(
                [
                  {
                    id: "all",
                    label: "All Active",
                    count: activeOrders.length,
                  },
                  {
                    id: "unpaid",
                    label: "Unpaid",
                    count: activeOrders.filter(
                      (o) => o.payment_status === "UNPAID"
                    ).length,
                  },
                  {
                    id: "preparing",
                    label: "Preparing",
                    count: activeOrders.filter(
                      (o) => o.order_status === "PREPARING"
                    ).length,
                  },
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`relative z-10 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full font-label-sm text-label-sm sm:font-label-lg sm:text-label-lg font-semibold transition-colors duration-300 cursor-pointer whitespace-nowrap ${
                      active
                        ? "text-on-primary"
                        : "text-on-surface-variant hover:text-primary"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`text-[11px] px-1.5 py-0.2 rounded-full tabular-nums transition-colors duration-300 ${
                        active
                          ? "bg-on-primary/20 text-on-primary"
                          : "bg-surface-container-highest text-on-surface-variant"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {loading ? (
            <div className="min-h-[340px] flex items-center justify-center text-on-surface-variant font-body-md text-body-md">
              Loading live order queue...
            </div>
          ) : filteredOrders.length === 0 ? (
            <div
              key={`empty-${filter}`}
              className="min-h-[340px] flex items-center justify-center animate-fade-in"
            >
              <p className="font-title-md text-title-md text-on-surface-variant/60">
                No orders yet
              </p>
            </div>
          ) : (
            <div
              key={`grid-${filter}`}
              className="min-h-[340px] grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-space-md items-start animate-fade-in"
            >
              {filteredOrders.map((order) => {
                const isUnpaid = order.payment_status === "UNPAID";
                const isPending = order.order_status === "PENDING";
                const isReady = order.order_status === "READY";
                const isPreparing = order.order_status === "PREPARING";

                const isExiting = Boolean(exitingOrderIds[order.id]);

                return (
                  <article
                    key={order.id}
                    className={`w-full max-w-[350px] bg-surface-container-lowest rounded-2xl shadow-sm overflow-hidden flex flex-col transition-all duration-300 ease-out animate-scale-in ${
                      isExiting
                        ? "opacity-0 scale-95 -translate-y-1 pointer-events-none"
                        : "opacity-100 scale-100 hover:-translate-y-0.5 hover:shadow-md"
                    }`}
                  >
                    {/* Top Status Accent Bar */}
                    <div
                      className={`h-1.5 w-full transition-colors duration-300 ${
                        isReady
                          ? "bg-emerald-600"
                          : isPreparing
                          ? "bg-secondary-container"
                          : isUnpaid
                          ? "bg-error/75"
                          : "bg-primary-container"
                      }`}
                    />

                    {/* Clean Ticket Header */}
                    <div className="px-5 pt-4 pb-3 flex flex-col gap-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center flex-wrap gap-1.5 min-w-0">
                          <span className="font-headline-sm text-headline-sm text-primary font-bold tracking-tight tabular-nums">
                            {formatTableLabel(order.table_number).toUpperCase()}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-surface-container text-on-surface-variant text-xs font-bold tabular-nums">
                            #{order.id}
                          </span>
                          {order.customer_name && (
                            <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed/70 text-on-secondary-fixed text-xs font-semibold truncate max-w-[120px]">
                              {order.customer_name}
                            </span>
                          )}
                        </div>
                        <div
                          className="flex flex-col items-end shrink-0 tabular-nums"
                          title={formatLocalClock(order.created_at)}
                        >
                          <span className="font-label-sm text-xs font-semibold text-on-surface-variant flex items-center gap-1">
                            <MaterialIcon
                              name="schedule"
                              className="text-[14px] text-outline"
                            />
                            {formatElapsed(order.created_at, nowMs)}
                          </span>
                          <span className="text-[11px] text-outline">
                            {formatLocalClock(order.created_at)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wide transition-colors duration-300 ${
                            isUnpaid
                              ? "bg-error-container/80 text-on-error-container"
                              : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                          }`}
                        >
                          <MaterialIcon
                            name={isUnpaid ? "payments" : "check_circle"}
                            className="text-[13px]"
                          />
                          {isUnpaid ? "UNPAID" : "PAID"}
                        </span>

                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wide transition-colors duration-300 ${
                            isReady
                              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                              : isPreparing
                              ? "bg-secondary-fixed/80 text-on-secondary-fixed"
                              : "bg-surface-container text-on-surface-variant"
                          }`}
                        >
                          <MaterialIcon
                            name={
                              isReady
                                ? "notifications_active"
                                : isPreparing
                                ? "coffee_maker"
                                : "receipt_long"
                            }
                            className="text-[13px]"
                          />
                          {isReady
                            ? "READY"
                            : isPreparing
                            ? "PREPARING"
                            : "NEW ORDER"}
                        </span>
                      </div>
                    </div>

                    {/* Ticket Line Items */}
                    <div className="px-5 py-2 flex flex-col gap-2 flex-1">
                      {order.items.map((line) => {
                        const isPackets = line.sugar_selection
                          .toLowerCase()
                          .includes("packet");
                        return (
                          <div
                            key={line.id}
                            className="flex flex-col gap-1.5 px-3.5 py-2.5 rounded-xl bg-surface-container-low/80"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="px-1.5 py-0.5 rounded-md bg-primary-container/10 text-primary text-xs font-extrabold tabular-nums shrink-0">
                                  {line.quantity}×
                                </span>
                                <span className="font-title-md text-sm text-on-surface font-bold truncate">
                                  {line.item_name}
                                </span>
                              </div>
                              <span className="font-title-md text-sm text-primary font-bold tabular-nums shrink-0">
                                ${(line.unit_price * line.quantity).toFixed(2)}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1.5 pl-7">
                              {line.sugar_selection !== "None" && (
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                    isPackets
                                      ? "bg-primary-fixed text-on-primary-fixed"
                                      : "bg-secondary-fixed/70 text-on-secondary-fixed"
                                  }`}
                                >
                                  {isPackets
                                    ? line.sugar_selection
                                    : `${line.sugar_selection} Sugar`}
                                </span>
                              )}
                              {line.ice_level &&
                                line.ice_level !== "Normal" && (
                                  <span className="px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant text-[11px] font-medium">
                                    {line.ice_level}
                                  </span>
                                )}
                              {line.special_note && (
                                <span className="px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant text-[11px] font-medium">
                                  {line.special_note}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Practical Footer & Action Bar */}
                    <div className="px-5 pt-3 pb-4 mt-2 border-t border-surface-container flex flex-col gap-3">
                      <div className="flex items-baseline justify-between">
                        <span className="font-label-sm text-[11px] uppercase tracking-wider text-on-surface-variant font-semibold">
                          {isUnpaid ? "Total Due" : "Total Paid"}
                        </span>
                        <span className="font-headline-sm text-headline-sm text-primary font-bold tabular-nums">
                          ${order.total_amount.toFixed(2)}
                        </span>
                      </div>

                      {/* Primary Barista Actions (Pay / Prepare / Mark Ready) */}
                      {(isUnpaid || isPending || isPreparing) && (
                        <div className="grid grid-cols-2 gap-2">
                          {isUnpaid && (
                            <button
                              type="button"
                              onClick={() => void handleMarkPaid(order)}
                              className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-label-lg text-sm font-semibold shadow-sm active:scale-[0.98] transition-all duration-200 ${
                                !isPending && !isPreparing ? "col-span-2" : ""
                              }`}
                            >
                              <MaterialIcon
                                name="payments"
                                className="text-[17px]"
                              />
                              <span>Pay</span>
                            </button>
                          )}
                          {isPending && (
                            <button
                              type="button"
                              onClick={() => void handleStartPrepare(order)}
                              className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-primary-container hover:bg-primary text-on-primary font-label-lg text-sm font-semibold shadow-sm active:scale-[0.98] transition-all duration-200 ${
                                !isUnpaid ? "col-span-2" : ""
                              }`}
                            >
                              <MaterialIcon
                                name="coffee_maker"
                                className="text-[17px]"
                              />
                              <span>Prepare</span>
                            </button>
                          )}
                          {isPreparing && (
                            <button
                              type="button"
                              onClick={() => void handleMarkReady(order)}
                              className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-secondary-container hover:opacity-95 text-on-secondary-container font-label-lg text-sm font-bold shadow-sm active:scale-[0.98] transition-all duration-200 ${
                                !isUnpaid ? "col-span-2" : ""
                              }`}
                            >
                              <MaterialIcon
                                name="notifications_active"
                                className="text-[17px]"
                              />
                              <span>Mark Ready</span>
                            </button>
                          )}
                        </div>
                      )}

                      {/* Secondary Complete & Cancel Row */}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCompleteClick(order)}
                          className="flex-1 py-2 px-3 rounded-xl font-label-lg text-sm font-semibold bg-surface-container-low hover:bg-surface-container text-primary transition-all duration-200 active:scale-[0.98]"
                        >
                          Complete
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCancel(order.id)}
                          className="py-2 px-3.5 rounded-xl text-error hover:bg-error-container/60 font-label-lg text-sm font-semibold transition-all duration-200 active:scale-[0.98]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* 3. Quick Menu & Stock Customization Strip */}
        <section className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col gap-space-md">
          <div className="flex flex-wrap items-center justify-between gap-space-md">
            <div className="flex flex-col">
              <span className="font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant">
                Quick Menu Control
              </span>
              <h2 className="font-headline-sm text-headline-sm text-on-surface">
                Menu &amp; Stock Customization
              </h2>
            </div>
            <Link
              to="/barista/menu"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-primary-container text-on-primary font-label-lg text-label-lg transition-transform active:scale-95"
            >
              <MaterialIcon name="restaurant_menu" className="text-[18px]" />
              <span>Open Full Menu Manager</span>
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
            {menuItems.slice(0, 6).map((item) => (
              <div
                key={item.id}
                className="bg-surface-container-low rounded-xl p-space-md flex items-center justify-between gap-space-md"
              >
                <div className="flex items-center gap-space-md min-w-0">
                  <img
                    src={resolveMediaUrl(item.image_url)}
                    alt={item.name}
                    className="w-14 h-14 rounded-lg object-cover shrink-0 bg-surface-container"
                  />
                  <div className="flex flex-col min-w-0 gap-1">
                    <div className="flex items-center gap-2">
                      <span className="font-title-md text-title-md text-on-surface truncate">
                        {item.name}
                      </span>
                      <input
                        type="text"
                        defaultValue={`$${item.price.toFixed(2)}`}
                        onBlur={(e) =>
                          handleQuickPriceBlur(item, e.target.value)
                        }
                        aria-label={`${item.name} price`}
                        className="w-16 px-2 py-0.5 rounded-lg bg-surface-container-lowest text-on-surface font-label-lg text-label-lg focus:outline-none tabular-nums"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleQuickSugarCycle(item)}
                      className={`self-start inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-label-sm text-label-sm ${
                        item.sugar_type === "packets"
                          ? "bg-primary-fixed text-on-primary-fixed"
                          : item.sugar_type === "none"
                          ? "bg-surface-container text-on-surface-variant"
                          : "bg-secondary-fixed text-on-secondary-fixed"
                      }`}
                    >
                      <span>
                        {item.sugar_type === "percentage"
                          ? "Percentage 0–125%"
                          : item.sugar_type === "packets"
                          ? "Sugar Packets"
                          : "No Sugar"}
                      </span>
                      <MaterialIcon name="expand_more" className="text-[14px]" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-space-sm shrink-0">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={item.is_available}
                      onChange={() => handleQuickToggleStock(item)}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-6 bg-surface-container-highest rounded-full peer peer-checked:bg-on-tertiary-container relative transition-colors after:content-[''] after:absolute after:top-1 after:left-1 after:bg-surface-container-lowest after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-4" />
                    <span
                      className={`font-label-sm text-label-sm ${
                        item.is_available
                          ? "text-on-surface-variant"
                          : "text-error"
                      }`}
                    >
                      {item.is_available ? "In Stock" : "Out"}
                    </span>
                  </label>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Confirm Payment Before Completing Unpaid Order Modal */}
      {confirmPaidOrder && (
        <div
          className="fixed inset-0 z-[60] bg-primary/45 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => {
            if (!confirmingComplete) setConfirmPaidOrder(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="bg-surface-container-lowest rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-outline-variant/30 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center text-center">
              <div className="w-12 h-12 rounded-full bg-secondary-fixed text-on-secondary-fixed flex items-center justify-center mb-3 shadow-sm">
                <MaterialIcon name="payments" className="text-[22px]" />
              </div>
              <h3 className="font-headline-sm text-headline-sm text-primary">
                Is this order paid?
              </h3>
              <p className="font-body-md text-body-md text-on-surface-variant mt-1.5">
                Order #{confirmPaidOrder.id} (
                {formatTableLabel(confirmPaidOrder.table_number)} •{" "}
                <span className="font-semibold text-primary tabular-nums">
                  ${confirmPaidOrder.total_amount.toFixed(2)}
                </span>
                ) is currently marked unpaid.
              </p>
            </div>
            <div className="mt-6 flex items-center gap-2.5">
              <button
                type="button"
                disabled={confirmingComplete}
                onClick={() => setConfirmPaidOrder(null)}
                className="flex-1 py-2.5 px-4 rounded-full bg-surface-container-low hover:bg-surface-container text-primary font-label-lg text-label-lg font-semibold transition-all active:scale-[0.98]"
              >
                No
              </button>
              <button
                type="button"
                disabled={confirmingComplete}
                onClick={() => void handleConfirmPaidAndComplete()}
                className="flex-1 py-2.5 px-4 rounded-full bg-primary-container hover:bg-primary text-on-primary font-label-lg text-label-lg font-semibold shadow-sm transition-all active:scale-[0.98] disabled:opacity-60"
              >
                {confirmingComplete ? "Completing..." : "Yes, Paid"}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
};
