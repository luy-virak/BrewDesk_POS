import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { DrinkCustomizationSheet } from "../components/DrinkCustomizationSheet";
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
import type { MenuItem, Order, Shop, WsEvent } from "../types";

export const TableMenuPage: React.FC = () => {
  const { shopSlug = "the-roastery-room" } = useParams<{ shopSlug: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { getCart, addToCart } = useCart();

  const tableNumber = Number(searchParams.get("table") || 4);
  const dailyToken = searchParams.get("token") || "";

  const [shop, setShop] = useState<Shop | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [activeOrders, setActiveOrders] = useState<Order[]>([]);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [justAddedId, setJustAddedId] = useState<number | null>(null);
  const categoryBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [pillStyle, setPillStyle] = useState<{ left: number; width: number }>({
    left: 0,
    width: 0,
  });

  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);

  useEffect(() => {
    const btn = categoryBtnRefs.current[selectedCategory];
    if (!btn) return;
    setPillStyle({ left: btn.offsetLeft, width: btn.offsetWidth });
    btn.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }, [selectedCategory, loading]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setAccessError(null);

    api
      .getPublicMenu(shopSlug, tableNumber, dailyToken)
      .then((data) => {
        if (cancelled) return;
        setShop(data.shop);
        setMenuItems(data.menu_items);
        setActiveOrders(data.active_table_orders);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError) {
          setAccessError(err.message);
        } else {
          setAccessError("Could not load this table menu.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [shopSlug, tableNumber, dailyToken]);

  // Real-time WebSocket updates for stock changes, new drinks, and order progress
  useEffect(() => {
    if (!shopSlug || accessError) return;
    return connectShopWs(shopSlug, {
      onMessage: (event) => {
        try {
          const msg = JSON.parse(event.data) as WsEvent<unknown>;
          if (msg.type === "MENU_UPDATED") {
            const updated = msg.payload as MenuItem;
            setMenuItems((prev) => {
              const exists = prev.some((i) => i.id === updated.id);
              return exists
                ? prev.map((i) => (i.id === updated.id ? updated : i))
                : [...prev, updated];
            });
          } else if (msg.type === "MENU_DELETED") {
            const { id } = msg.payload as { id: number };
            setMenuItems((prev) => prev.filter((i) => i.id !== id));
          } else if (msg.type === "SHOP_UPDATED") {
            setShop(msg.payload as Shop);
          } else if (
            msg.type === "ORDER_UPDATED" ||
            msg.type === "NEW_ORDER"
          ) {
            const ord = msg.payload as Order;
            const myDeviceId = getOrCreateDeviceId();
            if (
              ord.table_number === tableNumber &&
              ord.customer_device_id === myDeviceId
            ) {
              setActiveOrders((prev) => {
                const filtered = prev.filter((o) => o.id !== ord.id);
                if (
                  ord.order_status === "COMPLETED" ||
                  ord.order_status === "CANCELLED"
                ) {
                  return filtered;
                }
                return [ord, ...filtered];
              });
            }
          }
        } catch {
          // Ignore malformed socket frames
        }
      },
    });
  }, [shopSlug, tableNumber, accessError]);

  const categories = useMemo(() => {
    const seen = new Set<string>(["all", "uncategorized"]);
    const list = ["All"];
    menuItems.forEach((item) => {
      const cat = (item.category || "").trim();
      if (cat && !seen.has(cat.toLowerCase())) {
        seen.add(cat.toLowerCase());
        list.push(cat);
      }
    });
    return list;
  }, [menuItems]);

  useEffect(() => {
    if (!categories.includes(selectedCategory)) {
      setSelectedCategory("All");
    }
  }, [categories, selectedCategory]);

  useEffect(() => {
    const btn = categoryBtnRefs.current[selectedCategory];
    if (!btn) return;
    setPillStyle({ left: btn.offsetLeft, width: btn.offsetWidth });
  }, [categories, selectedCategory]);

  const filteredItems = useMemo(() => {
    if (selectedCategory === "All") return menuItems;
    return menuItems.filter(
      (item) =>
        item.category.toLowerCase() === selectedCategory.toLowerCase()
    );
  }, [menuItems, selectedCategory]);

  const cart = getCart(shopSlug, tableNumber);
  const totalCups = cart.reduce((acc, c) => acc + c.quantity, 0);
  const totalPrice = cart.reduce(
    (acc, c) => acc + c.menuItem.price * c.quantity,
    0
  );

  const checkoutUrl = `/order/${encodeURIComponent(
    shopSlug
  )}/checkout?table=${tableNumber}&token=${encodeURIComponent(dailyToken)}`;

  const handleCustomizedAdd = (
    item: MenuItem,
    quantity: number,
    sugarSelection: string,
    iceLevel: string,
    specialNote: string
  ) => {
    addToCart(
      shopSlug,
      tableNumber,
      item,
      quantity,
      sugarSelection,
      iceLevel,
      specialNote
    );
    setJustAddedId(item.id);
    setTimeout(() => setJustAddedId((curr) => (curr === item.id ? null : curr)), 700);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-surface-container-lowest rounded-xl p-8 shadow-sm text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-primary-container text-secondary-fixed mx-auto flex items-center justify-center animate-pulse">
            <MaterialIcon name="coffee" className="text-[24px]" />
          </div>
          <p className="font-title-md text-title-md text-primary">
            Verifying {formatTableLabel(tableNumber)} QR...
          </p>
          <p className="font-body-md text-body-md text-on-surface-variant">
            Loading fresh menu &amp; real-time stock
          </p>
        </div>
      </div>
    );
  }

  if (accessError || !shop) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-surface-container-lowest rounded-xl p-8 shadow-md text-center space-y-4">
          <div className="w-14 h-14 rounded-full bg-error-container text-on-error-container mx-auto flex items-center justify-center">
            <MaterialIcon name="qr_code_scanner" className="text-[28px]" />
          </div>
          <h1 className="font-headline-sm text-headline-sm text-primary">
            QR Token Verification Required
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant">
            {accessError ||
              "This QR link is invalid or has rotated for security. Please scan the physical QR code on your café table."}
          </p>
          <div className="pt-2 flex flex-col gap-2">
            <Link
              to="/login"
              className="w-full py-3 px-5 rounded-full bg-primary-container text-on-primary font-label-lg text-label-lg inline-flex items-center justify-center gap-2"
            >
              <span>Café Owner Login →</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const logoSrc = resolveMediaUrl(shop.logo_url);

  return (
    <div className="min-h-screen bg-surface text-on-surface font-body-md flex flex-col items-center">
      {/* Mobile-First Header */}
      <header className="fixed top-0 w-full z-40 bg-surface/85 backdrop-blur-xl pt-safe shadow-[0_1px_8px_rgba(0,0,0,0.04)] flex justify-center">
        <div className="h-16 w-full max-w-md px-margin flex items-center justify-between">
          <div className="flex items-center gap-space-sm min-w-0">
            {logoSrc ? (
              <img
                src={logoSrc}
                alt={shop.shop_name}
                className="h-9 w-9 rounded-full object-cover shrink-0 shadow-sm"
              />
            ) : (
              <div className="h-9 w-9 rounded-full bg-primary-container flex items-center justify-center shrink-0">
                <MaterialIcon
                  name="coffee"
                  className="text-secondary-fixed text-[18px]"
                />
              </div>
            )}
            <div className="flex flex-col min-w-0">
              <span className="font-headline-sm text-headline-sm text-on-surface truncate leading-tight">
                {shop.shop_name}
              </span>
              <span className="font-label-md text-[13px] font-medium text-on-surface-variant truncate leading-snug">
                Menu
              </span>
            </div>
          </div>

          <Link
            to={checkoutUrl}
            className="px-3.5 py-1.5 rounded-full bg-primary-container text-on-primary font-label-lg text-label-lg tabular-nums relative shrink-0 shadow-sm hover:bg-primary transition-colors"
            aria-label="Active orders"
          >
            {formatTableLabel(tableNumber)}
            {activeOrders.length > 0 && (
              <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-secondary-container text-primary text-[10px] font-bold flex items-center justify-center shadow-sm">
                {activeOrders.length}
              </span>
            )}
          </Link>
        </div>
      </header>

      <main className="w-full max-w-md flex-1 px-margin pt-20 pb-44 flex flex-col gap-space-md">
        {/* Active Order Live Banner (if guest already placed an order) */}
        {activeOrders.length > 0 && (
          <button
            type="button"
            onClick={() => navigate(checkoutUrl)}
            className="w-full bg-secondary-fixed/60 hover:bg-secondary-fixed transition-colors rounded-xl px-4 py-3 flex items-center justify-between text-left shadow-sm"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <MaterialIcon
                name="coffee_maker"
                className="text-secondary text-[20px]"
              />
              <div className="min-w-0">
                <p className="font-label-lg text-label-lg text-on-secondary-fixed truncate">
                  Ticket #{activeOrders[0].id} •{" "}
                  {activeOrders[0].order_status === "READY"
                    ? "Ready for Pickup!"
                    : activeOrders[0].order_status === "PREPARING"
                    ? "Barista Preparing"
                    : "Order Sent"}
                </p>
                <p className="font-label-sm text-label-sm text-on-secondary-fixed-variant">
                  Tap to view live 3-step tracker
                </p>
              </div>
            </div>
            <MaterialIcon
              name="chevron_right"
              className="text-on-secondary-fixed"
            />
          </button>
        )}

        {/* Horizontal Scrollable Category Filter Pills with Smooth Sliding Indicator */}
        <div className="overflow-x-auto no-scrollbar py-1 -mx-margin px-margin">
          <div className="relative inline-flex items-center gap-1 p-1 rounded-full bg-surface-container-lowest shadow-sm">
            {pillStyle.width > 0 && (
              <div
                aria-hidden="true"
                className="absolute top-1 bottom-1 left-0 rounded-full bg-primary-container shadow-sm transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none"
                style={{
                  transform: `translateX(${pillStyle.left}px)`,
                  width: `${pillStyle.width}px`,
                }}
              />
            )}
            {categories.map((category) => {
              const active = selectedCategory === category;
              return (
                <button
                  key={category}
                  ref={(el) => {
                    categoryBtnRefs.current[category] = el;
                  }}
                  type="button"
                  onClick={() => setSelectedCategory(category)}
                  className={`relative z-10 shrink-0 px-4 py-1.5 rounded-full font-label-lg text-label-lg transition-colors duration-300 cursor-pointer whitespace-nowrap ${
                    active
                      ? "text-on-primary"
                      : "text-on-surface-variant hover:text-primary"
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>
        </div>

        {/* 2-Column Product Grid */}
        {filteredItems.length === 0 ? (
          <div
            key={`empty-${selectedCategory}`}
            className="min-h-[280px] flex items-center justify-center animate-fade-in"
          >
            <p className="font-title-md text-title-md text-on-surface-variant/60 text-center">
              No items in {selectedCategory} yet
            </p>
          </div>
        ) : (
        <div
          key={`grid-${selectedCategory}`}
          className="min-h-[280px] grid grid-cols-2 gap-gutter animate-fade-in"
        >
          {filteredItems.map((item) => {
            const soldOut = !item.is_available;
            const justAdded = justAddedId === item.id;

            return (
              <div
                key={item.id}
                onClick={() => {
                  if (!soldOut) setCustomizingItem(item);
                }}
                className={`flex flex-col bg-surface-container-lowest rounded-xl p-space-sm shadow-sm transition-all duration-200 ${
                  soldOut
                    ? "opacity-65 cursor-not-allowed"
                    : "cursor-pointer hover:shadow-md active:scale-[0.98]"
                }`}
              >
                <div className="relative w-full aspect-square rounded-lg overflow-hidden bg-surface-container-low mb-space-sm">
                  {item.image_url ? (
                    <img
                      src={resolveMediaUrl(item.image_url)}
                      alt={item.name}
                      className={`w-full h-full object-cover ${
                        soldOut ? "grayscale" : ""
                      }`}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-outline/50">
                      <MaterialIcon name="local_cafe" className="text-[36px]" />
                    </div>
                  )}
                  {item.is_popular && !soldOut && (
                    <span className="absolute top-2 left-2 bg-secondary-container text-on-secondary-container font-label-sm text-label-sm px-2 py-0.5 rounded-full shadow-sm">
                      Popular
                    </span>
                  )}
                  {soldOut && (
                    <div className="absolute inset-0 bg-primary/45 flex items-center justify-center">
                      <span className="px-3 py-1 rounded-full bg-error-container text-on-error-container font-label-sm text-label-sm shadow">
                        Sold Out
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-col flex-1 justify-between gap-space-sm px-1 pb-1">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <h3 className="font-title-md text-title-md text-on-surface truncate">
                      {item.name}
                    </h3>
                    <p className="font-body-md text-body-md text-on-surface-variant truncate">
                      {item.description || item.category}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="font-title-md text-title-md text-on-surface font-bold tabular-nums">
                      ${item.price.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      disabled={soldOut}
                      aria-label={`Customize ${item.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!soldOut) setCustomizingItem(item);
                      }}
                      className={`w-11 h-11 rounded-full flex items-center justify-center shadow-sm transition-transform active:scale-90 disabled:opacity-40 ${
                        justAdded
                          ? "bg-secondary-container text-on-secondary-container"
                          : "bg-primary-container text-on-primary"
                      }`}
                    >
                      <MaterialIcon
                        name={justAdded ? "check" : "add"}
                        className="text-[20px]"
                      />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        )}
      </main>

      {/* Floating Bottom Cart Summary Bar */}
      {totalCups > 0 && (
        <div className="fixed bottom-24 left-0 right-0 z-30 flex justify-center px-margin pointer-events-none">
          <Link
            to={checkoutUrl}
            className="pointer-events-auto w-full max-w-md flex items-center justify-between bg-primary-container text-on-primary rounded-full px-space-lg py-3.5 shadow-xl transition-transform active:scale-[0.98]"
          >
            <div className="flex items-center gap-space-sm">
              <div className="w-7 h-7 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center font-label-sm text-label-sm font-bold tabular-nums">
                {totalCups}
              </div>
              <span className="font-title-md text-title-md tabular-nums">
                {totalCups} {totalCups === 1 ? "Cup" : "Cups"} • $
                {totalPrice.toFixed(2)}
              </span>
            </div>
            <div className="flex items-center gap-space-xs font-label-lg text-label-lg text-secondary-fixed">
              <span>Review Order</span>
              <MaterialIcon name="arrow_forward" className="text-[18px]" />
            </div>
          </Link>
        </div>
      )}

      {/* Bottom Tab Navigation */}
      <nav className="fixed bottom-0 w-full z-40 pb-safe bg-surface/90 backdrop-blur-xl shadow-[0_-1px_8px_rgba(0,0,0,0.04)] flex justify-center">
        <div className="w-full max-w-md flex justify-around items-center h-20 px-space-md">
          <button
            type="button"
            className="flex flex-col items-center justify-center gap-space-xs min-w-[44px] min-h-[44px] px-space-md text-primary font-bold"
          >
            <MaterialIcon name="restaurant_menu" />
            <span className="font-label-sm text-label-sm">Menu</span>
          </button>
          <Link
            to={checkoutUrl}
            className="flex flex-col items-center justify-center gap-space-xs min-w-[44px] min-h-[44px] px-space-md text-on-surface-variant hover:text-on-surface transition-all relative"
          >
            <MaterialIcon name="shopping_bag" />
            <span className="font-label-sm text-label-sm">Order</span>
            {totalCups > 0 && (
              <span className="absolute top-1.5 right-3 w-4 h-4 rounded-full bg-secondary-container text-primary text-[10px] font-bold flex items-center justify-center tabular-nums">
                {totalCups}
              </span>
            )}
          </Link>
        </div>
      </nav>

      {/* Drink Customization Bottom Sheet Modal */}
      <DrinkCustomizationSheet
        item={customizingItem}
        onClose={() => setCustomizingItem(null)}
        onAdd={handleCustomizedAdd}
      />

      {/* Store Closed Popup Overlay */}
      {shop && shop.is_open === false && (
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
              currently closed and not accepting new orders right now. Please
              visit us again during open hours!
            </p>
            <span className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-surface-container-low text-on-surface-variant font-label-sm text-xs font-semibold">
              <MaterialIcon name="schedule" className="text-[15px]" />
              Updates automatically when reopened
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
