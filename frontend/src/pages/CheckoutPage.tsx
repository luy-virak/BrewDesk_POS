import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { MaterialIcon } from "../components/MaterialIcon";
import { useCart } from "../contexts/CartContext";
import {
  api,
  ApiError,
  connectShopWs,
  formatTableLabel,
  getOrCreateDeviceId,
  resolveMediaUrl,
} from "../lib/api";
import type { Order, Shop, WsEvent } from "../types";

export const CheckoutPage: React.FC = () => {
  const { shopSlug = "the-roastery-room" } = useParams<{ shopSlug: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    getCart,
    updateItemQty,
    clearCart,
    getLastOrderId,
    setLastOrderId,
  } = useCart();

  const tableNumber = Number(searchParams.get("table") || 4);
  const dailyToken = searchParams.get("token") || "";

  const [shop, setShop] = useState<Shop | null>(null);
  const [trackedOrder, setTrackedOrder] = useState<Order | null>(null);
  const [activeTableOrders, setActiveTableOrders] = useState<Order[]>([]);

  const [gpsStatus, setGpsStatus] = useState<
    "checking" | "verified" | "denied"
  >("checking");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState<string>(() => {
    try {
      return localStorage.getItem("brewdesk_customer_name") || "";
    } catch {
      return "";
    }
  });

  const cart = getCart(shopSlug, tableNumber);
  const totalItems = cart.reduce((acc, c) => acc + c.quantity, 0);
  const subtotal = cart.reduce(
    (acc, c) => acc + c.menuItem.price * c.quantity,
    0
  );

  const menuUrl = `/order/${encodeURIComponent(
    shopSlug
  )}?table=${tableNumber}&token=${encodeURIComponent(dailyToken)}`;

  useEffect(() => {
    api
      .getPublicMenu(shopSlug, tableNumber, dailyToken)
      .then((data) => {
        setShop(data.shop);
        setActiveTableOrders(data.active_table_orders);

        const lastId = getLastOrderId(shopSlug, tableNumber);
        const match =
          data.active_table_orders.find((o) => o.id === lastId) ||
          data.active_table_orders[0] ||
          null;
        if (match) {
          setTrackedOrder(match);
        } else if (lastId) {
          api
            .getPublicOrder(shopSlug, lastId)
            .then((o) => setTrackedOrder(o))
            .catch(() => undefined);
        }
      })
      .catch((err) => {
        if (err instanceof ApiError) {
          setErrorMsg(err.message);
        }
      });
  }, [shopSlug, tableNumber, dailyToken]);

  const requestBrowserCoords = (
    onSuccess: (coords: { lat: number; lng: number }) => void,
    onFallback: () => void
  ) => {
    if (!navigator.geolocation || !window.isSecureContext) {
      onFallback();
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        onSuccess({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => {
        // Retry with low-accuracy network/Wi-Fi location (works on laptops & indoors)
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            onSuccess({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
          () => onFallback(),
          { enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 }
        );
      },
      { enableHighAccuracy: true, timeout: 4000, maximumAge: 60000 }
    );
  };

  // Capture HTML5 Geolocation for Haversine anti-prank geofence check (with graceful fallback)
  useEffect(() => {
    requestBrowserCoords(
      (next) => {
        setCoords(next);
        setGpsStatus("verified");
      },
      () => {
        setGpsStatus("denied");
      }
    );
  }, []);

  // Real-time WebSocket tracking for the live 3-step order card
  useEffect(() => {
    if (!shopSlug) return;
    return connectShopWs(shopSlug, {
      onMessage: (event) => {
        try {
          const msg = JSON.parse(event.data) as WsEvent<unknown>;
          if (msg.type === "SHOP_UPDATED") {
            setShop(msg.payload as Shop);
          } else if (msg.type === "ORDER_UPDATED" || msg.type === "NEW_ORDER") {
            const updated = msg.payload as Order;
            const myDeviceId = getOrCreateDeviceId();
            if (
              updated.table_number === tableNumber &&
              updated.customer_device_id === myDeviceId
            ) {
              setTrackedOrder((curr) =>
                !curr || curr.id === updated.id ? updated : curr
              );
              setActiveTableOrders((prev) => {
                const rest = prev.filter((o) => o.id !== updated.id);
                return updated.order_status === "CANCELLED"
                  ? rest
                  : [updated, ...rest];
              });
            }
          }
        } catch {
          // ignore
        }
      },
    });
  }, [shopSlug, tableNumber]);

  const handlePlaceOrder = async (overrideCoords?: { lat: number; lng: number }) => {
    if (cart.length === 0) return;
    setErrorMsg(null);
    setSubmitting(true);

    const activeCoords = overrideCoords || coords;

    try {
      const trimmedName = customerName.trim();
      if (trimmedName) {
        try {
          localStorage.setItem("brewdesk_customer_name", trimmedName);
        } catch {
          // ignore storage errors
        }
      }
      const order = await api.placePublicOrder(shopSlug, {
        table_number: tableNumber,
        token: dailyToken,
        latitude: activeCoords?.lat ?? null,
        longitude: activeCoords?.lng ?? null,
        customer_name: trimmedName || undefined,
        items: cart.map((c) => ({
          menu_item_id: c.menuItem.id,
          quantity: c.quantity,
          sugar_selection: c.sugarSelection,
          ice_level: c.iceLevel,
          special_note: c.specialNote,
        })),
      });
      clearCart(shopSlug, tableNumber);
      setLastOrderId(shopSlug, tableNumber, order.id);
      setTrackedOrder(order);
      setActiveTableOrders((prev) => [
        order,
        ...prev.filter((o) => o.id !== order.id),
      ]);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg("Unable to submit order. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryLocationAndOrder = () => {
    setErrorMsg(null);
    setGpsStatus("checking");
    requestBrowserCoords(
      (next) => {
        setCoords(next);
        setGpsStatus("verified");
        void handlePlaceOrder(next);
      },
      () => {
        setGpsStatus("denied");
        void handlePlaceOrder();
      }
    );
  };

  const stepIndex = !trackedOrder
    ? 0
    : trackedOrder.order_status === "READY" ||
      trackedOrder.order_status === "COMPLETED"
    ? 3
    : trackedOrder.order_status === "PREPARING"
    ? 2
    : 1;

  const logoSrc = resolveMediaUrl(shop?.logo_url);

  return (
    <div className="min-h-screen bg-surface text-on-surface font-body-md flex flex-col items-center">
      {/* Header */}
      <header className="fixed top-0 w-full z-40 bg-surface/85 backdrop-blur-xl pt-safe shadow-[0_1px_8px_rgba(0,0,0,0.04)] flex justify-center">
        <div className="h-16 w-full max-w-md px-margin flex items-center justify-between">
          <div className="flex items-center gap-space-sm min-w-0">
            <button
              type="button"
              onClick={() => navigate(menuUrl)}
              className="w-11 h-11 flex items-center justify-center text-on-surface hover:text-primary transition-colors -ml-2"
              aria-label="Back to Menu"
            >
              <MaterialIcon name="arrow_back_ios_new" className="text-[20px]" />
            </button>
            {logoSrc && (
              <img
                src={logoSrc}
                alt={shop?.shop_name || "Café"}
                className="h-8 w-8 rounded-full object-cover shrink-0"
              />
            )}
            <h1 className="font-title-md text-title-md text-on-surface truncate">
              Checkout &amp; Pay at Counter
            </h1>
          </div>
          <span className="px-3 py-1 rounded-full bg-primary-container text-on-primary font-label-sm text-label-sm shrink-0 tabular-nums">
            {formatTableLabel(tableNumber)}
          </span>
        </div>
      </header>

      <main className="w-full max-w-md flex-1 px-margin pt-20 pb-12 flex flex-col gap-space-md">
        {/* Section Header */}
        <div className="flex items-center justify-between pt-space-xs">
          <div className="flex items-center gap-space-sm">
            <MaterialIcon
              name="restaurant"
              filled
              className="text-secondary text-[20px]"
            />
            <h2 className="font-headline-sm text-headline-sm text-on-surface">
              Order Summary • {formatTableLabel(tableNumber)}
            </h2>
          </div>
          <span className="px-space-sm py-space-xs rounded-full bg-surface-container-high text-on-surface-variant font-label-sm text-label-sm tabular-nums">
            {totalItems} {totalItems === 1 ? "Item" : "Items"}
          </span>
        </div>

        {/* Cart Items */}
        {cart.length > 0 ? (
          <>
            <div className="flex flex-col gap-space-sm">
              {cart.map((c) => {
                const isPackets = c.sugarSelection
                  .toLowerCase()
                  .includes("packet");
                return (
                  <div
                    key={c.cartKey}
                    className="w-full bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex items-center gap-space-md"
                  >
                    <img
                      src={resolveMediaUrl(c.menuItem.image_url)}
                      alt={c.menuItem.name}
                      className="w-16 h-16 rounded-lg object-cover shrink-0 bg-surface-container"
                    />
                    <div className="flex flex-col flex-1 min-w-0 gap-space-xs">
                      <div className="flex items-start justify-between gap-space-sm">
                        <p className="font-title-md text-title-md text-on-surface truncate">
                          {c.quantity}× {c.menuItem.name}
                        </p>
                        <span className="font-title-md text-title-md text-on-surface shrink-0 tabular-nums">
                          ${(c.menuItem.price * c.quantity).toFixed(2)}
                        </span>
                      </div>
                      <p className="font-body-md text-body-md text-on-surface-variant truncate">
                        {c.iceLevel}
                        {c.specialNote ? ` • ${c.specialNote}` : ""}
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-space-xs">
                        {c.sugarSelection !== "None" ? (
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-label-sm text-label-sm ${
                              isPackets
                                ? "bg-surface-container-high text-on-surface-variant"
                                : "bg-secondary-fixed text-on-secondary-fixed-variant"
                            }`}
                          >
                            <MaterialIcon
                              name={isPackets ? "grain" : "water_drop"}
                              filled={!isPackets}
                              className="text-[14px]"
                            />
                            {isPackets
                              ? c.sugarSelection
                              : `${c.sugarSelection} Sugar`}
                          </span>
                        ) : (
                          <span />
                        )}

                        <div className="flex items-center gap-1 bg-surface-container-low rounded-full px-1.5 py-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateItemQty(
                                shopSlug,
                                tableNumber,
                                c.cartKey,
                                -1
                              )
                            }
                            className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-surface-container"
                            aria-label="Decrease quantity"
                          >
                            <MaterialIcon name="remove" className="text-[16px]" />
                          </button>
                          <span className="w-5 text-center font-label-sm text-label-sm tabular-nums">
                            {c.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateItemQty(
                                shopSlug,
                                tableNumber,
                                c.cartKey,
                                1
                              )
                            }
                            className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-surface-container"
                            aria-label="Increase quantity"
                          >
                            <MaterialIcon name="add" className="text-[16px]" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Optional Customer Name for Counter Pickup */}
            {tableNumber === 0 && (
              <div className="w-full bg-surface-container-lowest rounded-xl p-space-md shadow-sm space-y-1.5">
                <label className="block font-label-sm text-label-sm text-on-surface-variant">
                  Your Name (Optional — for counter pickup call-out)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Dara"
                  className="w-full bg-surface-container-low px-3.5 py-2.5 rounded-lg font-body-md text-body-md text-on-surface placeholder:text-on-surface/30 outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary-container transition-all duration-200"
                />
              </div>
            )}

            {/* Pay at Counter Info Banner */}
            <div className="w-full bg-surface-container-low rounded-xl p-space-md flex items-start gap-space-sm">
              <div className="w-10 h-10 rounded-full bg-secondary-fixed flex items-center justify-center shrink-0 text-on-secondary-fixed-variant">
                <MaterialIcon name="point_of_sale" className="text-[20px]" />
              </div>
              <div className="flex flex-col min-w-0">
                <p className="font-label-lg text-label-lg text-on-surface">
                  Pay at Counter
                </p>
                <p className="font-body-md text-body-md text-on-surface-variant">
                  Submit your order now and pay the cashier when ready.
                </p>
              </div>
            </div>

            {/* Geofence / QR Verification Status Strip */}
            <div className="w-full bg-surface-container-lowest rounded-xl px-space-md py-3 flex items-center justify-between shadow-sm">
              <div className="flex items-center gap-2 min-w-0">
                <MaterialIcon
                  name={
                    gpsStatus === "verified"
                      ? "my_location"
                      : gpsStatus === "checking"
                      ? "sync"
                      : "verified_user"
                  }
                  className={`text-[18px] ${
                    gpsStatus === "checking"
                      ? "text-secondary animate-spin"
                      : "text-on-tertiary-container"
                  }`}
                />
                <span className="font-label-sm text-label-sm text-on-surface-variant truncate">
                  {gpsStatus === "verified"
                    ? `GPS Verified (${shop?.geofence_radius_m || 50}m café geofence)`
                    : gpsStatus === "checking"
                    ? "Checking café GPS perimeter..."
                    : "Live QR Verified • Ready to Order"}
                </span>
              </div>
              {gpsStatus === "denied" && window.isSecureContext && (
                <button
                  type="button"
                  onClick={handleRetryLocationAndOrder}
                  className="font-label-sm text-label-sm text-secondary font-semibold shrink-0"
                >
                  Use GPS
                </button>
              )}
            </div>

            {errorMsg && (
              <div className="w-full p-3.5 rounded-xl bg-error-container text-on-error-container font-label-sm text-label-sm flex flex-col gap-2">
                <div className="flex items-start gap-2">
                  <MaterialIcon name="warning" className="text-[18px] shrink-0" />
                  <span>{errorMsg}</span>
                </div>
                {gpsStatus === "denied" && (
                  <button
                    type="button"
                    onClick={handleRetryLocationAndOrder}
                    className="self-start px-3 py-1.5 rounded-full bg-on-error-container text-on-error font-label-sm text-label-sm"
                  >
                    Retry GPS Verification
                  </button>
                )}
              </div>
            )}

            {/* Place Order CTA */}
            <button
              type="button"
              disabled={submitting}
              onClick={() => handlePlaceOrder()}
              className="w-full h-12 rounded-full bg-primary-container hover:bg-primary text-on-primary font-label-lg text-label-lg flex items-center justify-center gap-space-sm shadow-md active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60 tabular-nums"
            >
              <MaterialIcon name="local_cafe" className="text-[20px]" />
              <span>
                {submitting
                  ? "Sending Ticket..."
                  : `Place Order (Pay at Counter) — $${subtotal.toFixed(2)}`}
              </span>
            </button>
          </>
        ) : (
          !trackedOrder && (
            <div className="bg-surface-container-lowest rounded-xl p-8 text-center shadow-sm space-y-3">
              <MaterialIcon
                name="shopping_bag"
                className="text-[36px] text-outline"
              />
              <p className="font-title-md text-title-md text-primary">
                Your order tray is empty
              </p>
              <p className="font-body-md text-body-md text-on-surface-variant">
                Add drinks from {shop?.shop_name || "the café"} menu to place a
                counter order.
              </p>
              <Link
                to={menuUrl}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary-container text-on-primary font-label-lg text-label-lg"
              >
                <MaterialIcon name="restaurant_menu" className="text-[18px]" />
                <span>Browse Menu</span>
              </Link>
            </div>
          )
        )}

        {/* Live Confirmation & 3-Step WebSocket Tracker Card */}
        {trackedOrder && (
          <div className="w-full bg-surface-container-lowest rounded-xl p-space-lg shadow-md flex flex-col gap-space-md mt-space-xs animate-scale-in transition-all duration-300">
            <div className="flex items-start justify-between gap-space-sm">
              <div className="flex flex-col">
                <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                  Order Ticket
                </span>
                <span className="font-display-lg-mobile text-display-lg-mobile text-primary-container tabular-nums">
                  #{trackedOrder.id}
                </span>
                {trackedOrder.customer_name && (
                  <span className="font-label-sm text-label-sm text-on-surface-variant mt-0.5">
                    Pickup Name:{" "}
                    <strong className="text-on-surface">
                      {trackedOrder.customer_name}
                    </strong>
                  </span>
                )}
              </div>
              <div className="flex flex-col items-end gap-space-xs">
                <span className="px-space-sm py-space-xs rounded-full bg-primary-fixed text-on-primary-fixed font-label-sm text-label-sm tabular-nums">
                  {formatTableLabel(trackedOrder.table_number)}
                </span>
                <span
                  className={`font-label-sm text-label-sm font-semibold transition-colors duration-300 ${
                    trackedOrder.payment_status === "PAID"
                      ? "text-on-tertiary-container"
                      : trackedOrder.payment_status === "CANCELLED"
                      ? "text-error"
                      : "text-secondary"
                  }`}
                >
                  {trackedOrder.payment_status === "PAID"
                    ? "Paid • Counter"
                    : trackedOrder.payment_status === "CANCELLED"
                    ? "Cancelled"
                    : "Unpaid • Counter"}
                </span>
              </div>
            </div>

            {/* Ticket Line Items */}
            <div className="flex flex-col gap-2 bg-surface-container-low rounded-lg p-3">
              {trackedOrder.items.map((line) => (
                <div
                  key={line.id}
                  className="flex items-center justify-between text-sm gap-2"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-on-surface">
                      {line.quantity}× {line.item_name}
                    </span>
                    <span className="ml-2 text-xs text-secondary font-medium">
                      {line.sugar_selection}
                    </span>
                  </div>
                  <span className="font-semibold text-primary tabular-nums shrink-0">
                    ${(line.unit_price * line.quantity).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>

            {/* Total Due */}
            <div className="w-full bg-surface-container-low rounded-lg p-space-md flex items-center justify-between">
              <span className="font-body-md text-body-md text-on-surface-variant">
                {trackedOrder.payment_status === "PAID"
                  ? "Total Paid"
                  : "Total Amount Due"}
              </span>
              <span className="font-headline-sm text-headline-sm text-on-surface tabular-nums">
                ${trackedOrder.total_amount.toFixed(2)}
              </span>
            </div>

            {/* 3-Step Horizontal WebSocket Status Tracker with Running Line Animation */}
            {trackedOrder.order_status !== "CANCELLED" && (
              <div className="flex flex-col gap-3 pt-space-xs">
                <div className="flex items-center justify-between w-full relative">
                  {/* Step 1: Order Sent */}
                  <div className="flex flex-col items-center gap-space-xs flex-1 z-10">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center shadow-sm transition-all duration-300 ${
                        stepIndex === 1
                          ? "bg-primary-container text-on-primary ring-4 ring-secondary-fixed/70"
                          : stepIndex > 1
                          ? "bg-primary-container text-on-primary"
                          : "bg-surface-container-high text-on-surface-variant"
                      }`}
                    >
                      <MaterialIcon
                        name="check"
                        filled
                        className="text-[17px]"
                      />
                    </div>
                    <span className="font-label-sm text-label-sm text-on-surface font-semibold text-center">
                      Order Sent
                    </span>
                  </div>

                  {/* Connector 1: Order Sent -> Preparing */}
                  <div className="h-1.5 flex-1 rounded-full -mx-4 -mt-5 bg-surface-container-high overflow-hidden relative">
                    {stepIndex >= 2 ? (
                      <div className="w-full h-full rounded-full bg-secondary-container transition-all duration-500 ease-out" />
                    ) : stepIndex === 1 ? (
                      <div className="w-2/5 h-full rounded-full bg-gradient-to-r from-secondary-container/20 via-secondary-container to-primary-container animate-progress-run" />
                    ) : null}
                  </div>

                  {/* Step 2: Preparing */}
                  <div className="flex flex-col items-center gap-space-xs flex-1 z-10">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-all duration-300 ${
                        stepIndex === 2
                          ? "bg-secondary-container text-primary shadow-sm ring-4 ring-secondary-fixed/80 scale-105"
                          : stepIndex > 2
                          ? "bg-secondary-container text-primary shadow-sm"
                          : "bg-surface-container-high text-on-surface-variant"
                      }`}
                    >
                      <MaterialIcon
                        name="coffee_maker"
                        className={`text-[17px] ${
                          stepIndex === 2 ? "animate-pulse" : ""
                        }`}
                      />
                    </div>
                    <span
                      className={`font-label-sm text-label-sm text-center transition-colors duration-300 ${
                        stepIndex >= 2
                          ? "text-on-surface font-semibold"
                          : "text-on-surface-variant"
                      }`}
                    >
                      Preparing
                    </span>
                  </div>

                  {/* Connector 2: Preparing -> Ready for Pickup */}
                  <div className="h-1.5 flex-1 rounded-full -mx-4 -mt-5 bg-surface-container-high overflow-hidden relative">
                    {stepIndex >= 3 ? (
                      <div className="w-full h-full rounded-full bg-on-tertiary-container transition-all duration-500 ease-out" />
                    ) : stepIndex === 2 ? (
                      <div className="w-2/5 h-full rounded-full bg-gradient-to-r from-secondary-container/20 via-secondary-container to-on-tertiary-container animate-progress-run" />
                    ) : null}
                  </div>

                  {/* Step 3: Ready for Pickup / Picked Up */}
                  <div className="flex flex-col items-center gap-space-xs flex-1 z-10">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-all duration-300 ${
                        stepIndex >= 3
                          ? "bg-tertiary-fixed text-on-tertiary-fixed shadow-sm ring-4 ring-tertiary-fixed/60 scale-105"
                          : "bg-surface-container-high text-on-surface-variant"
                      }`}
                    >
                      <MaterialIcon
                        name={
                          trackedOrder.order_status === "COMPLETED"
                            ? "task_alt"
                            : "notifications_active"
                        }
                        className="text-[17px]"
                      />
                    </div>
                    <span
                      className={`font-label-sm text-label-sm text-center transition-colors duration-300 ${
                        stepIndex >= 3
                          ? "text-on-tertiary-container font-bold"
                          : "text-on-surface-variant"
                      }`}
                    >
                      {trackedOrder.order_status === "COMPLETED"
                        ? "Picked Up"
                        : "Ready for Pickup"}
                    </span>
                  </div>
                </div>

                {/* Live Status Pill */}
                <div
                  className={`w-full rounded-xl px-3.5 py-2.5 flex items-center justify-center gap-2 font-label-sm text-label-sm font-semibold transition-all duration-300 ${
                    trackedOrder.order_status === "READY"
                      ? "bg-tertiary-fixed/60 text-on-tertiary-container animate-scale-in"
                      : trackedOrder.order_status === "COMPLETED"
                      ? "bg-tertiary-fixed/40 text-on-tertiary-container"
                      : trackedOrder.order_status === "PREPARING"
                      ? "bg-secondary-fixed/60 text-on-secondary-fixed"
                      : "bg-surface-container-low text-on-surface-variant"
                  }`}
                >
                  <MaterialIcon
                    name={
                      trackedOrder.order_status === "READY"
                        ? "local_cafe"
                        : trackedOrder.order_status === "COMPLETED"
                        ? "check_circle"
                        : trackedOrder.order_status === "PREPARING"
                        ? "coffee_maker"
                        : "schedule"
                    }
                    className="text-[17px]"
                  />
                  <span>
                    {trackedOrder.order_status === "READY"
                      ? "Your order is ready — please pick it up at the counter!"
                      : trackedOrder.order_status === "COMPLETED"
                      ? "Order picked up. Enjoy your coffee!"
                      : trackedOrder.order_status === "PREPARING"
                      ? "Barista is preparing your drinks right now..."
                      : "Order received — waiting for barista to start preparing..."}
                  </span>
                </div>
              </div>
            )}

            <Link
              to={menuUrl}
              className="w-full py-2.5 rounded-full bg-surface-container-low hover:bg-surface-container text-primary font-label-lg text-label-lg text-center transition-all active:scale-[0.98]"
            >
              + Order More Items
            </Link>
          </div>
        )}

        {activeTableOrders.filter((o) => o.id !== trackedOrder?.id).length >
          0 && (
          <div className="space-y-2 animate-fade-in">
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">
              Other Active Tickets at {formatTableLabel(tableNumber)}
            </span>
            {activeTableOrders
              .filter((o) => o.id !== trackedOrder?.id)
              .map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setTrackedOrder(o)}
                  className="w-full bg-surface-container-lowest rounded-xl p-3 shadow-sm hover:shadow-md flex items-center justify-between text-left transition-all active:scale-[0.99]"
                >
                  <span className="font-title-md text-title-md text-primary tabular-nums">
                    Ticket #{o.id} • {o.order_status}
                  </span>
                  <span className="font-label-lg text-label-lg text-secondary tabular-nums">
                    ${o.total_amount.toFixed(2)}
                  </span>
                </button>
              ))}
          </div>
        )}
      </main>

      {/* Store Closed Popup Overlay (when no active ticket is being tracked) */}
      {shop && shop.is_open === false && !trackedOrder && (
        <div className="fixed inset-0 z-50 bg-primary/55 backdrop-blur-sm flex items-center justify-center p-5 animate-fade-in">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-sm bg-surface-container-lowest rounded-2xl p-6 shadow-2xl border border-outline-variant/40 text-center flex flex-col items-center gap-3 animate-scale-in"
          >
            <div className="w-14 h-14 rounded-full bg-error-container text-on-error-container flex items-center justify-center shadow-sm">
              <MaterialIcon name="storefront" className="text-[28px]" />
            </div>
            <h2 className="font-headline-sm text-headline-sm text-primary">
              Store Closed
            </h2>
            <p className="font-body-md text-body-md text-on-surface-variant leading-relaxed">
              <strong className="text-primary">{shop.shop_name}</strong> is
              currently closed and not accepting new orders right now.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
