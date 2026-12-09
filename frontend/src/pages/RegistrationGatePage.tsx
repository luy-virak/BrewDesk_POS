import React, { useCallback, useEffect, useState } from "react";
import { AdminLayout } from "../components/AdminLayout";
import { MaterialIcon } from "../components/MaterialIcon";
import { useAuth } from "../contexts/AuthContext";
import { api, parseUtcDate } from "../lib/api";
import { dashboardCache } from "../lib/dashboardCache";
import type { AdminRegistrationsData, RegistrationRow } from "../types";

export const RegistrationGatePage: React.FC = () => {
  const { session } = useAuth();
  const [data, setData] = useState<AdminRegistrationsData | null>(
    () => dashboardCache.getAdminRegistrations()
  );
  const [loading, setLoading] = useState(
    () => dashboardCache.getAdminRegistrations() === null
  );
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"pending" | "history">("pending");
  const [decidingId, setDecidingId] = useState<number | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    type: "APPROVED" | "REJECTED";
  } | null>(null);

  const loadRegistrations = useCallback(async () => {
    if (!session) return;
    setError(null);
    try {
      const res = await api.getAdminRegistrations(session.token);
      setData(res);
      dashboardCache.setAdminRegistrations(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load registration queue."
      );
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void loadRegistrations();
  }, [loadRegistrations]);

  const handleDecision = async (
    row: RegistrationRow,
    decision: "APPROVED" | "REJECTED"
  ) => {
    if (!session || decidingId !== null) return;
    setDecidingId(row.id);
    setError(null);
    try {
      await api.decideAdminRegistration(session.token, row.id, decision);
      setToast({
        message: `${row.shop_name} has been ${decision.toLowerCase()}.`,
        type: decision,
      });
      setTimeout(() => setToast(null), 3200);
      await loadRegistrations();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update registration."
      );
    } finally {
      setDecidingId(null);
    }
  };

  const pending = data?.pending ?? [];
  const history = data?.history ?? [];

  return (
    <AdminLayout>
      <div className="flex flex-col w-full gap-space-xl pb-space-xl">
        {/* Page Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-space-md pt-space-md">
          <div className="flex flex-col gap-space-xs">
            <div className="flex items-center gap-space-sm">
              <span className="px-3 py-1 rounded-full bg-secondary-fixed text-on-secondary-fixed-variant font-label-sm text-label-sm tracking-wider uppercase">
                SUPER ADMIN
              </span>
              <span className="font-label-sm text-label-sm text-outline">•</span>
              <span className="font-label-sm text-label-sm text-on-surface-variant">
                ONBOARDING QUEUE
              </span>
            </div>
            <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">
              Registration Gate
            </h1>
            <p className="font-body-lg text-body-lg text-on-surface-variant">
              Review and approve new Brudus coffee shop onboarding requests.
            </p>
          </div>

          {/* Quick Stats Pill Strip */}
          <div className="flex items-center gap-space-md bg-surface-container-low px-space-lg py-space-md rounded-xl shadow-sm self-start md:self-auto">
            <div className="flex items-center gap-space-sm">
              <div className="w-10 h-10 rounded-full bg-secondary-fixed flex items-center justify-center text-on-secondary-fixed-variant">
                <MaterialIcon name="pending_actions" />
              </div>
              <div className="flex flex-col">
                <span className="font-headline-sm text-headline-sm text-on-surface leading-none tabular-nums">
                  {loading ? "—" : data?.pending_count ?? 0}
                </span>
                <span className="font-label-sm text-label-sm text-on-surface-variant">
                  Awaiting Review
                </span>
              </div>
            </div>
            <div className="w-px h-8 bg-surface-container-highest" />
            <div className="flex items-center gap-space-sm">
              <div className="w-10 h-10 rounded-full bg-tertiary-fixed flex items-center justify-center text-on-tertiary-fixed-variant">
                <MaterialIcon name="verified" />
              </div>
              <div className="flex flex-col">
                <span className="font-headline-sm text-headline-sm text-on-surface leading-none tabular-nums">
                  {loading ? "—" : data?.approved_30d ?? 0}
                </span>
                <span className="font-label-sm text-label-sm text-on-surface-variant">
                  Approved (30d)
                </span>
              </div>
            </div>
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-error-container text-on-error-container font-body-md flex items-center justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadRegistrations()}
              className="px-3 py-1 rounded-full bg-surface-container-lowest text-on-surface font-label-sm"
            >
              Retry
            </button>
          </div>
        )}

        {/* Tab Bar */}
        <div className="flex items-center gap-space-xl bg-surface-container-low/60 px-space-lg rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab("pending")}
            className={`relative py-space-md font-label-lg text-label-lg transition-colors flex items-center gap-space-sm cursor-pointer tabular-nums ${
              activeTab === "pending"
                ? "text-on-surface"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <span>Pending Requests ({pending.length})</span>
            <span
              className={`absolute bottom-0 left-0 right-0 h-1 rounded-full bg-secondary-container transition-opacity ${
                activeTab === "pending" ? "opacity-100" : "opacity-0"
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("history")}
            className={`relative py-space-md font-label-lg text-label-lg transition-colors flex items-center gap-space-sm cursor-pointer tabular-nums ${
              activeTab === "history"
                ? "text-on-surface"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <span>History ({history.length})</span>
            <span
              className={`absolute bottom-0 left-0 right-0 h-1 rounded-full bg-secondary-container transition-opacity ${
                activeTab === "history" ? "opacity-100" : "opacity-0"
              }`}
            />
          </button>
        </div>

        {/* Pending View */}
        {activeTab === "pending" ? (
          <div className="w-full bg-surface-container-lowest rounded-xl shadow-md overflow-hidden">
            <div className="hidden md:grid grid-cols-12 gap-space-md px-space-lg py-space-md bg-surface-container-low text-on-surface-variant font-label-sm text-label-sm uppercase tracking-wider">
              <div className="col-span-3">Café Name</div>
              <div className="col-span-2">Region</div>
              <div className="col-span-3">Owner Contact</div>
              <div className="col-span-2">Date Submitted</div>
              <div className="col-span-2 text-right">Actions</div>
            </div>

            {loading ? (
              <div className="py-12 text-center text-on-surface-variant">
                Loading pending registrations...
              </div>
            ) : pending.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-space-xl px-space-lg text-center gap-space-sm">
                <div className="w-14 h-14 rounded-full bg-tertiary-fixed flex items-center justify-center text-on-tertiary-fixed-variant">
                  <MaterialIcon name="task_alt" className="text-[28px]" />
                </div>
                <h3 className="font-headline-sm text-headline-sm text-on-surface">
                  All Caught Up
                </h3>
                <p className="font-body-md text-body-md text-on-surface-variant">
                  There are no pending coffee shop registration requests to
                  review.
                </p>
              </div>
            ) : (
              <div className="flex flex-col divide-y divide-surface-container">
                {pending.map((row) => (
                  <div
                    key={row.id}
                    className="grid grid-cols-1 md:grid-cols-12 gap-space-md items-center px-space-lg py-space-lg hover:bg-surface-container-low/50 transition-colors"
                  >
                    <div className="col-span-3 flex items-center gap-space-sm min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-primary-fixed flex items-center justify-center text-on-primary-fixed shrink-0">
                        <MaterialIcon name="storefront" />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="font-title-md text-title-md text-on-surface truncate">
                          {row.shop_name}
                        </span>
                        <span className="font-label-sm text-label-sm text-on-surface-variant truncate">
                          /order/{row.shop_slug}
                        </span>
                      </div>
                    </div>
                    <div className="col-span-2 font-body-md text-body-md text-on-surface truncate">
                      {row.region}
                    </div>
                    <div className="col-span-3 font-body-md text-body-md text-on-surface-variant truncate">
                      {row.owner_contact}
                    </div>
                    <div className="col-span-2 font-body-md text-body-md text-on-surface-variant tabular-nums">
                      {parseUtcDate(row.created_at).toLocaleDateString(
                        undefined,
                        { month: "short", day: "numeric", year: "numeric" }
                      )}
                    </div>
                    <div className="col-span-2 flex items-center justify-end gap-space-sm">
                      <button
                        type="button"
                        disabled={decidingId === row.id}
                        onClick={() => void handleDecision(row, "APPROVED")}
                        className="px-4 py-2 rounded-full bg-on-tertiary-container text-on-tertiary font-label-sm text-label-sm hover:opacity-90 active:scale-95 transition-all cursor-pointer flex items-center gap-1 disabled:opacity-50"
                      >
                        <MaterialIcon name="check" className="text-[16px]" />
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={decidingId === row.id}
                        onClick={() => void handleDecision(row, "REJECTED")}
                        className="px-4 py-2 rounded-full bg-error-container text-on-error-container font-label-sm text-label-sm hover:bg-error hover:text-on-error active:scale-95 transition-all cursor-pointer flex items-center gap-1 disabled:opacity-50"
                      >
                        <MaterialIcon name="close" className="text-[16px]" />
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* History View */
          <div className="w-full bg-surface-container-lowest rounded-xl shadow-md overflow-hidden">
            <div className="hidden md:grid grid-cols-12 gap-space-md px-space-lg py-space-md bg-surface-container-low text-on-surface-variant font-label-sm text-label-sm uppercase tracking-wider">
              <div className="col-span-3">Café Name</div>
              <div className="col-span-2">Region</div>
              <div className="col-span-3">Owner Contact</div>
              <div className="col-span-2">Registered On</div>
              <div className="col-span-2 text-right">Status</div>
            </div>

            {history.length === 0 ? (
              <div className="py-12 text-center text-on-surface-variant">
                No reviewed registrations yet.
              </div>
            ) : (
              <div className="flex flex-col divide-y divide-surface-container">
                {history.map((row) => {
                  const approved = row.approval_status === "APPROVED";
                  return (
                    <div
                      key={row.id}
                      className="grid grid-cols-1 md:grid-cols-12 gap-space-md items-center px-space-lg py-space-lg hover:bg-surface-container-low/40 transition-colors"
                    >
                      <div className="col-span-3 flex items-center gap-space-sm min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center text-on-surface-variant shrink-0">
                          <MaterialIcon name="storefront" />
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="font-title-md text-title-md text-on-surface truncate">
                            {row.shop_name}
                          </span>
                          <span className="font-label-sm text-on-surface-variant truncate">
                            /order/{row.shop_slug}
                          </span>
                        </div>
                      </div>
                      <div className="col-span-2 font-body-md text-body-md text-on-surface truncate">
                        {row.region}
                      </div>
                      <div className="col-span-3 font-body-md text-body-md text-on-surface-variant truncate">
                        {row.owner_contact}
                      </div>
                      <div className="col-span-2 font-body-md text-body-md text-on-surface-variant tabular-nums">
                        {parseUtcDate(row.created_at).toLocaleDateString(
                          undefined,
                          { month: "short", day: "numeric", year: "numeric" }
                        )}
                      </div>
                      <div className="col-span-2 flex justify-end">
                        <span
                          className={`px-3 py-1 rounded-full font-label-sm text-label-sm inline-flex items-center gap-1 ${
                            approved
                              ? "bg-tertiary-fixed text-on-tertiary-fixed-variant"
                              : "bg-error-container text-on-error-container"
                          }`}
                        >
                          <MaterialIcon
                            name={approved ? "check_circle" : "cancel"}
                            className="text-[14px]"
                          />
                          {approved ? "Approved" : "Rejected"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Toast */}
        {toast && (
          <div className="fixed bottom-6 right-8 z-50 flex items-center gap-space-sm px-space-lg py-space-md rounded-full bg-primary text-on-primary shadow-xl font-label-lg text-label-lg animate-scale-in">
            <MaterialIcon
              name={toast.type === "APPROVED" ? "check_circle" : "cancel"}
              className="text-secondary-container"
            />
            <span>{toast.message}</span>
          </div>
        )}
      </div>
    </AdminLayout>
  );
};
