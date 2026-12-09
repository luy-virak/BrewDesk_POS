import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { MaterialIcon } from "../components/MaterialIcon";
import { useAuth } from "../contexts/AuthContext";
import { formatFirebaseAuthError } from "../lib/firebase";

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    session,
    shop,
    loading,
    signInWithGmail,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
  } = useAuth();

  const [mode, setMode] = useState<"signin" | "signup">(() =>
    searchParams.get("mode") === "signup" ? "signup" : "signin"
  );

  useEffect(() => {
    const paramMode = searchParams.get("mode");
    if (paramMode === "signup") setMode("signup");
    else if (paramMode === "signin") setMode("signin");
  }, [searchParams]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [resetCooldown, setResetCooldown] = useState(0);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);
  const [honeypot, setHoneypot] = useState("");
  const [isLeaving, setIsLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [popupNotice, setPopupNotice] = useState<{
    title: string;
    message: string;
    tone: "info" | "success" | "error";
  } | null>(null);

  const noticeTimerRef = useRef<number | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);

  const showPopupNotice = (
    title: string,
    message: string,
    tone: "info" | "success" | "error" = "info"
  ) => {
    setPopupNotice({ title, message, tone });
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setPopupNotice(null);
    }, 4500);
  };

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const t = window.setInterval(
      () => setLockoutSeconds((s) => Math.max(0, s - 1)),
      1000
    );
    return () => window.clearInterval(t);
  }, [lockoutSeconds]);

  useEffect(() => {
    if (resetCooldown <= 0) return;
    const t = window.setInterval(
      () => setResetCooldown((s) => Math.max(0, s - 1)),
      1000
    );
    return () => window.clearInterval(t);
  }, [resetCooldown]);

  useEffect(() => {
    if (!loading && !submitting && session) {
      navigate(shop ? "/barista/orders" : "/onboarding", { replace: true });
    }
  }, [loading, submitting, session, shop, navigate]);

  const routeAfterLogin = async (foundShop: unknown) => {
    setIsLeaving(true);
    await new Promise((resolve) => setTimeout(resolve, 220));
    navigate(foundShop ? "/barista/orders" : "/onboarding", { replace: true });
  };

  // Real Google OAuth Popup via Firebase Authentication
  const handleRealGmailLogin = async () => {
    setError(null);
    setPopupNotice(null);
    setSubmitting(true);
    try {
      const found = await signInWithGmail();
      await routeAfterLogin(found);
    } catch (err) {
      const code =
        err && typeof err === "object" && "code" in err
          ? String((err as { code: unknown }).code)
          : "";
      const rawMsg = err instanceof Error ? err.message : "";
      if (
        code === "auth/popup-closed-by-user" ||
        code === "auth/cancelled-popup-request" ||
        rawMsg.includes("popup-closed-by-user") ||
        rawMsg.includes("cancelled-popup-request")
      ) {
        showPopupNotice(
          "Sign-in cancelled",
          "You closed the Google sign-in window. Click Continue with Gmail whenever you're ready.",
          "info"
        );
      } else if (
        code === "auth/popup-blocked" ||
        rawMsg.includes("popup-blocked")
      ) {
        showPopupNotice(
          "Pop-up blocked",
          "Please allow pop-ups in your browser to sign in with Gmail.",
          "error"
        );
      } else {
        showPopupNotice(
          "Google sign-in failed",
          formatFirebaseAuthError(err),
          "error"
        );
      }
      setSubmitting(false);
    }
  };

  // Real Email & Password Sign In / Create Account via Firebase Authentication
  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPopupNotice(null);

    // Silent honeypot guard against automated form-filling bots
    if (honeypot.trim().length > 0) {
      return;
    }

    if (lockoutSeconds > 0) {
      setError(
        `Too many attempts. Please wait ${lockoutSeconds}s before trying again.`
      );
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }
    if (mode === "signup" && password !== confirmPassword) {
      setError("Passwords do not match. Please re-enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      const found =
        mode === "signin"
          ? await signInWithEmail(trimmedEmail, password)
          : await signUpWithEmail(trimmedEmail, password);
      setFailedAttempts(0);
      await routeAfterLogin(found);
    } catch (err) {
      const nextFails = failedAttempts + 1;
      setFailedAttempts(nextFails);
      if (nextFails >= 5) {
        const cooldown = Math.min(120, 30 * Math.pow(2, Math.floor((nextFails - 5) / 3)));
        setLockoutSeconds(cooldown);
        setError(
          `Too many failed attempts. Please wait ${cooldown} seconds before trying again.`
        );
      } else {
        setError(formatFirebaseAuthError(err));
      }
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    setError(null);
    if (resetCooldown > 0) {
      showPopupNotice(
        "Please wait",
        `You can request another password reset email in ${resetCooldown}s.`,
        "info"
      );
      return;
    }
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError("Enter your email address first, then click Forgot password.");
      emailInputRef.current?.focus();
      return;
    }
    setResettingPassword(true);
    try {
      await sendPasswordReset(trimmedEmail);
      setResetCooldown(60);
      showPopupNotice(
        "Reset email sent",
        `We sent a password reset link to ${trimmedEmail}. Check your inbox or spam folder.`,
        "success"
      );
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setResettingPassword(false);
    }
  };

  const switchMode = (nextMode: "signin" | "signup") => {
    setMode(nextMode);
    setError(null);
    setConfirmPassword("");
  };

  return (
    <AuthLayout>
      {/* Smooth Floating Toast Popup */}
      {popupNotice && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-2rem)] max-w-md animate-scale-in">
          <div
            role="status"
            className={`rounded-2xl px-4 py-3.5 shadow-xl border backdrop-blur-md flex items-start gap-3 ${
              popupNotice.tone === "error"
                ? "bg-error-container/95 text-on-error-container border-error/20"
                : popupNotice.tone === "success"
                ? "bg-emerald-50/95 text-emerald-950 border-emerald-200"
                : "bg-surface-container-lowest/95 text-primary border-outline-variant/50"
            }`}
          >
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                popupNotice.tone === "error"
                  ? "bg-error/15 text-error"
                  : popupNotice.tone === "success"
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-secondary-fixed text-on-secondary-fixed"
              }`}
            >
              <MaterialIcon
                name={
                  popupNotice.tone === "error"
                    ? "error_outline"
                    : popupNotice.tone === "success"
                    ? "mark_email_read"
                    : "info"
                }
                className="text-[19px]"
              />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-title-md text-sm font-bold leading-snug">
                {popupNotice.title}
              </p>
              <p className="font-body-md text-xs opacity-85 mt-0.5 leading-relaxed">
                {popupNotice.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPopupNotice(null)}
              aria-label="Dismiss notification"
              className="w-7 h-7 rounded-full hover:bg-primary/10 flex items-center justify-center shrink-0 transition-colors"
            >
              <MaterialIcon name="close" className="text-[17px]" />
            </button>
          </div>
        </div>
      )}

      <div
        className={`w-full max-w-5xl mx-auto flex flex-col items-center justify-center relative transition-opacity duration-200 ease-out ${
          isLeaving ? "opacity-0 pointer-events-none" : "opacity-100"
        }`}
      >
        {/* Ambient Warm Glow Accents */}
        <div className="absolute -top-16 -left-12 w-96 h-96 rounded-full bg-secondary-fixed/40 blur-3xl pointer-events-none -z-10" />
        <div className="absolute -bottom-16 -right-12 w-96 h-96 rounded-full bg-primary-fixed/40 blur-3xl pointer-events-none -z-10" />

        {/* Dual-Card Elevated Experience (items-start keeps left card steady while right card smoothly expands) */}
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-gutter items-start">
          {/* Left Column: Visual Storytelling & Live Ticket Preview */}
          <div className="hidden lg:flex lg:col-span-5 lg:min-h-[540px] flex-col justify-between p-space-lg rounded-xl bg-primary-container text-on-primary shadow-xl relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-b from-primary-container via-primary-container/95 to-primary opacity-95" />
            <div className="absolute -right-20 -bottom-20 w-80 h-80 rounded-full bg-secondary-container/15 blur-2xl" />

            <div className="relative z-10 flex flex-col gap-space-md">
              <div className="mt-4">
                <h2 className="font-headline-lg text-headline-lg text-inverse-on-surface leading-tight">
                  Master your morning rush with craft precision.
                </h2>
                <p className="font-body-md text-body-md text-on-primary-container mt-2">
                  Unified table orders, pour-over queues, and instant batch
                  settling built for artisan roasters.
                </p>
              </div>

              {/* Mini POS Live Ticket Preview */}
              <div className="mt-4 p-space-md rounded-lg bg-surface/10 backdrop-blur-md flex flex-col gap-3 shadow-inner">
                <div className="flex items-center justify-between font-label-sm text-label-sm">
                  <div className="flex items-center gap-2 text-inverse-on-surface">
                    <MaterialIcon
                      name="table_restaurant"
                      className="text-[16px] text-secondary-fixed"
                    />
                    <span className="font-title-md text-title-md">
                      Table 04 • Courtyard
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-secondary-container text-primary font-label-sm text-label-sm">
                    Prepped
                  </span>
                </div>
                <div className="flex flex-col gap-1.5 font-body-md text-body-md text-inverse-on-surface/90 pt-1 tabular-nums">
                  <div className="flex justify-between items-center text-sm">
                    <span>1× Gesha Natural Pour-over (V60)</span>
                    <span className="font-label-sm text-label-sm text-secondary-fixed-dim">
                      $6.50
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span>2× Oat Flat White (Single Origin)</span>
                    <span className="font-label-sm text-label-sm text-secondary-fixed-dim">
                      $11.00
                    </span>
                  </div>
                </div>
                <div className="pt-2 flex items-center justify-between text-xs text-on-primary-container tabular-nums">
                  <span className="flex items-center gap-1">
                    <MaterialIcon name="timer" className="text-[14px]" /> 2m 14s
                    elapsed
                  </span>
                  <span className="font-label-sm text-label-sm text-on-primary">
                    Total: $17.50
                  </span>
                </div>
              </div>
            </div>

            <div className="relative z-10 pt-space-lg flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-surface-container-lowest/10 flex items-center justify-center text-secondary-fixed">
                <MaterialIcon name="storefront" className="text-[26px]" />
              </div>
              <div className="flex flex-col">
                <span className="font-title-md text-title-md text-inverse-on-surface">
                  Roast &amp; Steam Co.
                </span>
                <span className="font-label-sm text-label-sm text-on-primary-container">
                  Flagship Café • 14 Active Tables
                </span>
              </div>
            </div>
          </div>

          {/* Right Column: Authentication Card */}
          <div className="lg:col-span-7 bg-surface-container-lowest rounded-xl shadow-xl p-space-md sm:p-space-xl flex flex-col justify-between transition-all duration-300 ease-out">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-primary-fixed flex items-center justify-center shadow-sm">
                    <MaterialIcon
                      name="local_cafe"
                      className="text-primary text-[28px]"
                    />
                  </div>
                  <div className="flex flex-col">
                    <span className="font-label-sm text-label-sm text-secondary uppercase tracking-wider">
                      BrewDesk Portal
                    </span>
                    <h1 className="font-headline-md text-headline-md text-primary leading-tight">
                      {mode === "signin" ? "Welcome back" : "Create your account"}
                    </h1>
                  </div>
                </div>
              </div>

              <p className="font-body-md text-body-md text-on-surface-variant mt-3">
                If you already have an account, you can Continue with Gmail or
                Sign in with your email address and password.
              </p>

              {error && (
                <div className="mt-4 p-3 rounded-xl bg-error-container text-on-error-container font-label-sm text-label-sm flex items-start gap-2 animate-fade-in">
                  <MaterialIcon
                    name="error_outline"
                    className="text-[18px] shrink-0 mt-0.5"
                  />
                  <span>{error}</span>
                </div>
              )}

              {/* Primary Real Gmail Login Button */}
              <div className="mt-space-lg">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleRealGmailLogin}
                  className="w-full h-12 px-space-md rounded-full bg-surface-container-low hover:bg-surface-container active:scale-[0.99] transition-all flex items-center justify-center gap-3 shadow-sm text-on-surface cursor-pointer disabled:opacity-60"
                >
                  <svg className="w-5 h-5" viewBox="0 0 24 24">
                    <path
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      fill="#4285F4"
                    />
                    <path
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      fill="#34A853"
                    />
                    <path
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      fill="#FBBC05"
                    />
                    <path
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      fill="#EA4335"
                    />
                  </svg>
                  <span className="font-title-md text-title-md text-on-surface">
                    Continue with Gmail
                  </span>
                </button>
              </div>

              {/* Stylized Divider */}
              <div className="relative flex py-5 items-center">
                <div className="flex-grow bg-surface-variant h-px" />
                <span className="flex-shrink mx-4 font-label-sm text-label-sm text-outline tracking-wider uppercase">
                  or continue with email
                </span>
                <div className="flex-grow bg-surface-variant h-px" />
              </div>

              {/* Smooth Sliding Sign In / Create Account Toggle */}
              <div className="relative grid grid-cols-2 p-1 bg-surface-container-low rounded-xl mb-5">
                <div
                  aria-hidden="true"
                  className="absolute top-1 bottom-1 left-1 w-[calc(50%-0.25rem)] rounded-lg bg-surface-container-lowest shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none"
                  style={{
                    transform:
                      mode === "signin" ? "translateX(0%)" : "translateX(100%)",
                  }}
                />
                <button
                  type="button"
                  onClick={() => switchMode("signin")}
                  className={`relative z-10 py-2 text-center font-label-sm text-label-sm rounded-lg transition-colors duration-200 cursor-pointer ${
                    mode === "signin"
                      ? "text-primary font-bold"
                      : "text-on-surface-variant hover:text-primary font-medium"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => switchMode("signup")}
                  className={`relative z-10 py-2 text-center font-label-sm text-label-sm rounded-lg transition-colors duration-200 cursor-pointer ${
                    mode === "signup"
                      ? "text-primary font-bold"
                      : "text-on-surface-variant hover:text-primary font-medium"
                  }`}
                >
                  Create Account
                </button>
              </div>

              {/* Email & Password Form */}
              <form className="space-y-4" onSubmit={handleEmailSubmit}>
                {/* Hidden bot honeypot */}
                <input
                  type="text"
                  name="company_website"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  className="sr-only"
                />
                <div>
                  <label
                    htmlFor="owner-email"
                    className="block font-label-sm text-label-sm text-on-surface-variant mb-1.5"
                  >
                    Email Address
                  </label>
                  <div className="relative">
                    <input
                      ref={emailInputRef}
                      id="owner-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="you@cafe.com"
                      className="w-full bg-surface-container-low text-on-surface placeholder:text-on-surface/30 font-body-md text-body-md px-3.5 py-2.5 pr-10 rounded-lg focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary-container transition-all duration-200"
                    />
                    <MaterialIcon
                      name="mail"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-outline text-[18px] pointer-events-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="owner-password"
                      className="block font-label-sm text-label-sm text-on-surface-variant"
                    >
                      Password
                    </label>
                    {mode === "signin" && (
                      <button
                        type="button"
                        disabled={resettingPassword || resetCooldown > 0}
                        onClick={() => void handleForgotPassword()}
                        className="font-label-sm text-xs font-semibold text-secondary hover:underline cursor-pointer disabled:opacity-50"
                      >
                        {resettingPassword
                          ? "Sending..."
                          : resetCooldown > 0
                          ? `Resend in ${resetCooldown}s`
                          : "Forgot password?"}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="owner-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={6}
                      autoComplete={
                        mode === "signin" ? "current-password" : "new-password"
                      }
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="Enter your password"
                      className="w-full bg-surface-container-low text-on-surface placeholder:text-on-surface/30 font-body-md text-body-md px-3.5 py-2.5 pr-11 rounded-lg focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary-container transition-all duration-200"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center text-outline hover:text-primary transition-colors"
                    >
                      <MaterialIcon
                        name={showPassword ? "visibility_off" : "visibility"}
                        className="text-[19px]"
                      />
                    </button>
                  </div>
                </div>

                {/* Smoothly expanding Confirm Password row for Create Account */}
                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    mode === "signup"
                      ? "grid-rows-[1fr] opacity-100"
                      : "grid-rows-[0fr] opacity-0 pointer-events-none !mt-0"
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="pt-1">
                      <label
                        htmlFor="owner-confirm-password"
                        className="block font-label-sm text-label-sm text-on-surface-variant mb-1.5"
                      >
                        Confirm Password
                      </label>
                      <input
                        id="owner-confirm-password"
                        type={showPassword ? "text" : "password"}
                        required={mode === "signup"}
                        disabled={mode !== "signup"}
                        minLength={6}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="Re-enter your password"
                        className="w-full bg-surface-container-low text-on-surface placeholder:text-on-surface/30 font-body-md text-body-md px-3.5 py-2.5 rounded-lg focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary-container transition-all duration-200"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || lockoutSeconds > 0}
                  className="w-full h-12 rounded-full bg-primary-container hover:bg-primary text-on-primary font-title-md text-title-md tracking-wide active:scale-[0.98] transition-all flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-60"
                >
                  {lockoutSeconds > 0 ? (
                    <span>Wait {lockoutSeconds}s...</span>
                  ) : submitting ? (
                    <>
                      <span className="w-4 h-4 border-2 border-on-primary/30 border-t-on-primary rounded-full animate-spin" />
                      <span>
                        {mode === "signin"
                          ? "Signing in..."
                          : "Creating account..."}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>
                        {mode === "signin" ? "Sign In" : "Create Account"}
                      </span>
                      <MaterialIcon
                        name="arrow_forward"
                        className="text-[20px]"
                      />
                    </>
                  )}
                </button>
              </form>
            </div>

            <div className="pt-5 mt-6 border-t border-surface-container flex items-center justify-center text-xs text-on-surface-variant">
              <button
                type="button"
                onClick={() =>
                  switchMode(mode === "signin" ? "signup" : "signin")
                }
                className="font-semibold text-secondary hover:underline cursor-pointer"
              >
                {mode === "signin"
                  ? "New café? Create account"
                  : "Already have an account? Sign in"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </AuthLayout>
  );
};
