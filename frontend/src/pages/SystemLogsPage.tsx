import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AdminLayout } from "../components/AdminLayout";
import { MaterialIcon } from "../components/MaterialIcon";
import { useAuth } from "../contexts/AuthContext";
import { api, parseUtcDate } from "../lib/api";
import { dashboardCache } from "../lib/dashboardCache";
import type { AdminLogsData } from "../types";

const EVENT_FILTERS = [
  { id: "all", label: "All Events" },
  { id: "Login", label: "Login" },
  { id: "Shop Created", label: "Shop Created" },
  { id: "Payment Processed", label: "Payment Processed" },
  { id: "Admin Action", label: "Admin Action" },
  { id: "Error", label: "Error" },
];

function badgeStyleForEvent(eventType: string): {
  pill: string;
  dot: string;
} {
  switch (eventType) {
    case "Payment Processed":
      return {
        pill: "bg-tertiary-fixed text-on-tertiary-fixed",
        dot: "bg-on-tertiary-container",
      };
    case "Shop Created":
      return {
        pill: "bg-secondary-fixed text-on-secondary-fixed",
        dot: "bg-secondary",
      };
    case "Error":
      return {
        pill: "bg-error-container text-on-error-container",
        dot: "bg-error",
      };
    case "Admin Action":
      return {
        pill: "bg-primary-fixed text-on-primary-fixed",
        dot: "bg-primary-container",
      };
    default:
      return {
        pill: "bg-surface-container-high text-on-surface",
        dot: "bg-on-surface-variant",
      };
  }
}

