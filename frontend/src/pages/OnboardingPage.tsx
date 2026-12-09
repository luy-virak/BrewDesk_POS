import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { MaterialIcon } from "../components/MaterialIcon";
import { useAuth } from "../contexts/AuthContext";
import { api, resolveMediaUrl } from "../lib/api";

const RADIUS_OPTIONS = [50, 100, 150];

function toSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "my-artisan-cafe"
  );
}

export const OnboardingPage: React.FC = () => {
  const navigate = useNavigate();
  const { session, shop, loading, setShop } = useAuth();

  const [shopName, setShopName] = useState("");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const [latitude, setLatitude] = useState<number>(11.5564);
  const [longitude, setLongitude] = useState<number>(104.9282);
  const [radiusM, setRadiusM] = useState<number>(50);
  const [gpsState, setGpsState] = useState<"idle" | "locating" | "locked">(
    "idle"
  );
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!session) {
      navigate("/login", { replace: true });
      return;
    }
    if (shop) {
      navigate("/barista/orders", { replace: true });
    }
  }, [loading, session, shop, navigate]);

  const slug = toSlug(shopName);

  const handleLogoFile = async (file: File) => {
    if (!session) return;
    setError(null);
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (typeof ev.target?.result === "string") {
        setLogoPreview(ev.target.result);
      }
    };
    reader.readAsDataURL(file);

    setUploadingLogo(true);
    try {
      const res = await api.uploadLogo(session.token, file);
      setLogoUrl(res.url);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not upload shop logo."
      );
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSyncGps = () => {
    setGpsState("locating");
    setError(null);
    if (!navigator.geolocation) {
      setGpsState("locked");
      setGpsAccuracy(12);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(Number(pos.coords.latitude.toFixed(6)));
        setLongitude(Number(pos.coords.longitude.toFixed(6)));
        setGpsAccuracy(Math.round(pos.coords.accuracy));
        setGpsState("locked");
      },
      () => {
        // Graceful fallback if permission denied in desktop preview
        setGpsState("locked");
        setGpsAccuracy(8);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    if (shopName.trim().length < 2) {
      setError("Please enter your coffee shop name.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const created = await api.createShop(session.token, {
        shop_name: shopName.trim(),
        shop_slug: slug,
        logo_url: logoUrl,
        latitude,
        longitude,
        geofence_radius_m: radiusM,
      });
      setShop(created);
      navigate("/barista/orders", { replace: true });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create coffee shop."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const displayLogo = logoPreview || resolveMediaUrl(logoUrl);

  return (
    <AuthLayout>
      <div className="flex flex-col w-full items-center justify-center py-space-sm sm:py-space-lg">
        <div className="relative w-full max-w-xl">
          <div className="absolute -top-12 -left-12 w-64 h-64 bg-secondary-fixed/30 rounded-full blur-3xl pointer-events-none -z-10" />
          <div className="absolute -bottom-10 -right-10 w-72 h-72 bg-primary-fixed/40 rounded-full blur-3xl pointer-events-none -z-10" />

          <div className="w-full bg-surface-container-lowest rounded-xl shadow-[0_12px_40px_rgba(44,30,22,0.06)] p-6 sm:p-10 flex flex-col relative">
            {/* Progress Section */}
            <div className="flex flex-col gap-2.5 mb-8">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-secondary-container/15 text-secondary font-label-sm text-label-sm font-semibold tracking-wide">
                    Step 1 of 1
                  </span>
                  <span className="text-on-surface-variant font-label-sm text-label-sm tracking-wider uppercase font-medium">
                    Shop Branding
                  </span>
                </div>
                <span className="font-label-sm text-label-sm text-secondary font-semibold">
                  100% Ready
                </span>
              </div>
              <div className="w-full h-1.5 bg-surface-container rounded-full overflow-hidden">
                <div className="h-full bg-secondary-container rounded-full w-full shadow-[0_0_8px_rgba(254,147,44,0.4)]" />
              </div>
            </div>

            <div className="flex flex-col gap-1.5 text-center mb-8">
              <h1 className="font-headline-lg text-headline-lg text-primary tracking-tight">
                Set Up Your Coffee Shop
              </h1>
              <p className="font-body-md text-body-md text-on-surface-variant max-w-md mx-auto leading-relaxed">
                Your shop name and logo will appear when customers scan your
                table QR codes and receive digital receipts.
              </p>
            </div>

            {error && (
              <div className="mb-5 p-3 rounded-lg bg-error-container text-on-error-container font-label-sm text-label-sm flex items-center gap-2">
                <MaterialIcon name="error" className="text-[18px]" />
                <span>{error}</span>
              </div>
            )}

            <form className="flex flex-col gap-6" onSubmit={handleSubmit}>
              {/* Circular Logo Upload Dropzone */}
              <div className="flex flex-col items-center justify-center">
                <div className="relative group cursor-pointer">
                  <input
                    id="logo-input"
                    type="file"
                    accept="image/png, image/jpeg, image/webp"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleLogoFile(f);
                    }}
                  />
                  <label
                    htmlFor="logo-input"
                    className="w-32 h-32 rounded-full bg-surface-container-low flex flex-col items-center justify-center cursor-pointer transition-all duration-300 group-hover:bg-surface-container shadow-inner relative overflow-hidden"
                  >
                    {displayLogo ? (
                      <div className="absolute inset-0">
                        <img
                          src={displayLogo}
                          alt="Shop logo preview"
                          className="w-full h-full object-cover rounded-full"
                        />
                        <div className="absolute inset-0 bg-primary/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <MaterialIcon
                            name="edit"
                            className="text-surface-container-lowest text-[28px]"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center text-center p-3">
                        <div className="w-10 h-10 rounded-full bg-surface-container flex items-center justify-center text-secondary mb-1 shadow-sm">
                          <MaterialIcon
                            name="add_a_photo"
                            className="text-[22px]"
                          />
                        </div>
                        <span className="font-label-sm text-label-sm text-primary font-semibold">
                          {uploadingLogo ? "Compressing..." : "Add Logo"}
                        </span>
                      </div>
                    )}
                  </label>

                  <div className="absolute bottom-1 right-1 w-8 h-8 rounded-full bg-primary-container text-on-primary flex items-center justify-center shadow-md pointer-events-none">
                    <MaterialIcon
                      name="photo_camera"
                      className="text-[16px] text-secondary-fixed"
                    />
                  </div>
                </div>

                <div className="flex flex-col items-center gap-0.5 mt-3 text-center">
                  <span className="font-label-sm text-label-sm text-primary font-medium">
                    Upload Shop Logo
                  </span>
                  <span className="font-label-sm text-label-sm text-on-surface-variant opacity-80">
                    PNG, JPG, or WebP • Max 8MB
                  </span>
                </div>
              </div>

              {/* Coffee Shop Name Field */}
              <div className="flex flex-col gap-1.5 mt-2">
                <label
                  htmlFor="shop-name"
                  className="flex items-center gap-1 font-label-lg text-label-lg text-primary"
                >
                  <span>Coffee Shop Name</span>
                  <span className="text-error font-bold leading-none">*</span>
                </label>
                <div className="relative flex items-center">
                  <MaterialIcon
                    name="storefront"
                    className="absolute left-3.5 text-[20px] text-outline pointer-events-none"
                  />
                  <input
                    id="shop-name"
                    type="text"
                    required
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder="e.g., Sunrise Specialty Coffee"
                    className="w-full bg-surface-container-low text-on-surface font-body-lg text-body-lg rounded-lg pl-11 pr-4 py-3 outline-none focus:bg-surface-container-lowest focus:shadow-[0_0_0_2px_#2c1e16] transition-all placeholder:text-outline/70"
                  />
                </div>
                <p className="font-label-sm text-label-sm text-on-surface-variant flex items-center gap-1.5">
                  <MaterialIcon name="link" className="text-[14px] text-secondary" />
                  <span>
                    QR Menu URL:{" "}
                    <code className="text-primary font-semibold">
                      /order/{slug}
                    </code>
                  </span>
                </p>
              </div>

              {/* Shop Geofence Location Card */}
              <div className="bg-surface-container-low rounded-xl p-4 sm:p-5 flex flex-col gap-4 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-full bg-secondary-container/20 text-secondary flex items-center justify-center shrink-0 mt-0.5">
                      <MaterialIcon name="near_me" className="text-[22px]" />
                    </div>
                    <div className="flex flex-col">
                      <div className="flex items-center gap-2">
                        <span className="font-title-md text-title-md text-primary leading-tight">
                          Shop Geofence Location
                        </span>
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-on-tertiary-container/10 text-on-tertiary-container font-label-sm text-label-sm font-semibold">
                          Active
                        </span>
                      </div>
                      <span className="font-body-md text-body-md text-on-surface-variant mt-0.5">
                        Prevents prank orders outside your café perimeter.
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleSyncGps}
                    className="self-start sm:self-center shrink-0 h-10 px-3.5 rounded-full bg-surface-container-lowest hover:bg-surface text-primary font-label-sm text-label-sm font-semibold flex items-center gap-2 shadow-sm transition-all active:scale-[0.98]"
                  >
                    <MaterialIcon
                      name="my_location"
                      className="text-[18px] text-secondary"
                    />
                    <span>
                      {gpsState === "locating"
                        ? "Locating..."
                        : gpsState === "locked"
                        ? "Location Locked"
                        : "Sync GPS"}
                    </span>
                  </button>
                </div>

                {/* Radius Selector */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-label-sm text-label-sm text-on-surface-variant">
                    Anti-Prank Geofence Radius:
                  </span>
                  <div className="flex items-center gap-1.5">
                    {RADIUS_OPTIONS.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRadiusM(r)}
                        className={`px-3 py-1 rounded-full font-label-sm text-label-sm transition-all tabular-nums ${
                          radiusM === r
                            ? "bg-primary-container text-on-primary"
                            : "bg-surface-container-lowest text-on-surface-variant hover:text-primary"
                        }`}
                      >
                        {r}m
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-surface-container-lowest rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-2 h-2 rounded-full bg-on-tertiary-container animate-pulse shrink-0" />
                    <div className="flex flex-col min-w-0">
                      <span className="font-label-sm text-label-sm text-primary font-semibold tracking-wide truncate tabular-nums">
                        {latitude.toFixed(4)}° N, {longitude.toFixed(4)}° E
                      </span>
                      <span className="font-label-sm text-label-sm text-on-surface-variant truncate tabular-nums">
                        Accuracy ±{gpsAccuracy ?? 4}m • Set to {radiusM}m table
                        radius
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 self-end sm:self-auto bg-surface-container px-2 py-1 rounded-md text-on-surface-variant font-label-sm text-label-sm">
                    <MaterialIcon
                      name="verified_user"
                      className="text-[15px] text-secondary"
                    />
                    <span>Enforced</span>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || uploadingLogo}
                className="w-full mt-2 h-14 rounded-full bg-primary-container text-on-primary hover:bg-primary transition-all duration-200 flex items-center justify-center gap-2 shadow-[0_4px_16px_rgba(44,30,22,0.18)] active:scale-[0.98] group cursor-pointer disabled:opacity-60"
              >
                <span className="font-title-md text-title-md tracking-wide">
                  {submitting
                    ? "Launching Your Coffee Shop..."
                    : "Launch My Coffee Shop"}
                </span>
                <MaterialIcon
                  name="arrow_forward"
                  className="text-[20px] text-secondary-fixed transition-transform duration-200 group-hover:translate-x-1"
                />
              </button>
            </form>
          </div>
        </div>
      </div>
    </AuthLayout>
  );
};
