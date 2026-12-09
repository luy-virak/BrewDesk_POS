import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { DashboardLayout } from "../components/DashboardLayout";
import { MaterialIcon } from "../components/MaterialIcon";
import { useAuth } from "../contexts/AuthContext";
import { api, connectShopWs, formatTableLabel } from "../lib/api";
import { dashboardCache } from "../lib/dashboardCache";
import type { ShopTable, WsEvent } from "../types";

export const TableQRsPage: React.FC = () => {
  const { session, shop, setShop } = useAuth();
  const [tables, setTables] = useState<ShopTable[]>(
    () => dashboardCache.getTables(shop?.id) ?? []
  );
  const [wsConnected, setWsConnected] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "vacant">(
    "all"
  );
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [qrBaseUrl, setQrBaseUrl] = useState<string>(
    () => window.location.origin
  );

  // Add Table / Counter Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newQrType, setNewQrType] = useState<"table" | "counter">("table");
  const [newTableNum, setNewTableNum] = useState("");
  const [newCapacity, setNewCapacity] = useState("4");
  const [newTag, setNewTag] = useState("");
  const [creatingTable, setCreatingTable] = useState(false);
  const [creatingCounterQuick, setCreatingCounterQuick] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Remove Table Confirmation Modal
  const [tableToDelete, setTableToDelete] = useState<ShopTable | null>(null);
  const [deletingTable, setDeletingTable] = useState(false);

  // Geofence & Location Settings Modal
  const [geoModalOpen, setGeoModalOpen] = useState(false);
  const [geoRadius, setGeoRadius] = useState<number>(50);
  const [geoLat, setGeoLat] = useState<string>("");
  const [geoLng, setGeoLng] = useState<string>("");
  const [locatingGps, setLocatingGps] = useState(false);
  const [savingGeo, setSavingGeo] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const qrContainersRef = useRef<Record<number, HTMLDivElement | null>>({});

  const loadTables = useCallback(async () => {
    if (!session) return;
    try {
      const list = await api.listMyTables(session.token);
      setTables(list);
      dashboardCache.setTables(shop?.id, list);
    } catch (err) {
      console.warn("Could not load tables:", err);
    }
  }, [session, shop?.id]);

  useEffect(() => {
    void loadTables();
  }, [loadTables]);

  // Silently swap localhost with the machine's Wi-Fi LAN IP so phones can scan QRs
  useEffect(() => {
    const isLocalOrigin =
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (!isLocalOrigin) {
      setQrBaseUrl(window.location.origin);
      return;
    }

    api
      .getNetworkInfo()
      .then((info) => {
        if (info.lan_ip && info.lan_ip !== "127.0.0.1") {
          const port = window.location.port ? `:${window.location.port}` : "";
          setQrBaseUrl(`${window.location.protocol}//${info.lan_ip}${port}`);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!shop?.shop_slug || !session) return;
    return connectShopWs(shop.shop_slug, {
      onOpen: () => setWsConnected(true),
      onClose: () => setWsConnected(false),
      onMessage: (event) => {
        try {
          const msg = JSON.parse(event.data) as WsEvent<unknown>;
          if (
            msg.type === "NEW_ORDER" ||
            msg.type === "ORDER_UPDATED" ||
            msg.type === "TABLES_UPDATED" ||
            msg.type === "TABLES_UPDATED_ALL" ||
            msg.type === "TABLE_DELETED"
          ) {
            void loadTables();
          }
        } catch {
          // ignore
        }
      },
    });
  }, [shop?.shop_slug, session, loadTables]);

  const filteredTables = useMemo(() => {
    return tables.filter((t) => {
      const isActive = Boolean(t.active_order);
      if (statusFilter === "active" && !isActive) return false;
      if (statusFilter === "vacant" && isActive) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const label = formatTableLabel(t.table_number).toLowerCase();
        const hit =
          label.includes(q) ||
          (t.table_number === 0 && "pay at counter pickup walk-in".includes(q)) ||
          (t.table_number > 0 && String(t.table_number).includes(q)) ||
          (t.location_tag || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [tables, statusFilter, searchQuery]);

  const activeCount = tables.filter((t) => Boolean(t.active_order)).length;
  const vacantCount = tables.length - activeCount;
  const occupancyRate =
    tables.length > 0 ? Math.round((activeCount / tables.length) * 100) : 0;

  const hasCounterQr = useMemo(
    () => tables.some((t) => t.table_number === 0),
    [tables]
  );

  const suggestedNextTableNumber = useMemo(() => {
    const numbered = tables.filter((t) => t.table_number > 0);
    if (numbered.length === 0) return 1;
    return Math.max(...numbered.map((t) => t.table_number)) + 1;
  }, [tables]);

  const buildOrderUrl = (t: ShopTable) => {
    const slug = shop?.shop_slug || "artisan-cafe";
    const base = (qrBaseUrl.trim() || window.location.origin).replace(/\/$/, "");
    return `${base}/order/${slug}?table=${t.table_number}&token=${t.active_token}`;
  };

  const handleCopyLink = async (t: ShopTable) => {
    const url = buildOrderUrl(t);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(t.id);
      setTimeout(() => setCopiedId((c) => (c === t.id ? null : c)), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadQr = (t: ShopTable) => {
    const container = qrContainersRef.current[t.id];
    const canvas = container?.querySelector("canvas");
    if (!canvas) return;
    const dataUrl = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download =
      t.table_number === 0
        ? `${shop?.shop_slug || "cafe"}-counter-qr.png`
        : `${shop?.shop_slug || "cafe"}-table-${t.table_number}-qr.png`;
    a.click();
  };

  const handleRotateToken = async (t: ShopTable) => {
    if (!session) return;
    try {
      const updated = await api.rotateTableToken(session.token, t.id);
      setTables((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
    } catch (err) {
      console.warn("Could not rotate table token:", err);
    }
  };

  const handleRotateAllTokens = async () => {
    if (!session) return;
    try {
      const list = await api.rotateAllTableTokens(session.token);
      setTables(list);
    } catch (err) {
      console.warn("Could not rotate all table tokens:", err);
    }
  };

  const openAddModal = (initialType: "table" | "counter" = "table") => {
    setNewQrType(initialType);
    setNewTableNum("");
    setNewCapacity("4");
    setNewTag(initialType === "counter" ? "Pay at Counter" : "");
    setModalError(null);
    setAddModalOpen(true);
  };

  const handleQuickAddCounter = async () => {
    if (!session || hasCounterQr || creatingCounterQuick) return;
    setCreatingCounterQuick(true);
    try {
      const created = await api.createTable(session.token, {
        table_number: 0,
        zone_name: "Counter",
        seating_capacity: 0,
        location_tag: "Pay at Counter",
      });
      setTables((prev) => {
        const next = [
          ...prev.filter((x) => x.id !== created.id),
          created,
        ].sort((a, b) => a.table_number - b.table_number);
        dashboardCache.setTables(shop?.id, next);
        return next;
      });
    } catch (err) {
      console.warn("Could not create counter QR:", err);
    } finally {
      setCreatingCounterQuick(false);
    }
  };

  const handleCreateTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;

    const isCounter = newQrType === "counter";
    const parsedNum = isCounter
      ? 0
      : parseInt(newTableNum.replace(/\D/g, ""), 10);

    if (!isCounter && (!Number.isFinite(parsedNum) || parsedNum < 1)) {
      setModalError("Please enter a valid positive table number.");
      return;
    }
    setCreatingTable(true);
    setModalError(null);
    try {
      const created = await api.createTable(session.token, {
        table_number: parsedNum,
        zone_name: isCounter ? "Counter" : "Main Dining",
        seating_capacity: isCounter
          ? 0
          : Math.max(1, parseInt(newCapacity, 10) || 4),
        location_tag:
          newTag.trim() || (isCounter ? "Pay at Counter" : ""),
      });
      setTables((prev) => {
        const next = [
          ...prev.filter((x) => x.id !== created.id),
          created,
        ].sort((a, b) => a.table_number - b.table_number);
        dashboardCache.setTables(shop?.id, next);
        return next;
      });
      setAddModalOpen(false);
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : "Could not add QR code."
      );
    } finally {
      setCreatingTable(false);
    }
  };

  const handleConfirmDeleteTable = async () => {
    if (!session || !tableToDelete) return;
    setDeletingTable(true);
    try {
      await api.deleteTable(session.token, tableToDelete.id);
      setTables((prev) => prev.filter((x) => x.id !== tableToDelete.id));
      setTableToDelete(null);
    } catch (err) {
      console.warn("Could not delete table:", err);
    } finally {
      setDeletingTable(false);
    }
  };

  const openGeofenceModal = () => {
    setGeoRadius(shop?.geofence_radius_m || 50);
    setGeoLat(
      shop?.latitude !== null && shop?.latitude !== undefined
        ? String(shop.latitude)
        : ""
    );
    setGeoLng(
      shop?.longitude !== null && shop?.longitude !== undefined
        ? String(shop.longitude)
        : ""
    );
    setGeoError(null);
    setGeoModalOpen(true);
  };

  const handlePinCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGeoError("Geolocation is not supported in this browser.");
      return;
    }
    setLocatingGps(true);
    setGeoError(null);
    const onSuccess = (pos: GeolocationPosition) => {
      setGeoLat(pos.coords.latitude.toFixed(6));
      setGeoLng(pos.coords.longitude.toFixed(6));
      setLocatingGps(false);
    };
    navigator.geolocation.getCurrentPosition(
      onSuccess,
      () => {
        navigator.geolocation.getCurrentPosition(
          onSuccess,
          () => {
            setLocatingGps(false);
            setGeoError(
              "Could not detect GPS automatically. You can type coordinates manually."
            );
          },
          { enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 }
        );
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 60000 }
    );
  };

  const handleSaveGeofence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    const trimmedLat = geoLat.trim();
    const trimmedLng = geoLng.trim();
    let parsedLat: number | null = null;
    let parsedLng: number | null = null;
    if (trimmedLat || trimmedLng) {
      parsedLat = parseFloat(trimmedLat);
      parsedLng = parseFloat(trimmedLng);
      if (
        !Number.isFinite(parsedLat) ||
        !Number.isFinite(parsedLng) ||
        parsedLat < -90 ||
        parsedLat > 90 ||
        parsedLng < -180 ||
        parsedLng > 180
      ) {
        setGeoError("Please enter valid latitude (-90..90) and longitude (-180..180).");
        return;
      }
    }
    setSavingGeo(true);
    setGeoError(null);
    try {
      const updated = await api.updateMyShop(session.token, {
        geofence_radius_m: Math.min(500, Math.max(15, Math.round(geoRadius))),
        latitude: parsedLat,
        longitude: parsedLng,
      });
      setShop(updated);
      setGeoModalOpen(false);
    } catch (err) {
      setGeoError(
        err instanceof Error ? err.message : "Could not save geofence settings."
      );
    } finally {
      setSavingGeo(false);
    }
  };

  return (
    <DashboardLayout wsConnected={wsConnected}>
      <div className="flex flex-col w-full pb-16 pt-space-lg">
        {/* Top Command & Action Bar */}
        <div className="w-full flex flex-col xl:flex-row xl:items-end justify-between gap-space-lg mb-space-xl">
          <div>
            <h1 className="font-headline-lg text-headline-lg text-primary tracking-tight">
              Table QR Codes &amp; Floor Status
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant mt-1 max-w-2xl">
              Generate, monitor, rotate, and print anti-prank QR codes mapped to
              your café tables and geofence.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-space-sm self-start xl:self-auto no-print">
            <button
              type="button"
              onClick={handleRotateAllTokens}
              className="flex items-center gap-2 px-space-md py-2.5 rounded-full bg-surface-container-lowest text-primary shadow-sm hover:bg-surface-container-high transition-all active:scale-[0.98]"
            >
              <MaterialIcon
                name="refresh"
                className="text-[19px] text-secondary"
              />
              <span className="font-label-lg text-label-lg">
                Rotate All Tokens
              </span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-2 px-space-md py-2.5 rounded-full bg-surface-container-lowest text-primary shadow-sm hover:bg-surface-container-high transition-all active:scale-[0.98]"
            >
              <MaterialIcon name="print" className="text-[19px] text-primary" />
              <span className="font-label-lg text-label-lg">Print All QRs</span>
            </button>
            {!hasCounterQr && (
              <button
                type="button"
                disabled={creatingCounterQuick}
                onClick={() => void handleQuickAddCounter()}
                className="flex items-center gap-2 px-space-md py-2.5 rounded-full bg-secondary-fixed text-on-secondary-fixed shadow-sm hover:bg-secondary-container hover:text-on-secondary-container transition-all active:scale-[0.98] disabled:opacity-60"
              >
                <MaterialIcon name="point_of_sale" className="text-[19px]" />
                <span className="font-label-lg text-label-lg font-semibold">
                  {creatingCounterQuick ? "Adding..." : "Add Counter QR"}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => openAddModal("table")}
              className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary-container text-on-primary shadow-md hover:bg-primary transition-all active:scale-[0.98]"
            >
              <MaterialIcon name="add" className="text-[20px]" />
              <span className="font-label-lg text-label-lg font-bold">
                Add New Table
              </span>
            </button>
          </div>
        </div>

        {/* KPI Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md mb-space-lg">
          <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex items-center justify-between">
            <div>
              <p className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                Total Registered
              </p>
              <p className="font-headline-md text-headline-md text-primary mt-0.5 tabular-nums">
                {tables.length} {tables.length === 1 ? "Table" : "Tables"}
              </p>
              <span className="font-label-sm text-label-sm text-secondary font-medium">
                Active QR Codes
              </span>
            </div>
            <div className="w-12 h-12 rounded-full bg-secondary-fixed/50 flex items-center justify-center text-on-secondary-container">
              <MaterialIcon name="table_restaurant" className="text-[24px]" />
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex items-center justify-between">
            <div>
              <p className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                Currently Active
              </p>
              <p className="font-headline-md text-headline-md text-tertiary-container mt-0.5 flex items-baseline gap-2 tabular-nums">
                {activeCount}{" "}
                <span className="font-body-md text-body-md text-on-surface-variant font-normal">
                  Occupied
                </span>
              </p>
              <span className="font-label-sm text-label-sm text-on-tertiary-container font-medium flex items-center gap-1 tabular-nums">
                <span className="w-1.5 h-1.5 rounded-full bg-on-tertiary-container" />
                {occupancyRate}% Occupancy
              </span>
            </div>
            <div className="w-12 h-12 rounded-full bg-tertiary-fixed/40 flex items-center justify-center text-on-tertiary-container">
              <MaterialIcon name="room_service" className="text-[24px]" />
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex items-center justify-between">
            <div>
              <p className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                Vacant &amp; Clean
              </p>
              <p className="font-headline-md text-headline-md text-primary mt-0.5 tabular-nums">
                {vacantCount} {vacantCount === 1 ? "Table" : "Tables"}
              </p>
              <span className="font-label-sm text-label-sm text-outline font-medium">
                Ready for walk-ins
              </span>
            </div>
            <div className="w-12 h-12 rounded-full bg-surface-container-high flex items-center justify-center text-on-surface-variant">
              <MaterialIcon name="chair" className="text-[24px]" />
            </div>
          </div>

          <button
            type="button"
            onClick={openGeofenceModal}
            className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm hover:shadow-md transition-all flex items-center justify-between text-left group cursor-pointer active:scale-[0.99]"
            title="Click to configure geofence & café GPS location"
          >
            <div>
              <p className="font-label-sm text-label-sm text-on-surface-variant uppercase flex items-center gap-1.5">
                <span>Code Security</span>
                <span className="text-[11px] normal-case font-semibold text-secondary group-hover:underline">
                  Edit
                </span>
              </p>
              <p className="font-headline-md text-headline-md text-secondary mt-0.5 tabular-nums">
                {shop?.geofence_radius_m || 50}m Geofence
              </p>
              <span className="font-label-sm text-label-sm text-on-secondary-container font-medium">
                Max 2 Unpaid / Device
              </span>
            </div>
            <div className="w-12 h-12 rounded-full bg-secondary-fixed group-hover:bg-secondary-container flex items-center justify-center text-on-secondary-container transition-colors">
              <MaterialIcon name="tune" className="text-[22px]" />
            </div>
          </button>
        </div>

        {/* Filter & Search Toolbar */}
        <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm mb-space-xl flex flex-col sm:flex-row items-center justify-between gap-space-md no-print">
          <div className="relative w-full sm:w-80">
            <MaterialIcon
              name="search"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[20px]"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search table number or location..."
              className="w-full bg-surface-container-low text-on-surface placeholder:text-outline pl-10 pr-4 py-2 rounded-lg font-body-md text-body-md focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary-container transition-all"
            />
          </div>

          <div className="flex items-center bg-surface-container-low p-1 rounded-full self-start sm:self-auto">
            {(
              [
                { id: "all", label: `All (${tables.length})` },
                { id: "active", label: "Active Only" },
                { id: "vacant", label: "Vacant Only" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-3.5 py-1 rounded-full font-label-sm text-label-sm transition-all tabular-nums ${
                  statusFilter === opt.id
                    ? "bg-surface-container-lowest text-primary shadow-sm font-bold"
                    : "text-on-surface-variant hover:text-primary"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Table QR Cards Grid */}
        {filteredTables.length === 0 ? (
          <div className="bg-surface-container-lowest rounded-xl p-10 text-center shadow-sm space-y-3">
            <MaterialIcon
              name="qr_code_2"
              className="text-[40px] text-outline"
            />
            <p className="font-title-md text-title-md text-primary">
              No tables found
            </p>
            <p className="font-body-md text-body-md text-on-surface-variant">
              Click &ldquo;Add New Table&rdquo; to generate a scannable table QR
              code.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-space-lg">
            {filteredTables.map((t) => {
              const activeOrd = t.active_order;
              const isUnpaid = activeOrd?.payment_status === "UNPAID";
              const orderUrl = buildOrderUrl(t);

              return (
                <div
                  key={t.id}
                  className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow relative overflow-hidden group break-inside-avoid"
                >
                  <div
                    className={`absolute top-0 left-0 right-0 h-1 ${
                      isUnpaid
                        ? "bg-secondary-container"
                        : activeOrd
                        ? "bg-tertiary-fixed-dim"
                        : "bg-surface-variant"
                    }`}
                  />

                  <div>
                    <div className="flex items-start justify-between gap-2 mb-space-sm">
                      <div className="min-w-0">
                        <span className="font-headline-sm text-headline-sm text-primary tracking-tight tabular-nums flex items-center gap-1.5">
                          {t.table_number === 0 && (
                            <MaterialIcon
                              name="point_of_sale"
                              className="text-[20px] text-secondary shrink-0"
                            />
                          )}
                          <span className="truncate">
                            {t.table_number === 0
                              ? "Counter Order"
                              : `Table ${t.table_number}`}
                          </span>
                        </span>
                        {(t.location_tag || t.table_number === 0) && (
                          <p className="font-label-sm text-[11px] text-on-surface-variant truncate">
                            {t.location_tag || "Pay at Counter"}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isUnpaid ? (
                          <span className="px-2.5 py-1 rounded-full bg-secondary-fixed text-on-secondary-fixed-variant font-label-sm text-label-sm flex items-center gap-1 font-semibold">
                            <span className="w-1.5 h-1.5 rounded-full bg-secondary" />
                            Unpaid
                          </span>
                        ) : activeOrd ? (
                          <span className="px-2.5 py-1 rounded-full bg-tertiary-fixed/40 text-on-tertiary-container font-label-sm text-label-sm flex items-center gap-1 font-semibold">
                            <span className="w-1.5 h-1.5 rounded-full bg-on-tertiary-container animate-pulse" />
                            Active
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-variant font-label-sm text-label-sm flex items-center gap-1 font-medium">
                            <span className="w-1.5 h-1.5 rounded-full bg-outline" />
                            Vacant
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Active Order Brief */}
                    <div className="p-space-sm rounded-lg bg-surface-container-low mb-space-md min-h-[72px] flex flex-col justify-center">
                      {activeOrd ? (
                        <>
                          <div className="flex items-center justify-between text-secondary font-label-sm text-label-sm font-semibold mb-1">
                            <span className="flex items-center gap-1 tabular-nums">
                              <MaterialIcon
                                name="receipt_long"
                                className="text-[16px]"
                              />
                              Order #{activeOrd.id}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-surface-container text-on-surface-variant text-[11px]">
                              {activeOrd.order_status}
                            </span>
                          </div>
                          <p className="font-body-md text-body-md text-on-surface font-medium truncate">
                            {activeOrd.items_summary}
                          </p>
                          <div className="flex items-center justify-between mt-1 font-label-sm text-label-sm tabular-nums">
                            <span className="text-on-surface-variant">
                              {t.table_number === 0
                                ? "Walk-in Counter"
                                : `${t.seating_capacity} Seats`}
                            </span>
                            <span
                              className={`font-bold ${
                                isUnpaid ? "text-error" : "text-primary"
                              }`}
                            >
                              ${activeOrd.total_amount.toFixed(2)} •{" "}
                              {activeOrd.payment_status}
                            </span>
                          </div>
                        </>
                      ) : (
                        <>
                          <p className="font-body-md text-body-md text-on-surface-variant italic">
                            No active order ticket
                          </p>
                          <div className="flex items-center justify-between mt-1 text-outline font-label-sm text-label-sm tabular-nums">
                            <span>
                              {t.table_number === 0
                                ? "Walk-in Counter"
                                : `${t.seating_capacity} Seats`}
                            </span>
                            <span>Token: {t.active_token}</span>
                          </div>
                        </>
                      )}
                    </div>

                    {/* QR Display */}
                    <div className="bg-surface p-4 rounded-xl flex flex-col items-center justify-center text-center shadow-inner relative">
                      <div
                        ref={(el) => {
                          qrContainersRef.current[t.id] = el;
                        }}
                        className="w-36 h-36 bg-surface-container-lowest p-2.5 rounded-lg shadow-sm flex items-center justify-center relative"
                      >
                        <QRCodeCanvas
                          value={orderUrl}
                          size={124}
                          bgColor="#ffffff"
                          fgColor="#130803"
                          level="M"
                        />
                        <div className="absolute inset-0 m-auto w-7 h-7 rounded-full bg-primary flex items-center justify-center shadow-md pointer-events-none">
                          <MaterialIcon
                            name="coffee"
                            className="text-on-primary text-[15px]"
                          />
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center gap-1.5 text-on-surface-variant font-label-sm text-label-sm max-w-full">
                        <a
                          href={orderUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="truncate hover:text-primary underline decoration-outline-variant"
                        >
                          {t.table_number === 0
                            ? "Counter Menu Link"
                            : `Table ${t.table_number} Menu Link`}
                        </a>
                        <button
                          type="button"
                          onClick={() => handleCopyLink(t)}
                          className="text-outline hover:text-primary transition-colors shrink-0"
                          title="Copy Link"
                        >
                          <MaterialIcon
                            name={copiedId === t.id ? "done" : "content_copy"}
                            className={`text-[16px] ${
                              copiedId === t.id
                                ? "text-on-tertiary-container"
                                : ""
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Card Action Buttons */}
                  <div className="mt-space-md pt-3 flex items-center justify-between gap-1.5 no-print">
                    <button
                      type="button"
                      onClick={() => handleDownloadQr(t)}
                      className="flex-1 flex items-center justify-center gap-1 py-2 px-2 rounded-full bg-surface-container-low text-primary hover:bg-surface-container font-label-sm text-label-sm font-semibold transition-all"
                    >
                      <MaterialIcon name="download" className="text-[16px]" />
                      <span>Save</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="flex-1 flex items-center justify-center gap-1 py-2 px-2 rounded-full bg-primary-container text-on-primary hover:bg-primary font-label-sm text-label-sm font-semibold transition-all"
                    >
                      <MaterialIcon name="print" className="text-[16px]" />
                      <span>Print</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRotateToken(t)}
                      title="Rotate QR Security Token"
                      className="w-9 h-9 flex items-center justify-center rounded-full bg-secondary-fixed/60 hover:bg-secondary-container text-on-secondary-fixed transition-colors shrink-0"
                    >
                      <MaterialIcon name="refresh" className="text-[18px]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTableToDelete(t)}
                      title={
                        t.table_number === 0
                          ? "Remove Counter QR"
                          : `Remove Table ${t.table_number}`
                      }
                      className="w-9 h-9 flex items-center justify-center rounded-full bg-error-container/60 hover:bg-error-container text-on-error-container transition-colors shrink-0"
                    >
                      <MaterialIcon name="delete" className="text-[18px]" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Table Modal */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-[60] bg-primary/45 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setAddModalOpen(false)}
        >
          <div
            className="bg-surface-container-lowest rounded-2xl max-w-md w-full p-space-lg shadow-xl relative animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-space-md">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-primary-container flex items-center justify-center text-on-primary">
                  <MaterialIcon name="add_business" className="text-[18px]" />
                </div>
                <h3 className="font-headline-sm text-headline-sm text-primary">
                  Add New Table
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface-container text-on-surface-variant"
              >
                <MaterialIcon name="close" />
              </button>
            </div>

            {modalError && (
              <div className="mb-3 p-2.5 rounded-lg bg-error-container text-on-error-container text-xs font-semibold">
                {modalError}
              </div>
            )}

            <form className="space-y-space-md" onSubmit={handleCreateTable}>
              {!hasCounterQr && (
                <div className="grid grid-cols-2 gap-1.5 bg-surface-container-low p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setNewQrType("table");
                      setNewTag("");
                      setModalError(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-lg font-label-sm text-label-sm font-semibold transition-all ${
                      newQrType === "table"
                        ? "bg-surface-container-lowest text-primary shadow-sm"
                        : "text-on-surface-variant hover:text-primary"
                    }`}
                  >
                    <MaterialIcon
                      name="table_restaurant"
                      className="text-[17px]"
                    />
                    <span>Table QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewQrType("counter");
                      setNewTag("Pay at Counter");
                      setModalError(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-lg font-label-sm text-label-sm font-semibold transition-all ${
                      newQrType === "counter"
                        ? "bg-surface-container-lowest text-primary shadow-sm"
                        : "text-on-surface-variant hover:text-primary"
                    }`}
                  >
                    <MaterialIcon
                      name="point_of_sale"
                      className="text-[17px]"
                    />
                    <span>Pay at Counter</span>
                  </button>
                </div>
              )}

              {newQrType === "table" ? (
                <div className="grid grid-cols-2 gap-space-sm">
                  <div>
                    <label className="block font-label-sm text-label-sm text-on-surface-variant uppercase mb-1">
                      Table Number *
                    </label>
                    <input
                      required
                      autoFocus
                      type="number"
                      min="1"
                      value={newTableNum}
                      onChange={(e) => setNewTableNum(e.target.value)}
                      placeholder={`e.g. ${suggestedNextTableNumber}`}
                      className="w-full bg-surface-container-low px-3 py-2.5 rounded-lg font-body-md text-body-md text-on-surface placeholder:text-on-surface/30 focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary-container transition-all duration-200 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-label-sm text-label-sm text-on-surface-variant uppercase mb-1">
                      Seating Capacity
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={newCapacity}
                      onChange={(e) => setNewCapacity(e.target.value)}
                      placeholder="e.g. 4"
                      className="w-full bg-surface-container-low px-3 py-2.5 rounded-lg font-body-md text-body-md text-on-surface placeholder:text-on-surface/30 focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary-container transition-all duration-200 tabular-nums"
                    />
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-secondary-fixed/40 text-on-secondary-fixed flex items-start gap-2.5">
                  <MaterialIcon
                    name="point_of_sale"
                    className="text-[20px] shrink-0 mt-0.5"
                  />
                  <p className="font-body-md text-xs leading-relaxed">
                    Walk-in customers scan this QR right at your counter to
                    browse the menu and place orders without needing a table
                    number.
                  </p>
                </div>
              )}

              <div>
                <label className="block font-label-sm text-label-sm text-on-surface-variant uppercase mb-1">
                  Location Tag (Optional)
                </label>
                <input
                  type="text"
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  placeholder={
                    newQrType === "counter"
                      ? "e.g. Main Counter, Pickup Desk"
                      : "e.g. Sunny Window, High Top"
                  }
                  className="w-full bg-surface-container-low px-3 py-2.5 rounded-lg font-body-md text-body-md text-on-surface placeholder:text-on-surface/30 focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary-container transition-all duration-200"
                />
              </div>

              <div className="mt-space-lg flex items-center justify-end gap-space-sm pt-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 rounded-full font-label-lg text-label-lg text-on-surface-variant hover:bg-surface-container transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingTable}
                  className="px-5 py-2 rounded-full bg-primary-container text-on-primary font-label-lg text-label-lg font-bold hover:bg-primary shadow-sm active:scale-[0.98] transition-all disabled:opacity-60"
                >
                  {creatingTable
                    ? "Generating..."
                    : newQrType === "counter"
                    ? "Generate Counter QR"
                    : "Generate & Save Table"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Remove Table Confirmation Modal */}
      {tableToDelete && (
        <div
          className="fixed inset-0 z-[60] bg-primary/45 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => {
            if (!deletingTable) setTableToDelete(null);
          }}
        >
          <div
            className="bg-surface-container-lowest rounded-2xl max-w-sm w-full p-6 shadow-2xl animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center text-center">
              <div className="w-12 h-12 rounded-full bg-error-container text-on-error-container flex items-center justify-center mb-3">
                <MaterialIcon name="delete" className="text-[22px]" />
              </div>
              <h3 className="font-headline-sm text-headline-sm text-primary">
                {tableToDelete.table_number === 0
                  ? "Remove Counter QR?"
                  : `Remove Table ${tableToDelete.table_number}?`}
              </h3>
              <p className="font-body-md text-body-md text-on-surface-variant mt-1.5">
                {tableToDelete.table_number === 0
                  ? "This will remove the Counter QR and deactivate its QR code."
                  : `This will delete Table ${tableToDelete.table_number} and deactivate its QR code.`}
              </p>
            </div>
            <div className="mt-6 flex items-center gap-2.5">
              <button
                type="button"
                disabled={deletingTable}
                onClick={() => setTableToDelete(null)}
                className="flex-1 py-2.5 px-4 rounded-full bg-surface-container-low hover:bg-surface-container text-primary font-label-lg text-label-lg transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingTable}
                onClick={() => void handleConfirmDeleteTable()}
                className="flex-1 py-2.5 px-4 rounded-full bg-error hover:opacity-90 text-on-error font-label-lg text-label-lg shadow-sm transition-all disabled:opacity-60"
              >
                {deletingTable ? "Removing..." : "Remove Table"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Geofence & Café GPS Settings Modal */}
      {geoModalOpen && (
        <div
          className="fixed inset-0 z-[60] bg-primary/45 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => {
            if (!savingGeo) setGeoModalOpen(false);
          }}
        >
          <div
            className="bg-surface-container-lowest rounded-2xl max-w-md w-full p-space-lg shadow-2xl animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-space-md">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-secondary-fixed text-on-secondary-fixed flex items-center justify-center">
                  <MaterialIcon name="my_location" className="text-[20px]" />
                </div>
                <div>
                  <h3 className="font-headline-sm text-headline-sm text-primary leading-tight">
                    Geofence &amp; Location
                  </h3>
                  <p className="font-label-sm text-xs text-on-surface-variant">
                    Control ordering perimeter around your café
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGeoModalOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface-container text-on-surface-variant"
              >
                <MaterialIcon name="close" />
              </button>
            </div>

            {geoError && (
              <div className="mb-3 p-2.5 rounded-lg bg-error-container text-on-error-container text-xs font-semibold">
                {geoError}
              </div>
            )}

            <form className="space-y-4" onSubmit={handleSaveGeofence}>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                    Geofence Radius
                  </label>
                  <span className="font-title-md text-sm font-bold text-secondary tabular-nums">
                    {geoRadius} meters
                  </span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={500}
                  step={5}
                  value={geoRadius}
                  onChange={(e) => setGeoRadius(Number(e.target.value))}
                  className="w-full accent-secondary-container cursor-pointer"
                />
                <div className="flex items-center gap-1.5 mt-2">
                  {[25, 50, 100, 250, 500].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setGeoRadius(preset)}
                      className={`flex-1 py-1 rounded-full text-xs font-semibold transition-all tabular-nums ${
                        geoRadius === preset
                          ? "bg-primary-container text-on-primary shadow-sm"
                          : "bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
                      }`}
                    >
                      {preset}m
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-surface-container space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                    Café GPS Coordinates
                  </label>
                  <button
                    type="button"
                    disabled={locatingGps}
                    onClick={handlePinCurrentLocation}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-secondary-fixed/70 hover:bg-secondary-fixed text-on-secondary-fixed text-xs font-semibold transition-colors disabled:opacity-60"
                  >
                    <MaterialIcon
                      name={locatingGps ? "sync" : "my_location"}
                      className={`text-[15px] ${locatingGps ? "animate-spin" : ""}`}
                    />
                    <span>{locatingGps ? "Detecting..." : "Use Current GPS"}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={geoLat}
                    onChange={(e) => setGeoLat(e.target.value)}
                    placeholder="Latitude (e.g. 11.5564)"
                    className="w-full bg-surface-container-low px-3 py-2 rounded-lg text-sm text-on-surface placeholder:text-on-surface/30 outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary-container transition-all tabular-nums"
                  />
                  <input
                    type="text"
                    value={geoLng}
                    onChange={(e) => setGeoLng(e.target.value)}
                    placeholder="Longitude (e.g. 104.9282)"
                    className="w-full bg-surface-container-low px-3 py-2 rounded-lg text-sm text-on-surface placeholder:text-on-surface/30 outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary-container transition-all tabular-nums"
                  />
                </div>

                {(geoLat || geoLng) && (
                  <button
                    type="button"
                    onClick={() => {
                      setGeoLat("");
                      setGeoLng("");
                    }}
                    className="text-xs text-on-surface-variant hover:text-error font-medium transition-colors"
                  >
                    Clear GPS pin (disable distance restriction)
                  </button>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3">
                <button
                  type="button"
                  disabled={savingGeo}
                  onClick={() => setGeoModalOpen(false)}
                  className="px-4 py-2 rounded-full font-label-lg text-label-lg text-on-surface-variant hover:bg-surface-container transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingGeo}
                  className="px-5 py-2 rounded-full bg-primary-container hover:bg-primary text-on-primary font-label-lg text-label-lg font-bold shadow-sm active:scale-[0.98] transition-all disabled:opacity-60"
                >
                  {savingGeo ? "Saving..." : "Save Settings"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
};
