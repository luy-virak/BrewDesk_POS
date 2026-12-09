import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DashboardLayout } from "../components/DashboardLayout";
import { MaterialIcon } from "../components/MaterialIcon";
import { useAuth } from "../contexts/AuthContext";
import { api, connectShopWs, formatTableLabel, parseUtcDate } from "../lib/api";
import { dashboardCache } from "../lib/dashboardCache";
import type { DailySalesSummary, Order, WsEvent } from "../types";

type SalesPeriod = "day" | "week" | "month" | "year";

const PERIOD_OPTIONS: Array<{ id: SalesPeriod; label: string; subtitle: string }> = [
  { id: "day", label: "1 Day", subtitle: "Today" },
  { id: "week", label: "1 Week", subtitle: "Last 7 Days" },
  { id: "month", label: "1 Month", subtitle: "Last 30 Days" },
  { id: "year", label: "1 Year", subtitle: "Last 12 Months" },
];

export const DailySalesPage: React.FC = () => {
  const { session, shop } = useAuth();
  const [period, setPeriod] = useState<SalesPeriod>("day");
  const [sales, setSales] = useState<DailySalesSummary | null>(
    () => dashboardCache.getSales(shop?.id, "day")
  );
  const [wsConnected, setWsConnected] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "paid" | "unpaid">(
    "all"
  );
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const chartScrollRef = useRef<HTMLDivElement | null>(null);

  const loadSales = useCallback(async () => {
    if (!session) return;
    const cached = dashboardCache.getSales(shop?.id, period);
    if (cached) {
      setSales(cached);
    }
    try {
      const data = await api.getDailySales(session.token, period);
      setSales(data);
      dashboardCache.setSales(shop?.id, period, data);
    } catch (err) {
      console.warn("Could not load sales summary:", err);
    }
  }, [session, shop?.id, period]);

  const scrollHourlyChart = (direction: "left" | "right") => {
    const el = chartScrollRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction === "left" ? -280 : 280,
      behavior: "smooth",
    });
  };

  useEffect(() => {
    void loadSales();
  }, [loadSales]);

  useEffect(() => {
    if (!shop?.shop_slug || !session) return;
    return connectShopWs(shop.shop_slug, {
      onOpen: () => setWsConnected(true),
      onClose: () => setWsConnected(false),
      onMessage: (event) => {
        try {
          const msg = JSON.parse(event.data) as WsEvent<unknown>;
          if (msg.type === "NEW_ORDER" || msg.type === "ORDER_UPDATED") {
            void loadSales();
          }
        } catch {
          // ignore
        }
      },
    });
  }, [shop?.shop_slug, session, loadSales]);

  const handleCollectUnpaid = async (order: Order) => {
    if (!session) return;
    try {
      await api.patchOrderStatus(session.token, order.id, {
        payment_status: "PAID",
        order_status:
          order.order_status === "PENDING" ? "PREPARING" : order.order_status,
      });
      await loadSales();
    } catch (err) {
      console.warn("Could not collect unpaid order:", err);
    }
  };

  const handleExportCsv = () => {
    if (!sales) return;
    const rows = [
      ["Order #", "Table", "Status", "Payment", "Total (USD)", "Created At"],
      ...sales.recent_orders.map((o) => [
        `#${o.id}`,
        formatTableLabel(o.table_number),
        o.order_status,
        o.payment_status,
        o.total_amount.toFixed(2),
        o.created_at,
      ]),
    ];
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${shop?.shop_slug || "brewdesk"}-daily-sales.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredOrders = useMemo(() => {
    const list = sales?.recent_orders || [];
    return list.filter((o) => {
      if (statusFilter === "paid" && o.payment_status !== "PAID") return false;
      if (statusFilter === "unpaid" && o.payment_status !== "UNPAID")
        return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const itemText = o.items
          .map((i) => i.item_name)
          .join(" ")
          .toLowerCase();
        const match =
          `#${o.id}`.includes(q) ||
          formatTableLabel(o.table_number).toLowerCase().includes(q) ||
          o.total_amount.toFixed(2).includes(q) ||
          itemText.includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [sales, statusFilter, searchQuery]);

  const maxBucketMetric = useMemo(() => {
    const buckets = sales?.hourly_buckets || [];
    const maxRev = Math.max(...buckets.map((b) => b.revenue), 10);
    return maxRev;
  }, [sales]);

  const totalCups = sales?.total_cups_sold ?? 0;
  const hotPct =
    totalCups > 0
      ? Math.round(((sales?.hot_cups ?? 0) / totalCups) * 100)
      : 0;
  const coldPct = totalCups > 0 ? 100 - hotPct : 0;

  return (
    <DashboardLayout wsConnected={wsConnected}>
      <div className="flex flex-col w-full pb-space-xl pt-space-lg">
        {/* Top Page Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-space-md mb-space-lg">
          <div>
            <h1 className="font-headline-lg text-headline-lg text-primary tracking-tight">
              Daily Sales &amp; Analytics
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant mt-1">
              Real-time revenue metrics, unpaid counter collection, and table QR
              order volume.
            </p>
          </div>

          <div className="flex items-center flex-wrap gap-space-sm">
            <div className="flex items-center gap-2 bg-surface-container-lowest px-4 py-2 rounded-full shadow-sm">
              <MaterialIcon
                name="calendar_today"
                className="text-secondary text-[18px]"
              />
              <span className="font-label-lg text-label-lg text-on-surface font-medium">
                {new Date().toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </span>
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              className="flex items-center gap-2 bg-surface-container-lowest hover:bg-surface-container-high text-primary px-4 py-2 rounded-full transition-all shadow-sm active:scale-95"
            >
              <MaterialIcon name="download" className="text-[18px]" />
              <span className="font-label-lg text-label-lg font-medium">
                Export CSV
              </span>
            </button>
          </div>
        </div>

        {/* KPI 4-Card Bento Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-space-md mb-space-lg">
          {/* Card 1: Total Revenue */}
          <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <div>
                <span className="font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider">
                  Total Revenue
                </span>
                <div className="font-display-lg text-display-lg text-primary tracking-tight mt-1 tabular-nums">
                  ${(sales?.today_revenue ?? 0).toFixed(2)}
                </div>
              </div>
              <div className="w-10 h-10 rounded-full bg-surface-container flex items-center justify-center text-primary-container">
                <MaterialIcon name="payments" className="text-[20px]" />
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between">
              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-container font-label-sm text-label-sm">
                <MaterialIcon name="arrow_upward" className="text-[14px]" />
                <span>Paid Settled</span>
              </div>
              <span className="font-label-sm text-label-sm text-secondary font-semibold tabular-nums">
                ${(sales?.unpaid_amount_total ?? 0).toFixed(2)} unpaid
              </span>
            </div>
          </div>

          {/* Card 2: Net Profit */}
          <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <div>
                <span className="font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider">
                  Est. Net Profit
                </span>
                <div className="font-display-lg text-display-lg text-primary tracking-tight mt-1 tabular-nums">
                  ${(sales?.estimated_net_profit ?? 0).toFixed(2)}
                </div>
              </div>
              <div className="w-10 h-10 rounded-full bg-surface-container flex items-center justify-center text-primary-container">
                <MaterialIcon
                  name="account_balance_wallet"
                  className="text-[20px]"
                />
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between">
              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-container font-label-sm text-label-sm">
                <MaterialIcon name="trending_up" className="text-[14px]" />
                <span>67.4% margin</span>
              </div>
              <span className="font-label-sm text-label-sm text-on-surface-variant tabular-nums">
                Avg ${(sales?.average_ticket_size ?? 0).toFixed(2)}
              </span>
            </div>
          </div>

          {/* Card 3: Total Cups Sold */}
          <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <div>
                <span className="font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider">
                  Total Cups Sold
                </span>
                <div className="font-display-lg text-display-lg text-primary tracking-tight mt-1 tabular-nums">
                  {totalCups}{" "}
                  <span className="font-title-md text-title-md text-on-surface-variant">
                    Cups
                  </span>
                </div>
              </div>
              <div className="w-10 h-10 rounded-full bg-surface-container flex items-center justify-center text-primary-container">
                <MaterialIcon name="coffee" className="text-[20px]" />
              </div>
            </div>
            <div className="mt-4 flex flex-col gap-1.5">
              <div className="flex justify-between font-label-sm text-label-sm text-on-surface-variant tabular-nums">
                <span>
                  Hot: {sales?.hot_cups ?? 0} ({hotPct}%)
                </span>
                <span>
                  Cold: {sales?.cold_cups ?? 0} ({coldPct}%)
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-surface-container overflow-hidden flex">
                <div
                  className="h-full bg-primary transition-all"
                  style={{ width: `${hotPct}%` }}
                />
                <div
                  className="h-full bg-secondary-container transition-all"
                  style={{ width: `${coldPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Card 4: Peak Rush Window */}
          <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <div>
                <span className="font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider">
                  Peak Rush Window
                </span>
                <div className="font-headline-md text-headline-md text-primary tracking-tight mt-1 tabular-nums">
                  {sales?.peak_rush_window || "9:00 AM – 11:00 AM"}
                </div>
              </div>
              <div className="w-10 h-10 rounded-full bg-secondary-fixed flex items-center justify-center text-on-secondary-fixed">
                <MaterialIcon
                  name="local_fire_department"
                  className="text-[20px]"
                />
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label-sm text-label-sm font-semibold tabular-nums">
                <span>{sales?.unpaid_orders_count ?? 0} Unpaid Counter</span>
              </div>
              <span className="font-label-sm text-label-sm text-secondary font-medium truncate max-w-[110px]">
                {sales?.top_drink?.name || "—"}
              </span>
            </div>
          </div>
        </div>

        {/* Hourly Sales & Order Traffic Chart (5:00 AM – 12:00 AM Carousel) */}
        <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-sm mb-space-lg overflow-hidden">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md mb-space-md bg-surface-container-low p-space-md rounded-lg">
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <MaterialIcon name="bar_chart" className="text-secondary" />
                <h2 className="font-headline-sm text-headline-sm text-primary">
                  Hourly Sales &amp; Order Traffic
                </h2>
              </div>
              <span className="font-body-md text-body-md text-on-surface-variant">
                Rush-hour revenue &amp; ticket distribution from 5:00 AM – 12:00
                AM ({PERIOD_OPTIONS.find((p) => p.id === period)?.subtitle} •
                Local Time)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
              <div className="inline-flex items-center bg-surface-container-lowest p-1 rounded-full shadow-sm">
                {PERIOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPeriod(opt.id)}
                    className={`px-3 py-1 rounded-full font-label-sm text-label-sm font-semibold transition-all cursor-pointer ${
                      period === opt.id
                        ? "bg-primary-container text-on-primary shadow-sm"
                        : "text-on-surface-variant hover:text-primary"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => scrollHourlyChart("left")}
                  aria-label="Slide earlier hours"
                  title="Earlier hours"
                  className="w-8 h-8 rounded-full bg-surface-container-lowest hover:bg-surface-container text-primary shadow-sm flex items-center justify-center transition-all active:scale-95"
                >
                  <MaterialIcon name="chevron_left" className="text-[20px]" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollHourlyChart("right")}
                  aria-label="Slide later hours"
                  title="Later hours"
                  className="w-8 h-8 rounded-full bg-surface-container-lowest hover:bg-surface-container text-primary shadow-sm flex items-center justify-center transition-all active:scale-95"
                >
                  <MaterialIcon name="chevron_right" className="text-[20px]" />
                </button>
              </div>
            </div>
          </div>

          <div
            ref={chartScrollRef}
            className="w-full overflow-x-auto scroll-smooth no-scrollbar pt-10 pb-2"
          >
            <div className="min-w-max">
              <div className="relative h-56 flex items-end gap-3 px-3 border-b border-surface-container-high">
                <div className="absolute inset-0 flex flex-col justify-between pointer-events-none opacity-40">
                  <div className="border-b border-dashed border-outline-variant w-full h-0" />
                  <div className="border-b border-dashed border-outline-variant w-full h-0" />
                  <div className="border-b border-dashed border-outline-variant w-full h-0" />
                  <div className="w-full h-0" />
                </div>

                {(sales?.hourly_buckets || []).map((b) => {
                  const pct =
                    b.revenue > 0
                      ? Math.max(12, Math.round((b.revenue / maxBucketMetric) * 84))
                      : b.order_count > 0
                      ? 12
                      : 6;
                  const isPeak =
                    b.revenue >= maxBucketMetric * 0.7 && b.revenue > 0;
                  return (
                    <div
                      key={b.hour_24}
                      className="w-[56px] sm:w-[64px] shrink-0 h-full flex items-end justify-center group relative z-10"
                    >
                      <div
                        className={`w-full max-w-[40px] rounded-t-lg transition-all relative ${
                          isPeak
                            ? "bg-primary-container hover:bg-primary"
                            : b.revenue > 0
                            ? "bg-secondary hover:bg-primary-container"
                            : "bg-surface-variant"
                        }`}
                        style={{ height: `${pct}%` }}
                      >
                        {b.revenue > 0 && (
                          <span className="block absolute -top-5 left-1/2 -translate-x-1/2 font-label-sm text-[11px] font-bold text-primary tabular-nums group-hover:opacity-0 transition-opacity pointer-events-none whitespace-nowrap">
                            ${Math.round(b.revenue)}
                          </span>
                        )}
                        <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 bg-primary text-on-primary text-[11px] font-semibold px-2 py-0.5 rounded shadow-md pointer-events-none whitespace-nowrap tabular-nums z-20">
                          ${b.revenue.toFixed(2)} • {b.order_count}{" "}
                          {b.order_count === 1 ? "order" : "orders"}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center gap-3 px-3 mt-2.5">
                {(sales?.hourly_buckets || []).map((b) => (
                  <div
                    key={b.hour_24}
                    className="w-[56px] sm:w-[64px] shrink-0 text-center"
                  >
                    <span className="font-label-sm text-label-sm text-on-surface-variant whitespace-nowrap block">
                      {b.hour_label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Recent Transactions & Unpaid Collection Table */}
        <div className="bg-surface-container-lowest rounded-xl shadow-sm p-space-lg">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md mb-space-lg">
            <div>
              <h3 className="font-headline-sm text-headline-sm text-primary">
                Recent Transactions
              </h3>
              <p className="font-body-md text-body-md text-on-surface-variant">
                Review table QR dockets, collect unpaid counter orders, and
                print receipts
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-space-sm">
              <div className="relative min-w-[240px]">
                <MaterialIcon
                  name="search"
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search order #, table, or drink..."
                  className="w-full pl-10 pr-4 py-2 bg-surface-container-low text-on-surface rounded-lg font-body-md text-body-md outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary transition-all"
                />
              </div>

              <div className="flex items-center gap-1 overflow-x-auto py-1">
                <button
                  type="button"
                  onClick={() => setStatusFilter("all")}
                  className={`whitespace-nowrap px-3 py-1.5 rounded-full font-label-sm text-label-sm font-semibold ${
                    statusFilter === "all"
                      ? "bg-primary text-on-primary"
                      : "bg-surface-container text-on-surface-variant"
                  }`}
                >
                  All Transactions
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter("paid")}
                  className={`whitespace-nowrap px-3 py-1.5 rounded-full font-label-sm text-label-sm font-semibold ${
                    statusFilter === "paid"
                      ? "bg-primary text-on-primary"
                      : "bg-surface-container text-on-surface-variant"
                  }`}
                >
                  Paid
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter("unpaid")}
                  className={`whitespace-nowrap px-3 py-1.5 rounded-full font-label-sm text-label-sm font-semibold tabular-nums ${
                    statusFilter === "unpaid"
                      ? "bg-error text-on-error"
                      : "bg-error-container text-on-error-container"
                  }`}
                >
                  Counter Unpaid ({sales?.unpaid_orders_count ?? 0})
                </button>
              </div>
            </div>
          </div>

          <div className="w-full max-h-[315px] overflow-y-auto overflow-x-auto pr-1 rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-surface-container-low shadow-[0_1px_0_rgba(44,30,22,0.06)]">
                <tr className="bg-surface-container-low text-on-surface-variant font-label-sm text-label-sm uppercase tracking-wider">
                  <th className="py-3.5 px-4 rounded-l-lg font-semibold">
                    Order #
                  </th>
                  <th className="py-3.5 px-4 font-semibold">Time</th>
                  <th className="py-3.5 px-4 font-semibold">Location</th>
                  <th className="py-3.5 px-4 font-semibold">Items Summary</th>
                  <th className="py-3.5 px-4 font-semibold text-right">
                    Amount
                  </th>
                  <th className="py-3.5 px-4 font-semibold text-center">
                    Status
                  </th>
                  <th className="py-3.5 px-4 rounded-r-lg font-semibold text-center">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-high text-body-md font-body-md text-on-surface">
                {filteredOrders.map((order) => {
                  const isUnpaid = order.payment_status === "UNPAID";
                  const summary = order.items
                    .map((i) => `${i.quantity}x ${i.item_name}`)
                    .join(", ");

                  return (
                    <tr
                      key={order.id}
                      className={`hover:bg-surface-container-low/70 transition-colors ${
                        isUnpaid ? "bg-secondary-fixed/15" : ""
                      }`}
                    >
                      <td className="py-4 px-4 font-title-md text-title-md font-bold text-primary tabular-nums">
                        #{order.id}
                      </td>
                      <td className="py-4 px-4 text-on-surface-variant tabular-nums">
                        {parseUtcDate(order.created_at).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="py-4 px-4">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container font-label-sm text-label-sm text-primary font-medium tabular-nums">
                          <MaterialIcon
                            name="table_restaurant"
                            className="text-[14px] text-secondary"
                          />
                          {formatTableLabel(order.table_number)}
                          {order.customer_name ? ` • ${order.customer_name}` : " (QR)"}
                        </span>
                      </td>
                      <td className="py-4 px-4 max-w-xs truncate text-on-surface font-medium">
                        {summary}
                      </td>
                      <td className="py-4 px-4 text-right font-title-md text-title-md font-bold text-primary tabular-nums">
                        ${order.total_amount.toFixed(2)}
                      </td>
                      <td className="py-4 px-4 text-center">
                        {order.payment_status === "PAID" ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-tertiary-fixed text-on-tertiary-container font-label-sm text-label-sm font-bold">
                            <MaterialIcon
                              name="check_circle"
                              className="text-[13px]"
                            />
                            PAID
                          </span>
                        ) : order.payment_status === "CANCELLED" ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container text-on-surface-variant font-label-sm text-label-sm font-bold">
                            CANCELLED
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label-sm text-label-sm font-bold">
                            <MaterialIcon
                              name="warning"
                              className="text-[13px]"
                            />
                            UNPAID
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-4 text-center">
                        {isUnpaid ? (
                          <button
                            type="button"
                            onClick={() => handleCollectUnpaid(order)}
                            className="px-3 py-1 bg-secondary text-on-secondary rounded-full font-label-sm text-label-sm font-semibold hover:bg-primary transition-all"
                          >
                            Collect
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setReceiptOrder(order)}
                            aria-label={`Print receipt for order #${order.id}`}
                            className="w-8 h-8 rounded-full hover:bg-surface-container inline-flex items-center justify-center text-on-surface-variant hover:text-primary transition-all"
                          >
                            <MaterialIcon name="print" className="text-[18px]" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Receipt Preview Modal */}
      {receiptOrder && (
        <div
          className="fixed inset-0 z-[60] bg-primary/45 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setReceiptOrder(null)}
        >
          <div
            className="bg-surface-container-lowest rounded-xl max-w-sm w-full p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-center border-b border-outline-variant pb-3">
              <h3 className="font-headline-sm text-headline-sm text-primary">
                {shop?.shop_name || "Artisan Café"}
              </h3>
              <p className="font-label-sm text-label-sm text-on-surface-variant tabular-nums">
                Ticket #{receiptOrder.id} • {formatTableLabel(receiptOrder.table_number)}
              </p>
            </div>
            <div className="space-y-2">
              {receiptOrder.items.map((line) => (
                <div
                  key={line.id}
                  className="flex justify-between text-sm tabular-nums"
                >
                  <span>
                    {line.quantity}× {line.item_name} ({line.sugar_selection})
                  </span>
                  <span className="font-semibold">
                    ${(line.unit_price * line.quantity).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
            <div className="border-t border-outline-variant pt-3 flex justify-between font-title-md text-title-md tabular-nums">
              <span>Total ({receiptOrder.payment_status})</span>
              <span>${receiptOrder.total_amount.toFixed(2)}</span>
            </div>
            <div className="flex justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => setReceiptOrder(null)}
                className="px-4 py-2 rounded-full font-label-sm text-label-sm hover:bg-surface-container"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-full bg-primary-container text-on-primary font-label-sm text-label-sm inline-flex items-center gap-1"
              >
                <MaterialIcon name="print" className="text-[16px]" />
                <span>Print</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
};
