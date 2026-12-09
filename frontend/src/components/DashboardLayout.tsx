import React, { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { api, resolveMediaUrl } from "../lib/api";
import { MaterialIcon } from "./MaterialIcon";

interface DashboardLayoutProps {
  children: React.ReactNode;
  wsConnected?: boolean;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
}

const NAV_ITEMS = [
  { to: "/barista/orders", label: "Live Orders", icon: "receipt_long" },
  { to: "/barista/menu", label: "Menu Manager", icon: "restaurant_menu" },
  { to: "/barista/sales", label: "Daily Sales", icon: "payments" },
  { to: "/barista/tables", label: "Table QRs", icon: "qr_code_2" },
];

let cachedAdminBadgeUid: string | null = null;

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  children,
  wsConnected = false,
  soundEnabled = true,
  onToggleSound,
}) => {
  const { shop, setShop, session, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [togglingStore, setTogglingStore] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(
    () => Boolean(session && cachedAdminBadgeUid === session.uid)
  );

  useEffect(() => {
    if (
      !session ||
      session.contact.trim().toLowerCase() !== "luyvireak@gmail.com"
    ) {
      cachedAdminBadgeUid = null;
      setIsSuperAdmin(false);
      return;
    }
    if (cachedAdminBadgeUid === session.uid) {
      setIsSuperAdmin(true);
      return;
    }
    let cancelled = false;
    api
      .getAdminMe(session.token)
      .then(() => {
        if (!cancelled) {
          cachedAdminBadgeUid = session.uid;
          setIsSuperAdmin(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          cachedAdminBadgeUid = null;
          setIsSuperAdmin(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  const isStoreOpen = shop?.is_open ?? true;

  const handleToggleStoreOpen = async () => {
    if (!session || !shop || togglingStore) return;
    setTogglingStore(true);
    try {
      const updated = await api.updateMyShop(session.token, {
        is_open: !isStoreOpen,
      });
      setShop(updated);
    } catch (err) {
      console.warn("Could not toggle store open status:", err);
    } finally {
      setTogglingStore(false);
    }
  };

  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  // Close profile dropdown on outside click or Escape key
  useEffect(() => {
    if (!profileMenuOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(e.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setProfileMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [profileMenuOpen]);

  // Close sign-out confirmation on Escape
  useEffect(() => {
    if (!signOutConfirmOpen || isSigningOut) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSignOutConfirmOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [signOutConfirmOpen, isSigningOut]);

  const requestSignOut = () => {
    setProfileMenuOpen(false);
    setMobileMenuOpen(false);
    setSignOutConfirmOpen(true);
  };

  const confirmSignOut = async () => {
    setIsSigningOut(true);
    // Smooth fade-out transition before leaving dashboard
    await new Promise((resolve) => setTimeout(resolve, 320));
    try {
      await signOut();
      navigate("/login", { replace: true });
    } catch {
      setIsSigningOut(false);
      setSignOutConfirmOpen(false);
    }
  };

  const logoSrc = resolveMediaUrl(shop?.logo_url);
  const contactText = session?.contact || "Café Owner";
  const accountInitial = contactText.trim()[0]?.toUpperCase() || "O";

  const sidebarNav = (
    <nav className="flex-1 px-space-md pt-2 flex flex-col gap-space-xs">
      {NAV_ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          onClick={() => setMobileMenuOpen(false)}
          className={({ isActive }) =>
            `flex items-center px-space-md py-2.5 rounded-lg transition-all duration-200 ease-out active:scale-[0.98] ${
              isActive
                ? "bg-secondary-container text-on-secondary-container font-bold shadow-sm"
                : "font-label-lg text-label-lg text-on-primary/80 hover:bg-primary hover:text-on-primary hover:translate-x-0.5"
            }`
          }
        >
          <MaterialIcon name={item.icon} className="mr-3 text-[20px] transition-transform duration-200" />
          <span>{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div
      className={`bg-surface font-body-md text-body-md text-on-surface min-h-screen transition-opacity duration-300 ease-out ${
        isSigningOut ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex fixed left-0 top-0 h-full w-64 bg-primary-container z-50 flex-col pt-space-lg pb-space-xl shadow-[2px_0_12px_rgba(44,30,22,0.06)]">
        {sidebarNav}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex animate-fade-in">
          <div
            className="fixed inset-0 bg-primary/45 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] h-full bg-primary-container z-10 flex flex-col pt-space-lg pb-space-xl">
            {sidebarNav}
          </aside>
        </div>
      )}

      <div className="lg:pl-64 print-reset-pl">
        <header className="fixed top-0 left-0 lg:left-64 right-0 h-16 bg-surface/85 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)] z-40">
          <div className="h-16 w-full px-4 sm:px-8 flex items-center justify-between gap-3">
            <div className="flex items-center gap-space-sm min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden w-10 h-10 rounded-full hover:bg-surface-container flex items-center justify-center text-primary transition-colors"
                aria-label="Open navigation"
              >
                <MaterialIcon name="menu" />
              </button>
              {logoSrc ? (
                <img
                  src={logoSrc}
                  alt={shop?.shop_name || "Artisan Café"}
                  className="h-8 w-8 rounded-full object-cover shrink-0"
                />
              ) : (
                <MaterialIcon
                  name="coffee"
                  className="text-primary text-[24px]"
                />
              )}
              <span className="font-title-md text-title-md text-on-surface font-bold truncate">
                {shop?.shop_name || "Artisan Café"} POS
              </span>
            </div>

            <div className="flex items-center gap-space-sm sm:gap-space-md">
              {/* Store Open / Closed Toggle Button */}
              {shop && (
                <button
                  type="button"
                  disabled={togglingStore}
                  onClick={() => void handleToggleStoreOpen()}
                  title={
                    isStoreOpen
                      ? "Store is Open — click to close QR ordering"
                      : "Store is Closed — click to reopen QR ordering"
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-label-sm text-label-sm font-semibold transition-all duration-200 active:scale-95 cursor-pointer disabled:opacity-60 ${
                    isStoreOpen
                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100"
                      : "bg-error-container text-on-error-container border border-error/20 hover:opacity-90"
                  }`}
                >
                  <MaterialIcon
                    name={isStoreOpen ? "storefront" : "lock"}
                    className="text-[15px]"
                  />
                  <span>{isStoreOpen ? "Store Open" : "Store Closed"}</span>
                  <span
                    className={`w-6 h-3.5 rounded-full p-0.5 flex items-center transition-colors duration-200 ${
                      isStoreOpen ? "bg-emerald-600 justify-end" : "bg-error/60 justify-start"
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-white shadow-sm" />
                  </span>
                </button>
              )}

              <div
                className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-label-sm text-label-sm ${
                  wsConnected
                    ? "bg-tertiary-fixed/40 text-on-tertiary-container"
                    : "bg-surface-container text-on-surface-variant"
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    wsConnected
                      ? "bg-on-tertiary-container animate-pulse"
                      : "bg-outline"
                  }`}
                />
                <span>{wsConnected ? "Live Sync" : "Connecting..."}</span>
              </div>

              {onToggleSound && (
                <button
                  type="button"
                  onClick={onToggleSound}
                  title={soundEnabled ? "Chime On" : "Chime Muted"}
                  className={`p-2 rounded-full transition-colors flex items-center justify-center ${
                    soundEnabled
                      ? "bg-secondary-fixed/60 text-on-secondary-fixed-variant"
                      : "bg-surface-container text-on-surface-variant"
                  }`}
                >
                  <MaterialIcon
                    name={
                      soundEnabled
                        ? "notifications_active"
                        : "notifications_off"
                    }
                    className="text-[20px]"
                  />
                </button>
              )}

              {/* Combined Profile Icon Button + Account & Sign Out Popover */}
              <div className="relative" ref={profileMenuRef}>
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((open) => !open)}
                  aria-expanded={profileMenuOpen}
                  aria-haspopup="menu"
                  aria-label="Account menu"
                  title={contactText}
                  className={`w-9 h-9 rounded-full bg-primary flex items-center justify-center text-on-primary transition-all duration-200 cursor-pointer hover:bg-primary-container active:scale-95 ${
                    profileMenuOpen
                      ? "ring-4 ring-secondary-container/40"
                      : "hover:ring-4 hover:ring-secondary-fixed/70"
                  }`}
                >
                  <MaterialIcon name="person" className="text-[18px]" />
                </button>

                {profileMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2.5 w-72 bg-surface-container-lowest rounded-2xl shadow-xl border border-outline-variant/50 overflow-hidden z-50 animate-dropdown-in"
                  >
                    <div className="p-4 bg-surface-container-low/70 flex items-center gap-3">
                      <div className="w-11 h-11 rounded-full bg-primary-container text-secondary-fixed font-headline-sm flex items-center justify-center shrink-0 shadow-sm">
                        {accountInitial}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-title-md text-title-md text-primary truncate leading-tight">
                          {shop?.shop_name || "Café Owner"}
                        </p>
                        <p className="font-label-sm text-label-sm text-on-surface-variant truncate mt-0.5">
                          {contactText}
                        </p>
                        <span className="inline-flex items-center gap-1 mt-1 text-[11px] font-semibold text-on-tertiary-container">
                          <span className="w-1.5 h-1.5 rounded-full bg-on-tertiary-container" />
                          Signed in
                        </span>
                      </div>
                    </div>

                    <div className="p-2 border-t border-surface-container flex flex-col gap-1">
                      {isSuperAdmin && (
                        <Link
                          to="/admin/overview"
                          onClick={() => setProfileMenuOpen(false)}
                          className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl font-label-lg text-label-lg text-primary hover:bg-secondary-fixed/50 transition-colors cursor-pointer"
                        >
                          <MaterialIcon
                            name="admin_panel_settings"
                            className="text-[19px] text-secondary"
                          />
                          <span>Super Admin Console</span>
                        </Link>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={requestSignOut}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl font-label-lg text-label-lg text-error hover:bg-error-container/60 transition-colors cursor-pointer"
                      >
                        <MaterialIcon name="logout" className="text-[19px]" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="relative pt-16 w-full px-4 sm:px-8 bg-surface-container-low min-h-screen">
          <div key={location.pathname} className="animate-page-enter">
            {children}
          </div>
        </main>
      </div>

      {/* Smooth Sign Out Confirmation Modal */}
      {signOutConfirmOpen && (
        <div
          className="fixed inset-0 z-[60] bg-primary/45 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => {
            if (!isSigningOut) setSignOutConfirmOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="signout-dialog-title"
            className="bg-surface-container-lowest rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-outline-variant/30 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center text-center">
              <div className="w-12 h-12 rounded-full bg-secondary-fixed flex items-center justify-center text-on-secondary-fixed mb-3 shadow-sm">
                <MaterialIcon name="logout" className="text-[22px]" />
              </div>
              <h3
                id="signout-dialog-title"
                className="font-headline-sm text-headline-sm text-primary"
              >
                Sign out of {shop?.shop_name || "BrewDesk"}?
              </h3>
              <p className="font-body-md text-body-md text-on-surface-variant mt-1.5">
                Signed in as{" "}
                <span className="font-semibold text-on-surface">
                  {contactText}
                </span>
                . Your menu and table QR codes will stay safely saved.
              </p>
            </div>

            <div className="mt-6 flex items-center gap-2.5">
              <button
                type="button"
                disabled={isSigningOut}
                onClick={() => setSignOutConfirmOpen(false)}
                className="flex-1 py-2.5 px-4 rounded-full bg-surface-container-low hover:bg-surface-container text-primary font-label-lg text-label-lg transition-all active:scale-[0.98] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSigningOut}
                onClick={() => void confirmSignOut()}
                className="flex-1 py-2.5 px-4 rounded-full bg-primary-container hover:bg-primary text-on-primary font-label-lg text-label-lg shadow-sm transition-all active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-75"
              >
                {isSigningOut ? (
                  <>
                    <span className="w-4 h-4 border-2 border-on-primary/30 border-t-on-primary rounded-full animate-spin" />
                    <span>Signing out...</span>
                  </>
                ) : (
                  <span>Sign Out</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
