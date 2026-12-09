import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AdminLayout } from "../components/AdminLayout";
import { MaterialIcon } from "../components/MaterialIcon";
import { useAuth } from "../contexts/AuthContext";
import { api, parseUtcDate, resolveMediaUrl } from "../lib/api";
import { dashboardCache } from "../lib/dashboardCache";
import type {
  AdminTenantDetail,
  AdminTenantsData,
  AdminTenantSummary,
} from "../types";

const WEEK_DAYS = ["M", "T", "W", "T", "F", "S", "S"];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "BR";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function formatRelativeActive(iso: string | null): string {
  if (!iso) return "No activity yet";
  const diffMin = Math.max(
    0,
    Math.floor((Date.now() - parseUtcDate(iso).getTime()) / 60000)
  );
  if (diffMin < 1) return "Active just now";
  if (diffMin < 60) return `Active ${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return `Active ${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `Last active ${days}d ago`;
}

export const TenantsMonitorPage: React.FC = () => {
  const { session } = useAuth();
  const [data, setData] = useState<AdminTenantsData | null>(
    () => dashboardCache.getAdminTenants()
  );
  const [loading, setLoading] = useState(
    () => dashboardCache.getAdminTenants() === null
  );
  const [error, setError] = useState<string | null>(null);

  const [togglingSignups, setTogglingSignups] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<
    "all" | "active" | "gmail" | "phone" | "inactive"
  >("all");

  // Slide-over inspection drawer
  const [inspectDetail, setInspectDetail] = useState<AdminTenantDetail | null>(
    null
  );
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [catalogExpanded, setCatalogExpanded] = useState(true);

  // Delete confirmation modal
  const [pendingDelete, setPendingDelete] =
    useState<AdminTenantSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadTenants = useCallback(async () => {
    if (!session) return;
    setError(null);
    try {
      const res = await api.getAdminTenants(session.token);
      setData(res);
      dashboardCache.setAdminTenants(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load coffee shops."
      );
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void loadTenants();
  }, [loadTenants]);

  const handleToggleSignups = async () => {
    if (!session || !data || togglingSignups) return;
    setTogglingSignups(true);
    try {
      const updated = await api.updateSignupSetting(
        session.token,
        !data.allow_new_signups
      );
      setData((prev) =>
        prev
          ? { ...prev, allow_new_signups: updated.allow_new_signups }
          : prev
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not update registration setting."
      );
    } finally {
      setTogglingSignups(false);
    }
  };

  const openInspectDrawer = async (tenant: AdminTenantSummary) => {
    if (!session) return;
    setInspectOpen(true);
    setInspectLoading(true);
    setInspectDetail(null);
    setCatalogExpanded(true);
    try {
      const detail = await api.inspectAdminTenant(session.token, tenant.id);
      setInspectDetail(detail);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load shop details."
      );
      setInspectOpen(false);
    } finally {
      setInspectLoading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!session || !pendingDelete || deleting) return;
    setDeleting(true);
    try {
      await api.deleteAdminTenant(session.token, pendingDelete.id);
      setPendingDelete(null);
      setInspectOpen(false);
      setInspectDetail(null);
      await loadTenants();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not delete coffee shop."
      );
    } finally {
      setDeleting(false);
    }
  };

  const tenants = data?.tenants ?? [];

  const counts = useMemo(
    () => ({
      all: tenants.length,
      active: tenants.filter((t) => t.active_today).length,
      gmail: tenants.filter((t) => t.auth_provider !== "phone").length,
      phone: tenants.filter((t) => t.auth_provider === "phone").length,
      inactive: tenants.filter((t) => t.inactive_7d).length,
    }),
    [tenants]
  );

  const filteredTenants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tenants.filter((t) => {
      if (filter === "active" && !t.active_today) return false;
      if (filter === "gmail" && t.auth_provider === "phone") return false;
      if (filter === "phone" && t.auth_provider !== "phone") return false;
      if (filter === "inactive" && !t.inactive_7d) return false;
      if (q) {
        const hit =
          t.shop_name.toLowerCase().includes(q) ||
          t.shop_slug.toLowerCase().includes(q) ||
          t.owner_contact.toLowerCase().includes(q) ||
          t.region.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [tenants, filter, searchQuery]);

  const signupsOpen = data?.allow_new_signups ?? true;
  const totalAuth = (data?.gmail_count ?? 0) + (data?.phone_count ?? 0);
  const gmailPct =
    totalAuth > 0 ? ((data?.gmail_count ?? 0) / totalAuth) * 100 : 0;
  const phonePct =
    totalAuth > 0 ? ((data?.phone_count ?? 0) / totalAuth) * 100 : 0;

  return (
    <AdminLayout>
      <div className="flex flex-col w-full pb-12">
        {/* 1. Top Header Bar with Live "New Shop Registrations" Toggle Control */}
        <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pt-6 pb-8">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-3">
              <span className="px-3 py-1 rounded-full bg-primary-container text-on-primary font-label-sm text-label-sm tracking-wider uppercase">
                SUPER ADMIN
              </span>
              <span className="font-label-sm text-label-sm text-on-surface-variant">
                BRUDUS PLATFORM
              </span>
            </div>
            <h1 className="font-headline-lg text-headline-lg text-on-surface">
              Platform Control &amp; Tenant Monitor
            </h1>
          </div>

          {/* Interactive Sign-Ups Toggle Card */}
          <div className="bg-surface-container-lowest rounded-xl p-4 shadow-sm flex items-center justify-between gap-6 min-w-0 lg:min-w-[420px] transition-all">
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-title-md text-title-md text-on-surface">
                  New Shop Registrations
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full font-label-sm text-label-sm transition-colors ${
                    signupsOpen
                      ? "bg-tertiary-fixed text-on-tertiary-fixed-variant"
                      : "bg-error-container text-on-error-container"
                  }`}
                >
                  {signupsOpen
                    ? "SIGN-UPS OPEN"
                    : "SIGN-UPS PAUSED • LOGIN ONLY"}
                </span>
              </div>
              <p className="font-body-md text-body-md text-on-surface-variant truncate">
                {signupsOpen
                  ? "New cafés can register • Existing owners can log in"
                  : "New sign-ups blocked • Existing registered owners can still log in"}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={signupsOpen}
              aria-label="Toggle new shop registrations"
              disabled={togglingSignups || loading}
              onClick={() => void handleToggleSignups()}
              className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer rounded-full p-1 transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-60 ${
                signupsOpen ? "bg-on-tertiary-container" : "bg-error"
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-surface-container-lowest shadow-md transition duration-200 ease-in-out ${
                  signupsOpen ? "translate-x-6" : "translate-x-0"
                }`}
              />
            </button>
          </div>
        </section>

        {error && (
          <div className="mb-6 p-4 rounded-xl bg-error-container text-on-error-container font-body-md flex items-center justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadTenants()}
              className="px-3 py-1 rounded-full bg-surface-container-lowest text-on-surface font-label-sm"
            >
              Retry
            </button>
          </div>
        )}

        {/* 2. Platform KPI Summary Strip (4 Cards) */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-10">
          {/* Card 1 */}
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between gap-4 hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between">
              <span className="font-label-lg text-label-lg text-on-surface-variant">
                Total Coffee Shops
              </span>
              <div className="w-10 h-10 rounded-xl bg-surface-container-low flex items-center justify-center text-primary-container">
                <MaterialIcon name="storefront" />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <span className="font-headline-lg text-headline-lg text-on-surface tabular-nums">
                {loading
                  ? "—"
                  : `${data?.total_shops ?? 0} ${
                      (data?.total_shops ?? 0) === 1 ? "Café" : "Cafés"
                    }`}
              </span>
              <div className="flex items-center gap-1.5 text-on-tertiary-container font-label-sm text-label-sm tabular-nums">
                <MaterialIcon name="trending_up" className="text-[16px]" />
                <span>+{data?.new_this_week ?? 0} this week</span>
              </div>
            </div>
          </div>

          {/* Card 2 */}
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between gap-4 hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between">
              <span className="font-label-lg text-label-lg text-on-surface-variant">
                Daily Active Shops
              </span>
              <div className="w-10 h-10 rounded-xl bg-tertiary-fixed/40 flex items-center justify-center text-on-tertiary-fixed-variant">
                <MaterialIcon name="bolt" />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <span className="font-headline-lg text-headline-lg text-on-surface tabular-nums">
                {loading
                  ? "—"
                  : `${data?.daily_active_shops ?? 0} Active Today`}
              </span>
              <span className="font-body-md text-body-md text-on-surface-variant tabular-nums">
                {(data?.daily_usage_rate ?? 0).toFixed(0)}% daily usage rate
              </span>
            </div>
          </div>

          {/* Card 3 */}
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between gap-4 hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between">
              <span className="font-label-lg text-label-lg text-on-surface-variant">
                Login Method Split
              </span>
              <div className="w-10 h-10 rounded-xl bg-secondary-fixed/50 flex items-center justify-center text-on-secondary-fixed-variant">
                <MaterialIcon name="passkey" />
              </div>
            </div>
            <div className="flex flex-col gap-2.5">
              <span className="font-title-md text-title-md text-on-surface tabular-nums">
                {loading
                  ? "—"
                  : `${data?.gmail_count ?? 0} Gmail • ${
                      data?.phone_count ?? 0
                    } Phone OTP`}
              </span>
              <div className="w-full h-2.5 rounded-full bg-surface-container flex overflow-hidden">
                <div
                  className="h-full bg-primary-container transition-all"
                  style={{ width: `${gmailPct}%` }}
                />
                <div
                  className="h-full bg-secondary-container transition-all"
                  style={{ width: `${phonePct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Card 4 */}
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between gap-4 hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between">
              <span className="font-label-lg text-label-lg text-on-surface-variant">
                Total Listed Catalog
              </span>
              <div className="w-10 h-10 rounded-xl bg-surface-container-low flex items-center justify-center text-primary-container">
                <MaterialIcon name="local_cafe" />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <span className="font-headline-sm text-headline-sm text-on-surface tabular-nums">
                {loading
                  ? "—"
                  : `${data?.total_drinks ?? 0} Drinks • ${
                      data?.total_categories ?? 0
                    } Categories`}
              </span>
              <span className="font-body-md text-body-md text-on-surface-variant">
                Across all active menus
              </span>
            </div>
          </div>
        </section>

        {/* 3. Searchable & Filterable Coffee Shops & Users Table */}
        <section className="bg-surface-container-lowest rounded-xl shadow-sm p-6 flex flex-col gap-6">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="relative w-full xl:max-w-md">
              <MaterialIcon
                name="search"
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search shop name, email, phone, or region..."
                className="w-full pl-11 pr-4 py-2.5 rounded-xl bg-surface-container-low text-on-surface placeholder:text-on-surface-variant font-body-md text-body-md focus:outline-none focus:bg-surface-container transition-colors"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {(
                [
                  { id: "all", label: `All (${counts.all})` },
                  { id: "active", label: `Active Today (${counts.active})` },
                  { id: "gmail", label: `Gmail Login (${counts.gmail})` },
                  { id: "phone", label: `Phone OTP (${counts.phone})` },
                  { id: "inactive", label: `Inactive 7d+ (${counts.inactive})` },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setFilter(pill.id)}
                  className={`px-4 py-2 rounded-full font-label-lg text-label-lg transition-all cursor-pointer tabular-nums ${
                    filter === pill.id
                      ? "bg-primary-container text-on-primary"
                      : "bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            {loading ? (
              <div className="py-12 text-center text-on-surface-variant font-body-md">
                Loading registered coffee shops...
              </div>
            ) : filteredTenants.length === 0 ? (
              <div className="py-12 text-center flex flex-col items-center justify-center gap-2">
                <MaterialIcon
                  name="search_off"
                  className="text-[40px] text-on-surface-variant"
                />
                <p className="font-title-md text-title-md text-on-surface">
                  {tenants.length === 0
                    ? "No cafés registered yet"
                    : "No matching coffee shops found"}
                </p>
                <p className="font-body-md text-body-md text-on-surface-variant">
                  {tenants.length === 0
                    ? "Registered coffee shops will appear here automatically."
                    : "Try adjusting your search query or filter pill."}
                </p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-container-low text-on-surface-variant font-label-sm text-label-sm uppercase tracking-wider">
                    <th className="py-3.5 px-4 rounded-l-xl">Coffee Shop</th>
                    <th className="py-3.5 px-4">Owner &amp; Login Type</th>
                    <th className="py-3.5 px-4">Menu Catalog</th>
                    <th className="py-3.5 px-4">Daily Usage</th>
                    <th className="py-3.5 px-4 rounded-r-xl text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="font-body-md text-body-md divide-y divide-surface-container">
                  {filteredTenants.map((t) => {
                    const logo = resolveMediaUrl(t.logo_url);
                    const isPhone = t.auth_provider === "phone";
                    return (
                      <tr
                        key={t.id}
                        className="hover:bg-surface-container-low/50 transition-colors"
                      >
                        <td className="py-4 px-4">
                          <div className="flex items-center gap-3 min-w-[200px]">
                            {logo ? (
                              <img
                                src={logo}
                                alt={t.shop_name}
                                className="w-10 h-10 rounded-xl object-cover shrink-0 bg-surface-container"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-xl bg-primary-container text-on-primary flex items-center justify-center font-label-lg shrink-0">
                                {getInitials(t.shop_name)}
                              </div>
                            )}
                            <div className="flex flex-col min-w-0">
                              <span className="font-title-md text-title-md text-on-surface truncate">
                                {t.shop_name}
                              </span>
                              <span className="font-label-sm text-label-sm text-on-surface-variant truncate">
                                /order/{t.shop_slug} • {t.region}
                              </span>
                            </div>
                          </div>
                        </td>

                        <td className="py-4 px-4">
                          <div className="flex flex-col gap-1 items-start">
                            <span className="text-on-surface font-medium truncate max-w-[220px]">
                              {t.owner_contact}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full font-label-sm text-[11px] ${
                                isPhone
                                  ? "bg-secondary-fixed text-on-secondary-fixed-variant"
                                  : "bg-surface-container text-on-surface-variant"
                              }`}
                            >
                              {isPhone ? "Phone OTP" : "Gmail"}
                            </span>
                          </div>
                        </td>

                        <td className="py-4 px-4 whitespace-nowrap tabular-nums">
                          <div className="flex flex-col">
                            <span className="font-title-md text-on-surface">
                              {t.drink_count}{" "}
                              {t.drink_count === 1 ? "Drink" : "Drinks"}
                            </span>
                            <span className="font-label-sm text-on-surface-variant">
                              {t.category_count}{" "}
                              {t.category_count === 1
                                ? "Category"
                                : "Categories"}
                            </span>
                          </div>
                        </td>

                        <td className="py-4 px-4">
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center gap-1.5">
                              {t.streak.map((active, idx) => (
                                <div
                                  key={idx}
                                  className="flex flex-col items-center gap-0.5"
                                >
                                  <span
                                    className={`w-2.5 h-2.5 rounded-full ${
                                      active
                                        ? "bg-on-tertiary-container"
                                        : "bg-surface-container-highest"
                                    }`}
                                  />
                                  <span className="text-[10px] font-label-sm text-on-surface-variant leading-none">
                                    {WEEK_DAYS[idx]}
                                  </span>
                                </div>
                              ))}
                            </div>
                            <span className="font-label-sm text-label-sm text-on-surface-variant tabular-nums">
                              {formatRelativeActive(t.last_active_at)} •{" "}
                              {t.orders_today} orders today
                            </span>
                          </div>
                        </td>

                        <td className="py-4 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void openInspectDrawer(t)}
                              className="px-3.5 py-1.5 rounded-full bg-surface-container-low hover:bg-surface-container text-on-surface font-label-sm text-label-sm transition-colors cursor-pointer"
                            >
                              Inspect
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDelete(t)}
                              className="px-3.5 py-1.5 rounded-full bg-error-container text-on-error-container hover:bg-error hover:text-on-error font-label-sm text-label-sm transition-colors cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>

      {/* 4A. Slide-Over Inspection Drawer */}
      {inspectOpen && (
        <div
          className="fixed inset-0 bg-primary/40 backdrop-blur-sm z-[60] flex justify-end animate-fade-in"
          onClick={() => setInspectOpen(false)}
        >
          <div
            className="h-full w-full max-w-lg bg-surface-container-lowest shadow-2xl flex flex-col animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 bg-surface-container-low flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {inspectDetail?.logo_url ? (
                  <img
                    src={resolveMediaUrl(inspectDetail.logo_url)}
                    alt={inspectDetail.shop_name}
                    className="w-12 h-12 rounded-xl object-cover shrink-0 bg-surface-container"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-primary-container text-on-primary flex items-center justify-center font-headline-sm shrink-0">
                    {inspectDetail ? getInitials(inspectDetail.shop_name) : "BR"}
                  </div>
                )}
                <div className="flex flex-col min-w-0">
                  <h2 className="font-headline-sm text-headline-sm text-on-surface truncate">
                    {inspectLoading
                      ? "Loading café..."
                      : inspectDetail?.shop_name || "Coffee Shop"}
                  </h2>
                  {inspectDetail && (
                    <span className="font-label-sm text-label-sm text-on-surface-variant truncate">
                      /order/{inspectDetail.shop_slug} • {inspectDetail.region}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectOpen(false)}
                className="w-10 h-10 rounded-full bg-surface-container-lowest text-on-surface-variant hover:text-on-surface flex items-center justify-center shadow-sm cursor-pointer"
              >
                <MaterialIcon name="close" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-6">
              {inspectLoading || !inspectDetail ? (
                <div className="py-12 text-center text-on-surface-variant">
                  Loading tenant details...
                </div>
              ) : (
                <>
                  {/* Owner & Auth Details */}
                  <div className="bg-surface-container-low rounded-xl p-4 flex flex-col gap-3">
                    <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
                      Owner &amp; Authentication
                    </span>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-title-md text-title-md text-on-surface break-all">
                        {inspectDetail.owner_contact}
                      </span>
                      <span className="px-3 py-1 rounded-full bg-secondary-fixed text-on-secondary-fixed-variant font-label-sm text-label-sm">
                        {inspectDetail.auth_provider === "phone"
                          ? "Phone OTP"
                          : "Gmail"}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 pt-2">
                      <div className="bg-surface-container-lowest rounded-lg p-3 min-w-0">
                        <span className="block font-label-sm text-label-sm text-on-surface-variant">
                          Firebase UID
                        </span>
                        <span className="font-body-md text-xs text-on-surface font-mono break-all">
                          {inspectDetail.owner_uid}
                        </span>
                      </div>
                      <div className="bg-surface-container-lowest rounded-lg p-3">
                        <span className="block font-label-sm text-label-sm text-on-surface-variant">
                          Joined Date
                        </span>
                        <span className="font-body-md text-body-md text-on-surface">
                          {parseUtcDate(
                            inspectDetail.created_at
                          ).toLocaleDateString(undefined, {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                        </span>
                      </div>
                    </div>
                    {inspectDetail.latitude !== null &&
                      inspectDetail.longitude !== null && (
                        <div className="bg-surface-container-lowest rounded-lg p-3 flex items-center justify-between">
                          <span className="font-label-sm text-on-surface-variant">
                            GPS Coordinates
                          </span>
                          <span className="font-mono text-xs text-on-surface tabular-nums">
                            {inspectDetail.latitude.toFixed(5)},{" "}
                            {inspectDetail.longitude.toFixed(5)} (
                            {inspectDetail.geofence_radius_m}m)
                          </span>
                        </div>
                      )}
                  </div>

                  {/* Daily Usage Streak Summary */}
                  <div className="bg-surface-container-low rounded-xl p-4 flex flex-col gap-3">
                    <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
                      Daily Usage Streak (Mon–Sun)
                    </span>
                    <div className="flex items-center gap-3">
                      {inspectDetail.streak.map((active, idx) => (
                        <div
                          key={idx}
                          className="flex flex-col items-center gap-1"
                        >
                          <span
                            className={`w-3.5 h-3.5 rounded-full ${
                              active
                                ? "bg-on-tertiary-container"
                                : "bg-surface-container-highest"
                            }`}
                          />
                          <span className="text-[11px] font-label-sm text-on-surface-variant">
                            {WEEK_DAYS[idx]}
                          </span>
                        </div>
                      ))}
                    </div>
                    <p className="font-body-md text-body-md text-on-surface tabular-nums">
                      {formatRelativeActive(inspectDetail.last_active_at)} •{" "}
                      {inspectDetail.orders_today} orders today •{" "}
                      {inspectDetail.total_orders} total orders
                    </p>
                  </div>

                  {/* Expandable Menu Catalog Breakdown */}
                  <div className="bg-surface-container-low rounded-xl p-4 flex flex-col gap-3">
                    <button
                      type="button"
                      onClick={() => setCatalogExpanded((v) => !v)}
                      className="flex items-center justify-between w-full text-left cursor-pointer"
                    >
                      <div className="flex flex-col">
                        <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
                          Menu Catalog Breakdown
                        </span>
                        <span className="font-title-md text-title-md text-on-surface mt-0.5 tabular-nums">
                          {inspectDetail.total_drinks} Drinks across{" "}
                          {inspectDetail.total_categories} Categories
                        </span>
                      </div>
                      <MaterialIcon
                        name="expand_more"
                        className={`text-on-surface-variant transition-transform duration-200 ${
                          catalogExpanded ? "rotate-180" : ""
                        }`}
                      />
                    </button>

                    {catalogExpanded && (
                      <div className="flex flex-col gap-3 pt-2">
                        {inspectDetail.catalog_breakdown.length === 0 ? (
                          <p className="font-body-md text-on-surface-variant">
                            No menu items added yet.
                          </p>
                        ) : (
                          inspectDetail.catalog_breakdown.map((grp) => (
                            <div
                              key={grp.category}
                              className="bg-surface-container-lowest rounded-lg p-3 flex flex-col gap-2"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-title-md text-sm text-on-surface">
                                  {grp.category}
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-label-sm text-[11px] tabular-nums">
                                  {grp.count}
                                </span>
                              </div>
                              <div className="flex flex-col gap-1">
                                {grp.drinks.map((d) => (
                                  <div
                                    key={d.id}
                                    className="flex items-center justify-between text-xs text-on-surface-variant"
                                  >
                                    <span className="truncate">{d.name}</span>
                                    <span className="font-semibold text-on-surface tabular-nums">
                                      ${d.price.toFixed(2)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {inspectDetail && (
              <div className="p-6 bg-surface-container-low">
                <button
                  type="button"
                  onClick={() => {
                    const match = tenants.find(
                      (x) => x.id === inspectDetail.id
                    );
                    if (match) setPendingDelete(match);
                  }}
                  className="w-full py-3 px-5 rounded-full bg-error-container text-on-error-container hover:bg-error hover:text-on-error font-label-lg text-label-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <MaterialIcon name="delete" className="text-[20px]" />
                  <span>Delete Coffee Shop &amp; User</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4B. Delete Confirmation Modal */}
      {pendingDelete && (
        <div
          className="fixed inset-0 bg-primary/45 backdrop-blur-sm z-[70] flex items-center justify-center p-4 animate-fade-in"
          onClick={() => {
            if (!deleting) setPendingDelete(null);
          }}
        >
          <div
            className="bg-surface-container-lowest rounded-2xl shadow-xl max-w-md w-full p-6 flex flex-col gap-5 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-full bg-error-container text-on-error-container flex items-center justify-center shrink-0">
                <MaterialIcon name="warning" />
              </div>
              <div className="flex flex-col gap-1.5">
                <h3 className="font-headline-sm text-headline-sm text-on-surface">
                  Delete {pendingDelete.shop_name}?
                </h3>
                <p className="font-body-md text-body-md text-on-surface-variant">
                  This will permanently revoke{" "}
                  <span className="font-semibold text-on-surface">
                    {pendingDelete.owner_contact}
                  </span>{" "}
                  in Firebase Auth and remove all menu items, tables, and
                  orders.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPendingDelete(null)}
                className="px-5 py-2.5 rounded-full bg-surface-container-low text-on-surface hover:bg-surface-container font-label-lg text-label-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="px-5 py-2.5 rounded-full bg-error text-on-error hover:opacity-90 font-label-lg text-label-lg transition-opacity cursor-pointer disabled:opacity-60"
              >
                {deleting ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
};