export const SystemLogsPage: React.FC = () => {
  const { session } = useAuth();
  const [data, setData] = useState<AdminLogsData | null>(
    () => dashboardCache.getAdminLogs()
  );
  const [loading, setLoading] = useState(
    () => dashboardCache.getAdminLogs() === null
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [eventFilter, setEventFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [exporting, setExporting] = useState(false);

  const loadLogs = useCallback(async () => {
    if (!session) return;
    setRefreshing(true);
    setError(null);
    try {
      const res = await api.getAdminLogs(session.token, {
        event_type: eventFilter,
        search: searchQuery,
      });
      setData(res);
      if (eventFilter === "all" && !searchQuery.trim()) {
        dashboardCache.setAdminLogs(res);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load system logs."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [session, eventFilter, searchQuery]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadLogs();
    }, 200);
    return () => window.clearTimeout(timer);
  }, [loadLogs]);

  const handleExportCsv = async () => {
    if (!session || exporting) return;
    setExporting(true);
    try {
      await api.downloadAdminLogsCsv(session.token, {
        event_type: eventFilter,
        search: searchQuery,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not export logs CSV."
      );
    } finally {
      setExporting(false);
    }
  };

  // Compute real SVG sparkline from 8-bucket 24h counts
  const sparklinePaths = useMemo(() => {
    const buckets = data?.sparkline ?? [0, 0, 0, 0, 0, 0, 0, 0];
    const maxVal = Math.max(...buckets, 1);
    const pts = buckets.map((val, idx) => {
      const x = 2 + (idx / Math.max(1, buckets.length - 1)) * 76;
      const y = 26 - (val / maxVal) * 20;
      return { x, y };
    });
    const line = pts
      .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");
    const area = `${line} V30 H2 Z`;
    return { line, area };
  }, [data]);

  const logs = data?.logs ?? [];

  return (
    <AdminLayout>
      <div className="flex flex-col w-full gap-space-lg pb-space-xl">
        {/* Page Header & Telemetry Strip */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-space-md pt-space-md">
          <div className="flex flex-col gap-space-xs">
            <div className="flex items-center gap-space-sm">
              <span className="px-3 py-1 rounded-full bg-primary-container text-on-primary font-label-sm text-label-sm tracking-wider uppercase">
                SUPER ADMIN
              </span>
              <span className="font-label-sm text-label-sm text-on-surface-variant">
                LIVE AUDIT STREAM
              </span>
            </div>
            <h1 className="font-headline-lg text-headline-lg text-on-surface">
              System Logs
            </h1>
          </div>

          <div className="flex items-center gap-space-md">
            {/* Mini Live Sparkline Card */}
            <div className="hidden sm:flex items-center gap-space-md bg-surface-container-lowest rounded-xl px-space-md py-space-sm shadow-sm">
              <div className="flex flex-col">
                <span className="font-label-sm text-label-sm text-on-surface-variant">
                  24H EVENTS
                </span>
                <span className="font-title-md text-title-md text-on-surface tabular-nums">
                  {loading ? "—" : (data?.events_24h ?? 0).toLocaleString()}
                </span>
              </div>
              <svg
                className="w-20 h-8 text-on-tertiary-container"
                fill="none"
                viewBox="0 0 80 32"
              >
                <path
                  d={sparklinePaths.line}
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                />
                <path
                  d={sparklinePaths.area}
                  fill="currentColor"
                  fillOpacity="0.12"
                />
              </svg>
            </div>

            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExportCsv()}
              className="inline-flex items-center gap-space-sm px-5 py-2.5 rounded-full bg-surface-container-lowest text-on-surface font-label-lg text-label-lg shadow-sm hover:bg-surface-container-high active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
            >
              <MaterialIcon name="download" className="text-[18px]" />
              <span>{exporting ? "Exporting..." : "Export CSV"}</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-error-container text-on-error-container font-body-md flex items-center justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadLogs()}
              className="px-3 py-1 rounded-full bg-surface-container-lowest text-on-surface font-label-sm"
            >
              Retry
            </button>
          </div>
        )}

        {/* Filter Bar Card */}
        <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-space-md">
          <div className="relative flex-1 max-w-xl">
            <MaterialIcon
              name="search"
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by user, café name, or event details..."
              className="w-full pl-11 pr-4 py-2.5 rounded-lg bg-surface-container-low text-on-surface placeholder:text-on-surface-variant font-body-md text-body-md focus:outline-none focus:bg-surface-container transition-colors"
            />
          </div>

          <div className="flex flex-wrap items-center gap-space-sm">
            {EVENT_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setEventFilter(f.id)}
                className={`px-4 py-2 rounded-full font-label-lg text-label-lg transition-all cursor-pointer ${
                  eventFilter === f.id
                    ? "bg-primary-container text-on-primary"
                    : "bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Chronological Platform Events Table */}
        <div
          className={`bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden transition-opacity duration-200 ${
            refreshing && data ? "opacity-75" : "opacity-100"
          }`}
        >
          <div className="overflow-x-auto">
            {loading ? (
              <div className="py-12 text-center text-on-surface-variant">
                Loading audit logs...
              </div>
            ) : logs.length === 0 ? (
              <div className="py-12 px-space-lg text-center flex flex-col items-center justify-center gap-space-sm">
                <MaterialIcon
                  name="manage_search"
                  className="text-on-surface-variant text-[36px]"
                />
                <p className="font-title-md text-title-md text-on-surface">
                  No matching system logs
                </p>
                <p className="font-body-md text-body-md text-on-surface-variant">
                  Real platform events appear here automatically as cafés sign
                  in, register, and process orders.
                </p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-container-low">
                    <th className="px-space-lg py-4 font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider whitespace-nowrap">
                      Timestamp
                    </th>
                    <th className="px-space-lg py-4 font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider whitespace-nowrap">
                      Event Type
                    </th>
                    <th className="px-space-lg py-4 font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider whitespace-nowrap">
                      User / Shop Involved
                    </th>
                    <th className="px-space-lg py-4 font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
                      Details
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container">
                  {logs.map((row) => {
                    const badge = badgeStyleForEvent(row.event_type);
                    const dt = parseUtcDate(row.created_at);
                    const formattedTs = `${dt.toLocaleDateString()} ${dt.toLocaleTimeString(
                      [],
                      { hour: "2-digit", minute: "2-digit", second: "2-digit" }
                    )}`;
                    const actorLabel =
                      row.shop_name && row.actor_contact
                        ? `${row.shop_name} (${row.actor_contact})`
                        : row.shop_name || row.actor_contact || "System";

                    return (
                      <tr
                        key={row.id}
                        className="hover:bg-surface-container-low/60 transition-colors"
                      >
                        <td className="px-space-lg py-4 font-body-md text-body-md text-on-surface-variant whitespace-nowrap font-mono tabular-nums">
                          {formattedTs}
                        </td>
                        <td className="px-space-lg py-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-label-sm text-label-sm ${badge.pill}`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${badge.dot}`}
                            />
                            {row.event_type}
                          </span>
                        </td>
                        <td className="px-space-lg py-4 font-title-md text-title-md text-on-surface whitespace-nowrap">
                          {actorLabel}
                        </td>
                        <td className="px-space-lg py-4 font-body-md text-body-md text-on-surface-variant">
                          {row.details}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </AdminLayout>
  );
};
