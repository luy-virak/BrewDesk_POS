import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AdminLayout } from "../components/AdminLayout";
import { MaterialIcon } from "../components/MaterialIcon";
import { useAuth } from "../contexts/AuthContext";
import { api } from "../lib/api";
import { dashboardCache } from "../lib/dashboardCache";
import type { AdminOverviewData, DailyOrderPoint } from "../types";

const RANGE_OPTIONS = [
  { label: "Last 7 Days", days: 7 },
  { label: "Last 30 Days", days: 30 },
  { label: "Last 90 Days", days: 90 },
  { label: "Year to Date", days: 365 },
];

const REGION_COLORS = [
  { stroke: "text-primary-container", dot: "bg-primary-container" },
  { stroke: "text-secondary-container", dot: "bg-secondary-container" },
  { stroke: "text-secondary", dot: "bg-secondary" },
  { stroke: "text-on-tertiary-container", dot: "bg-on-tertiary-container" },
  { stroke: "text-outline", dot: "bg-outline" },
];

function formatUptime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs >= 24) {
    const days = Math.floor(hrs / 24);
    return `${days}d ${hrs % 24}h online`;
  }
  if (hrs > 0) return `${hrs}h ${mins}m online`;
  return `${Math.max(1, mins)}m online`;
}

export const PlatformOverviewPage: React.FC = () => {
  const { session } = useAuth();
  const [days, setDays] = useState<number>(30);
  const [rangeMenuOpen, setRangeMenuOpen] = useState(false);
  const [data, setData] = useState<AdminOverviewData | null>(
    () => dashboardCache.getAdminOverview(30)
  );
  const [loading, setLoading] = useState(
    () => dashboardCache.getAdminOverview(30) === null
  );
  const [error, setError] = useState<string | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const loadOverview = useCallback(async () => {
    if (!session) return;
    const cached = dashboardCache.getAdminOverview(days);
    if (cached) {
      setData(cached);
      setLoading(false);
    }
    setError(null);
    try {
      const res = await api.getAdminOverview(session.token, days);
      setData(res);
      dashboardCache.setAdminOverview(days, res);
      setHoveredIdx(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load platform overview."
      );
    } finally {
      setLoading(false);
    }
  }, [session, days]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const activeRangeLabel =
    RANGE_OPTIONS.find((r) => r.days === days)?.label || `Last ${days} Days`;

  // Compute SVG line & area path from real daily_order_volume points
  const chartGeometry = useMemo(() => {
    const points: DailyOrderPoint[] = data?.daily_order_volume ?? [];
    const leftX = 48;
    const rightX = 700;
    const topY = 30;
    const bottomY = 225;
    const maxVal = Math.max(...points.map((p) => p.order_count), 4);
    // Round up Y-axis ceiling nicely
    const yMax =
      maxVal <= 4
        ? 4
        : maxVal <= 20
        ? Math.ceil(maxVal / 4) * 4
        : Math.ceil(maxVal / 20) * 20;

    const coords = points.map((p, idx) => {
      const x =
        points.length > 1
          ? leftX + (idx / (points.length - 1)) * (rightX - leftX)
          : (leftX + rightX) / 2;
      const y = bottomY - (p.order_count / yMax) * (bottomY - topY);
      return { x, y, point: p, idx };
    });

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(" ");
    const areaPath =
      coords.length > 0
        ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${bottomY} L${coords[0].x.toFixed(1)},${bottomY} Z`
        : "";

    // Pick peak day for default tooltip
    let peakIdx = 0;
    coords.forEach((c, idx) => {
      if (c.point.order_count >= (coords[peakIdx]?.point.order_count ?? 0)) {
        peakIdx = idx;
      }
    });

    // Pick up to 7 evenly spaced X-axis labels
    const step = Math.max(1, Math.floor((coords.length - 1) / 6));
    const xTicks = coords.filter(
      (_, i) => i === 0 || i === coords.length - 1 || i % step === 0
    );

    const yTicks = [1, 0.75, 0.5, 0.25, 0].map((ratio) => ({
      val: Math.round(yMax * ratio),
      y: bottomY - ratio * (bottomY - topY),
    }));

    return { coords, linePath, areaPath, peakIdx, xTicks, yTicks };
  }, [data]);

  const activePoint =
    chartGeometry.coords.length > 0
      ? chartGeometry.coords[
          hoveredIdx !== null ? hoveredIdx : chartGeometry.peakIdx
        ]
      : null;

  // Donut chart geometry (r = 68 -> circumference = 427.256)
  const donutSegments = useMemo(() => {
    const regions = data?.region_distribution ?? [];
    const circumference = 2 * Math.PI * 68;
    let offset = 0;
    return regions.map((r, idx) => {
      const length = (r.percentage / 100) * circumference;
      const seg = {
        ...r,
        length,
        offset,
        color: REGION_COLORS[idx % REGION_COLORS.length],
      };
      offset += length;
      return seg;
    });
  }, [data]);

  return (
    <AdminLayout>
      <div className="flex flex-col w-full gap-space-lg pb-space-xl">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-md pt-space-lg">
          <div className="flex flex-col gap-space-xs">
            <div className="flex items-center gap-space-sm flex-wrap">
              <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">
                Platform Overview
              </h1>
              <span className="bg-primary-container text-on-primary px-3 py-1 rounded-full font-label-sm text-label-sm tracking-wider uppercase">
                SUPER ADMIN
              </span>
            </div>
            <p className="font-body-md text-body-md text-on-surface-variant">
              Real-time operational health, revenue velocity, and regional café
              distribution across Brudus.
            </p>
          </div>

          {/* Date Range Selector */}
          <div className="relative self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setRangeMenuOpen((o) => !o)}
              className="bg-surface-container-lowest shadow-sm hover:shadow-md rounded-full px-4 py-2.5 flex items-center gap-space-sm font-label-lg text-label-lg text-on-surface transition-all cursor-pointer"
            >
              <MaterialIcon
                name="calendar_today"
                className="text-[18px] text-secondary"
              />
              <span>{activeRangeLabel}</span>
              <MaterialIcon
                name="expand_more"
                className="text-[18px] text-on-surface-variant"
              />
            </button>

            {rangeMenuOpen && (
              <div className="absolute right-0 mt-2 w-48 bg-surface-container-lowest rounded-xl shadow-lg py-2 z-30 border border-outline-variant/30 animate-dropdown-in">
                {RANGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.days}
                    type="button"
                    onClick={() => {
                      setDays(opt.days);
                      setRangeMenuOpen(false);
                    }}
                    className={`w-full text-left px-4 py-2 transition-colors ${
                      days === opt.days
                        ? "font-label-lg text-label-lg text-secondary bg-secondary-fixed/30"
                        : "font-body-md text-body-md text-on-surface hover:bg-surface-container-low"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-error-container text-on-error-container font-body-md flex items-center justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="px-3 py-1 rounded-full bg-surface-container-lowest text-on-surface font-label-sm"
            >
              Retry
            </button>
          </div>
        )}

        {/* Top KPI Summary Strip */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-space-md">
          {/* Card 1: Total Revenue */}
          <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-space-md">
            <div className="flex items-center justify-between">
              <span className="font-label-lg text-label-lg text-on-surface-variant">
                Total Revenue (All Cafés)
              </span>
              <div className="w-10 h-10 rounded-full bg-secondary-fixed/50 flex items-center justify-center text-secondary">
                <MaterialIcon name="payments" className="text-[20px]" />
              </div>
            </div>
            <div className="flex flex-col gap-space-xs">
              <span className="font-headline-lg text-headline-lg text-on-surface tabular-nums">
                {loading
                  ? "—"
                  : `$${(data?.total_revenue ?? 0).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}`}
              </span>
              <div className="flex items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full font-label-sm text-label-sm tabular-nums ${
                    (data?.revenue_change_pct ?? 0) >= 0
                      ? "bg-tertiary-fixed/40 text-on-tertiary-fixed-variant"
                      : "bg-error-container text-on-error-container"
                  }`}
                >
                  <MaterialIcon
                    name={
                      (data?.revenue_change_pct ?? 0) >= 0
                        ? "trending_up"
                        : "trending_down"
                    }
                    className="text-[14px]"
                  />
                  {(data?.revenue_change_pct ?? 0) >= 0 ? "+" : ""}
                  {(data?.revenue_change_pct ?? 0).toFixed(1)}%
                </span>
                <span className="font-body-md text-body-md text-on-surface-variant">
                  vs previous {days}d
                </span>
              </div>
            </div>
          </div>

          {/* Card 2: Active Daily Users */}
          <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-space-md">
            <div className="flex items-center justify-between">
              <span className="font-label-lg text-label-lg text-on-surface-variant">
                Active Daily Users
              </span>
              <div className="w-10 h-10 rounded-full bg-primary-fixed/60 flex items-center justify-center text-primary-container">
                <MaterialIcon name="group" className="text-[20px]" />
              </div>
            </div>
            <div className="flex flex-col gap-space-xs">
              <span className="font-headline-lg text-headline-lg text-on-surface tabular-nums">
                {loading
                  ? "—"
                  : `${(data?.active_daily_users ?? 0).toLocaleString()} ${
                      (data?.active_daily_users ?? 0) === 1 ? "User" : "Users"
                    }`}
              </span>
              <div className="flex items-center gap-1.5">
                <MaterialIcon
                  name="storefront"
                  className="text-[16px] text-secondary"
                />
                <span className="font-body-md text-body-md text-on-surface-variant">
                  Across {data?.active_shops_count ?? 0} active{" "}
                  {(data?.active_shops_count ?? 0) === 1 ? "café" : "cafés"}
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: New Sign-Ups This Month */}
          <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-space-md">
            <div className="flex items-center justify-between">
              <span className="font-label-lg text-label-lg text-on-surface-variant">
                New Sign-Ups (30d)
              </span>
              <div className="w-10 h-10 rounded-full bg-secondary-fixed/50 flex items-center justify-center text-secondary">
                <MaterialIcon name="add_business" className="text-[20px]" />
              </div>
            </div>
            <div className="flex flex-col gap-space-xs">
              <span className="font-headline-lg text-headline-lg text-on-surface tabular-nums">
                {loading
                  ? "—"
                  : `${data?.new_signups_month ?? 0} ${
                      (data?.new_signups_month ?? 0) === 1 ? "Café" : "Cafés"
                    }`}
              </span>
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-secondary-fixed/60 text-on-secondary-fixed-variant font-label-sm text-label-sm tabular-nums">
                  +{data?.new_signups_week ?? 0} this week
                </span>
                <span className="font-body-md text-body-md text-on-surface-variant">
                  registered
                </span>
              </div>
            </div>
          </div>

          {/* Card 4: System Uptime */}
          <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-space-md">
            <div className="flex items-center justify-between">
              <span className="font-label-lg text-label-lg text-on-surface-variant">
                System Uptime
              </span>
              <div className="w-10 h-10 rounded-full bg-tertiary-fixed/40 flex items-center justify-center text-on-tertiary-container">
                <MaterialIcon name="dns" className="text-[20px]" />
              </div>
            </div>
            <div className="flex flex-col gap-space-xs">
              <span className="font-headline-lg text-headline-lg text-on-surface tabular-nums">
                {loading
                  ? "—"
                  : `${(data?.system_uptime_pct ?? 100).toFixed(2)}%`}
              </span>
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-tertiary-fixed/50 text-on-tertiary-fixed-variant font-label-sm text-label-sm">
                  <span className="w-2 h-2 rounded-full bg-on-tertiary-container animate-pulse" />
                  {data ? formatUptime(data.uptime_seconds) : "Checking..."}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Charts Section (2-column grid: ~65% / ~35%) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
          {/* Left: Overall Daily Order Volume */}
          <div className="lg:col-span-8 bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col justify-between gap-space-md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm">
              <div className="flex flex-col">
                <h2 className="font-headline-sm text-headline-sm text-on-surface">
                  Overall Daily Order Volume ({activeRangeLabel})
                </h2>
                <p className="font-body-md text-body-md text-on-surface-variant">
                  Aggregated table &amp; counter orders across all connected POS
                  terminals
                </p>
              </div>
              <div className="flex items-center gap-space-sm bg-surface-container-low px-3 py-1.5 rounded-full self-start sm:self-auto">
                <span className="w-2.5 h-2.5 rounded-full bg-secondary-container" />
                <span className="font-label-sm text-label-sm text-on-surface tabular-nums">
                  {(data?.total_orders_period ?? 0).toLocaleString()} Total
                  Orders
                </span>
              </div>
            </div>

            <div className="relative w-full pt-10">
              {activePoint && (
                <div className="absolute top-0 left-1/2 -translate-x-1/2 bg-primary-container text-on-primary px-3.5 py-2 rounded-xl shadow-md pointer-events-none z-10 flex items-center gap-3">
                  <div className="flex flex-col">
                    <span className="font-label-sm text-label-sm text-on-primary-container">
                      {activePoint.point.label}
                    </span>
                    <span className="font-title-md text-title-md text-on-primary tabular-nums">
                      {activePoint.point.order_count.toLocaleString()}{" "}
                      {activePoint.point.order_count === 1 ? "order" : "orders"}{" "}
                      • ${activePoint.point.revenue.toFixed(2)}
                    </span>
                  </div>
                  {activePoint.idx === chartGeometry.peakIdx &&
                    activePoint.point.order_count > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label-sm text-label-sm">
                        Peak
                      </span>
                    )}
                </div>
              )}

              <svg
                aria-label="Overall Daily Order Volume Line Chart"
                className="w-full h-64 overflow-visible"
                viewBox="0 0 720 260"
              >
                <defs>
                  <linearGradient
                    id="brudusCaramelArea"
                    x1="0"
                    x2="0"
                    y1="0"
                    y2="1"
                  >
                    <stop
                      offset="0%"
                      stopColor="currentColor"
                      stopOpacity="0.28"
                    />
                    <stop
                      offset="100%"
                      stopColor="currentColor"
                      stopOpacity="0.0"
                    />
                  </linearGradient>
                </defs>

                {/* Horizontal Gridlines & Y Labels */}
                {chartGeometry.yTicks.map((tick) => (
                  <g key={tick.val}>
                    <line
                      x1="48"
                      x2="700"
                      y1={tick.y}
                      y2={tick.y}
                      className="text-outline-variant"
                      opacity="0.5"
                      stroke="currentColor"
                      strokeDasharray="4 4"
                      strokeWidth="1"
                    />
                    <text
                      x="40"
                      y={tick.y + 4}
                      textAnchor="end"
                      className="fill-on-surface-variant font-label-sm text-[11px]"
                    >
                      {tick.val}
                    </text>
                  </g>
                ))}

                {chartGeometry.areaPath && (
                  <path
                    className="text-secondary-container"
                    d={chartGeometry.areaPath}
                    fill="url(#brudusCaramelArea)"
                  />
                )}
                {chartGeometry.linePath && (
                  <path
                    className="text-secondary-container"
                    d={chartGeometry.linePath}
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="3"
                  />
                )}

                {/* Interactive Data Points */}
                <g className="text-secondary-container">
                  {chartGeometry.coords.map((c) => {
                    const isFocused =
                      hoveredIdx === c.idx ||
                      (hoveredIdx === null && c.idx === chartGeometry.peakIdx);
                    return (
                      <circle
                        key={c.point.date}
                        cx={c.x}
                        cy={c.y}
                        r={isFocused ? 5.5 : 3}
                        strokeWidth={isFocused ? 3 : 2}
                        onMouseEnter={() => setHoveredIdx(c.idx)}
                        onMouseLeave={() => setHoveredIdx(null)}
                        className={`cursor-pointer transition-all ${
                          isFocused
                            ? "fill-secondary-container stroke-surface-container-lowest"
                            : "fill-surface-container-lowest stroke-current"
                        }`}
                      />
                    );
                  })}
                </g>

                {/* X-Axis Labels */}
                <g
                  className="fill-on-surface-variant font-label-sm text-[11px]"
                  textAnchor="middle"
                >
                  {chartGeometry.xTicks.map((c) => (
                    <text key={c.point.date} x={c.x} y="248">
                      {c.point.label}
                    </text>
                  ))}
                </g>
              </svg>
            </div>
          </div>

          {/* Right: Coffee Shop Distribution by Region */}
          <div className="lg:col-span-4 bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col justify-between gap-space-md">
            <div className="flex flex-col">
              <h2 className="font-headline-sm text-headline-sm text-on-surface">
                Coffee Shop Distribution by Region
              </h2>
              <p className="font-body-md text-body-md text-on-surface-variant">
                Approved partner locations across Brudus
              </p>
            </div>

            <div className="relative flex items-center justify-center py-2">
              <svg
                aria-label="Coffee Shop Distribution by Region Donut Chart"
                className="w-44 h-44 -rotate-90"
                viewBox="0 0 180 180"
              >
                <circle
                  className="text-surface-container"
                  cx="90"
                  cy="90"
                  fill="none"
                  r="68"
                  stroke="currentColor"
                  strokeWidth="22"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.region}
                    className={seg.color.stroke}
                    cx="90"
                    cy="90"
                    fill="none"
                    r="68"
                    stroke="currentColor"
                    strokeDasharray={`${seg.length.toFixed(2)} ${(
                      2 *
                      Math.PI *
                      68
                    ).toFixed(2)}`}
                    strokeDashoffset={(-seg.offset).toFixed(2)}
                    strokeWidth="22"
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="font-headline-md text-headline-md text-on-surface tabular-nums">
                  {data?.total_shops_count ?? 0}
                </span>
                <span className="font-label-sm text-label-sm text-on-surface-variant">
                  {(data?.total_shops_count ?? 0) === 1
                    ? "Active Café"
                    : "Active Cafés"}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-space-sm">
              {donutSegments.length === 0 ? (
                <div className="py-4 text-center text-on-surface-variant font-body-md">
                  No cafés registered yet
                </div>
              ) : (
                donutSegments.map((seg) => (
                  <div
                    key={seg.region}
                    className="flex items-center justify-between py-1.5 px-3 rounded-lg bg-surface-container-low"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-3 h-3 rounded-full shrink-0 ${seg.color.dot}`}
                      />
                      <span className="font-label-lg text-label-lg text-on-surface truncate">
                        {seg.region}
                      </span>
                    </div>
                    <span className="font-label-lg text-label-lg text-on-surface tabular-nums shrink-0">
                      {seg.percentage.toFixed(0)}% ({seg.shop_count})
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
};
