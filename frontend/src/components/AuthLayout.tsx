import React from "react";
import { Link, useLocation } from "react-router-dom";
import { MaterialIcon } from "./MaterialIcon";

interface AuthLayoutProps {
  children: React.ReactNode;
}

export const AuthLayout: React.FC<AuthLayoutProps> = ({ children }) => {
  const location = useLocation();
  const isLogin = location.pathname === "/login";
  const isHelp = location.pathname === "/help";

  return (
    <div className="bg-surface font-body-md text-on-surface min-h-screen flex flex-col">
      <header className="fixed top-0 w-full z-50 bg-surface/85 backdrop-blur-xl shadow-[0_1px_8px_rgba(44,30,22,0.04)]">
        <div className="h-16 w-full px-margin flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary-container flex items-center justify-center shadow-sm">
              <MaterialIcon
                name="coffee"
                className="text-secondary-fixed text-[20px]"
              />
            </div>
            <span className="font-headline-sm text-headline-sm tracking-tight text-primary leading-none">
              BrewDesk
            </span>
          </Link>

          <div className="flex items-center gap-4">
            {!isLogin && (
              <Link
                to="/help"
                className={`flex items-center gap-1.5 font-label-sm text-label-sm transition-colors ${
                  isHelp
                    ? "text-primary font-bold"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <MaterialIcon name="help_center" className="text-[18px]" />
                <span className="hidden sm:inline">Help &amp; Guides</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main
        key={location.pathname}
        className="w-full pt-20 flex-1 bg-surface flex flex-col justify-center items-center py-space-xl px-margin animate-page-enter"
      >
        {children}
      </main>

      <footer className="w-full bg-surface-container-low shadow-[0_-1px_6px_rgba(44,30,22,0.03)] py-space-md">
        <div className="w-full px-margin flex flex-col sm:flex-row items-center justify-end gap-3 text-center sm:text-right">
          <div className="flex items-center gap-6 font-label-sm text-label-sm text-on-surface-variant">
            <span>Terms of Service</span>
            <span>Privacy Policy</span>
            <span>© 2026 BrewDesk Inc.</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
