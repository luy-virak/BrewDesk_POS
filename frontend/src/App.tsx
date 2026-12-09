import React, { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { CartProvider } from "./contexts/CartContext";
import { api } from "./lib/api";
import { BaristaOrdersPage } from "./pages/BaristaOrdersPage";
import { CheckoutPage } from "./pages/CheckoutPage";
import { DailySalesPage } from "./pages/DailySalesPage";
import { HelpGuidesPage } from "./pages/HelpGuidesPage";
import { LandingPage } from "./pages/LandingPage";
import { LoginPage } from "./pages/LoginPage";
import { MenuManagerPage } from "./pages/MenuManagerPage";
import { OnboardingPage } from "./pages/OnboardingPage";
import { PlatformOverviewPage } from "./pages/PlatformOverviewPage";
import { RegistrationGatePage } from "./pages/RegistrationGatePage";
import { SystemLogsPage } from "./pages/SystemLogsPage";
import { TableMenuPage } from "./pages/TableMenuPage";
import { TableQRsPage } from "./pages/TableQRsPage";
import { TenantsMonitorPage } from "./pages/TenantsMonitorPage";

const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname]);
  return null;
};

const RequireShopOwner: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { session, shop, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center animate-fade-in">
        <div className="px-6 py-4 rounded-2xl bg-surface-container-lowest shadow-sm font-title-md text-title-md text-primary flex items-center gap-3">
          <span className="w-4 h-4 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
          <span>Opening BrewDesk Workspace...</span>
        </div>
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  if (!shop) {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
};

let verifiedSuperAdminUid: string | null = null;

const RequireSuperAdmin: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { session, shop, loading } = useAuth();
  const isAlreadyVerified = Boolean(
    session && verifiedSuperAdminUid === session.uid
  );
  const [adminState, setAdminState] = useState<
    "checking" | "authorized" | "forbidden"
  >(isAlreadyVerified ? "authorized" : "checking");

  useEffect(() => {
    if (loading) return;
    if (
      !session ||
      session.contact.trim().toLowerCase() !== "luyvireak@gmail.com"
    ) {
      verifiedSuperAdminUid = null;
      setAdminState("forbidden");
      return;
    }
    if (verifiedSuperAdminUid === session.uid) {
      setAdminState("authorized");
      return;
    }
    let cancelled = false;
    setAdminState("checking");
    api
      .getAdminMe(session.token)
      .then(() => {
        if (!cancelled) {
          verifiedSuperAdminUid = session.uid;
          setAdminState("authorized");
        }
      })
      .catch(() => {
        if (!cancelled) {
          verifiedSuperAdminUid = null;
          setAdminState("forbidden");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loading, session]);

  if (loading || (session && adminState === "checking")) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center animate-fade-in">
        <div className="px-6 py-4 rounded-2xl bg-surface-container-lowest shadow-sm font-title-md text-title-md text-primary flex items-center gap-3">
          <span className="w-4 h-4 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
          <span>Loading Workspace...</span>
        </div>
      </div>
    );
  }

  // Silently redirect any unauthorized user without revealing Super Admin details
  if (!session) {
    return <Navigate to="/" replace />;
  }

  if (adminState !== "authorized") {
    return <Navigate to={shop ? "/barista/orders" : "/"} replace />;
  }

  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <CartProvider>
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/help" element={<HelpGuidesPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/onboarding" element={<OnboardingPage />} />

          {/* Customer Mobile QR Ordering */}
          <Route path="/order/:shopSlug" element={<TableMenuPage />} />
          <Route path="/order/:shopSlug/checkout" element={<CheckoutPage />} />

          {/* Barista & Admin POS Dashboard */}
          <Route
            path="/barista/orders"
            element={
              <RequireShopOwner>
                <BaristaOrdersPage />
              </RequireShopOwner>
            }
          />
          <Route
            path="/barista/menu"
            element={
              <RequireShopOwner>
                <MenuManagerPage />
              </RequireShopOwner>
            }
          />
          <Route
            path="/barista/sales"
            element={
              <RequireShopOwner>
                <DailySalesPage />
              </RequireShopOwner>
            }
          />
          <Route
            path="/barista/tables"
            element={
              <RequireShopOwner>
                <TableQRsPage />
              </RequireShopOwner>
            }
          />

          {/* Brudus Super Admin Console */}
          <Route
            path="/admin"
            element={<Navigate to="/admin/overview" replace />}
          />
          <Route
            path="/admin/overview"
            element={
              <RequireSuperAdmin>
                <PlatformOverviewPage />
              </RequireSuperAdmin>
            }
          />
          <Route
            path="/admin/tenants"
            element={
              <RequireSuperAdmin>
                <TenantsMonitorPage />
              </RequireSuperAdmin>
            }
          />
          <Route
            path="/admin/registration-gate"
            element={
              <RequireSuperAdmin>
                <RegistrationGatePage />
              </RequireSuperAdmin>
            }
          />
          <Route
            path="/admin/logs"
            element={
              <RequireSuperAdmin>
                <SystemLogsPage />
              </RequireSuperAdmin>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </CartProvider>
    </AuthProvider>
  );
};

export default App;
