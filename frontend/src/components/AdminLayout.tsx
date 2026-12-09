import React, { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { MaterialIcon } from "./MaterialIcon";

interface AdminLayoutProps {
  children: React.ReactNode;
}

const ADMIN_NAV_ITEMS = [
  { to: "/admin/overview", label: "Platform Overview", icon: "dashboard" },
  { to: "/admin/tenants", label: "Coffee Shops & Users", icon: "storefront" },
  {
    to: "/admin/registration-gate",
    label: "Registration Gate",
    icon: "how_to_reg",
  },
  { to: "/admin/logs", label: "System Logs", icon: "terminal" },
];

export const AdminLayout: React.FC<AdminLayoutProps> = ({ children }) => {
  const { session, shop, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  // Auto sign-out Super Admin console after 30 minutes of inactivity
  useEffect(() => {
    const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
    let timer = window.setTimeout(() => {
      void signOut().finally(() => navigate("/login", { replace: true }));
    }, IDLE_TIMEOUT_MS);

    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void signOut().finally(() => navigate("/login", { replace: true }));
      }, IDLE_TIMEOUT_MS);
    };

    const events: Array<keyof WindowEventMap> = [
      "mousemove",
      "keydown",
      "mousedown",
      "touchstart",
    ];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [signOut, navigate]);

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
      if (e.key === "Escape") setProfileMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [profileMenuOpen]);

  const confirmSignOut = async () => {
    setIsSigningOut(true);
    await new Promise((r) => setTimeout(r, 260));
    try {
      await signOut();
      navigate("/login", { replace: true });
    } catch {
      setIsSigningOut(false);
      setSignOutConfirmOpen(false);
    }
  };

  const contactText = session?.contact || "Super Admin";
  const initial = contactText.trim()[0]?.toUpperCase() || "A";

  const sidebarContent = (
    <>
      <div className="px-space-lg mb-space-xl flex items-center gap-space-sm">
        <div className="w-9 h-9 rounded-lg bg-secondary-container flex items-center justify-center shrink-0">
          <MaterialIcon
            name="local_cafe"
            className="text-on-secondary-container text-[20px]"
          />
        </div>
        <div className="flex flex-col min-w-0">
          <span className="font-headline-sm text-headline-sm text-on-primary tracking-tight leading-tight">
            Brudus
          </span>
          <span className="font-label-sm text-label-sm text-on-primary-container truncate">
            Super Admin
          </span>
        </div>
      </div>

      <nav className="flex-1 px-space-md flex flex-col gap-space-xs">
        {ADMIN_NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={() => setMobileMenuOpen(false)}
            className={({ isActive }) =>
              `flex items-center px-space-md py-3 rounded-xl font-label-lg text-label-lg transition-all duration-200 ease-out active:scale-[0.98] ${
                isActive
                  ? "bg-secondary-container text-on-secondary-container font-bold shadow-sm"
                  : "text-on-primary-container hover:bg-primary hover:text-on-primary hover:translate-x-0.5"
              }`
            }
          >
            <MaterialIcon name={item.icon} className="mr-3 text-[20px] transition-transform duration-200" />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      {shop && (
        <div className="px-space-md pt-4 border-t border-on-primary/10">
          <Link
            to="/barista/orders"
            className="flex items-center gap-2.5 px-space-md py-2.5 rounded-xl font-label-sm text-label-sm text-on-primary-container hover:bg-primary hover:text-on-primary transition-all duration-200 active:scale-[0.98]"
          >
            <MaterialIcon name="point_of_sale" className="text-[18px]" />
            <span>Switch to Café POS</span>
          </Link>
        </div>
      )}
    </>
  );

  return (
    <div
      className={`bg-surface font-body-md text-body-md text-on-surface min-h-screen transition-opacity duration-300 ${
        isSigningOut ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex fixed left-0 top-0 h-full w-64 bg-primary-container z-50 flex-col pt-space-lg pb-space-xl shadow-[2px_0_12px_rgba(44,30,22,0.08)]">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden flex animate-fade-in">
          <div
            className="fixed inset-0 bg-primary/45 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] h-full bg-primary-container z-10 flex flex-col pt-space-lg pb-space-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="fixed top-0 left-0 lg:left-64 right-0 h-16 bg-surface/85 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)] z-40 px-4 sm:px-8 flex items-center justify-between gap-space-md">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden w-10 h-10 rounded-full hover:bg-surface-container flex items-center justify-center text-primary"
              aria-label="Open admin navigation"
            >
              <MaterialIcon name="menu" />
            </button>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-low text-on-surface-variant font-label-sm text-label-sm">
              <span className="w-2 h-2 rounded-full bg-on-tertiary-container animate-pulse" />
              Brudus Super Admin Console
            </span>
          </div>

          <div className="flex items-center gap-space-md">
            <Link
              to="/admin/logs"
              title="System Logs"
              className="w-9 h-9 rounded-full hover:bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-on-surface transition-colors"
            >
              <MaterialIcon name="notifications" className="text-[20px]" />
            </Link>

            <div className="relative" ref={profileMenuRef}>
              <button
                type="button"
                onClick={() => setProfileMenuOpen((o) => !o)}
                aria-label="Admin account menu"
                title={contactText}
                className="w-9 h-9 rounded-full bg-primary flex items-center justify-center text-on-primary hover:bg-primary-container transition-all cursor-pointer active:scale-95"
              >
                <MaterialIcon name="person" className="text-[18px]" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2.5 w-72 bg-surface-container-lowest rounded-2xl shadow-xl border border-outline-variant/40 overflow-hidden z-50 animate-dropdown-in">
                  <div className="p-4 bg-surface-container-low/70 flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full bg-primary-container text-secondary-fixed font-headline-sm flex items-center justify-center shrink-0">
                      {initial}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-title-md text-title-md text-primary truncate">
                        Brudus Super Admin
                      </p>
                      <p className="font-label-sm text-label-sm text-on-surface-variant truncate">
                        {contactText}
                      </p>
                    </div>
                  </div>
                  <div className="p-2 border-t border-surface-container">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setSignOutConfirmOpen(true);
                      }}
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
        </header>

        <main className="relative pt-16 bg-surface w-full px-4 sm:px-8 min-h-screen">
          <div key={location.pathname} className="animate-page-enter">
            {children}
          </div>
        </main>
      </div>

      {signOutConfirmOpen && (
        <div
          className="fixed inset-0 z-[60] bg-primary/45 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => {
            if (!isSigningOut) setSignOutConfirmOpen(false);
          }}
        >
          <div
            className="bg-surface-container-lowest rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-outline-variant/30 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center text-center">
              <div className="w-12 h-12 rounded-full bg-secondary-fixed flex items-center justify-center text-on-secondary-fixed mb-3">
                <MaterialIcon name="logout" className="text-[22px]" />
              </div>
              <h3 className="font-headline-sm text-headline-sm text-primary">
                Sign out of Brudus Admin?
              </h3>
              <p className="font-body-md text-body-md text-on-surface-variant mt-1.5">
                Signed in as{" "}
                <span className="font-semibold text-on-surface">
                  {contactText}
                </span>
                .
              </p>
            </div>
            <div className="mt-6 flex items-center gap-2.5">
              <button
                type="button"
                disabled={isSigningOut}
                onClick={() => setSignOutConfirmOpen(false)}
                className="flex-1 py-2.5 px-4 rounded-full bg-surface-container-low hover:bg-surface-container text-primary font-label-lg text-label-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSigningOut}
                onClick={() => void confirmSignOut()}
                className="flex-1 py-2.5 px-4 rounded-full bg-primary-container hover:bg-primary text-on-primary font-label-lg text-label-lg"
              >
                {isSigningOut ? "Signing out..." : "Sign Out"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
