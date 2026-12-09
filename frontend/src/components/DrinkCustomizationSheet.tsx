import React, { useEffect, useState } from "react";
import { resolveMediaUrl } from "../lib/api";
import type { MenuItem } from "../types";
import { MaterialIcon } from "./MaterialIcon";

const SUGAR_PERCENT_OPTIONS = [
  "0%",
  "10%",
  "25%",
  "50%",
  "70%",
  "75%",
  "100%",
  "125%",
];

const ICE_OPTIONS = ["Less Ice", "Normal", "Extra Ice"];

interface DrinkCustomizationSheetProps {
  item: MenuItem | null;
  onClose: () => void;
  onAdd: (
    item: MenuItem,
    quantity: number,
    sugarSelection: string,
    iceLevel: string,
    specialNote: string
  ) => void;
}

export const DrinkCustomizationSheet: React.FC<
  DrinkCustomizationSheetProps
> = ({ item, onClose, onAdd }) => {
  const [cupCount, setCupCount] = useState(1);
  const [sugarPct, setSugarPct] = useState("100%");
  const [packetCount, setPacketCount] = useState(1);
  const [iceLevel, setIceLevel] = useState("Normal");
  const [specialNote, setSpecialNote] = useState("");

  useEffect(() => {
    if (item) {
      setCupCount(1);
      setSugarPct("100%");
      setPacketCount(1);
      setIceLevel("Normal");
      setSpecialNote("");
    }
  }, [item]);

  if (!item) return null;

  const isPastry = item.category.toLowerCase().includes("pastry") || item.category === "Pastries";
  const isHot = item.category.toLowerCase().includes("hot");

  const getSugarValue = (): string => {
    if (item.sugar_type === "none") return "None";
    if (item.sugar_type === "packets") {
      return packetCount === 0
        ? "0 Sugar Packets"
        : `${packetCount} Sugar ${packetCount === 1 ? "Packet" : "Packets"}`;
    }
    return sugarPct;
  };

  const total = (item.price * cupCount).toFixed(2);

  const handleConfirm = () => {
    onAdd(
      item,
      cupCount,
      getSugarValue(),
      isPastry ? "Warm / Room" : isHot ? "Hot" : iceLevel,
      specialNote
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-primary/45 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-surface-container-lowest rounded-2xl shadow-2xl flex flex-col overflow-hidden max-h-[86dvh] animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-margin pt-space-lg pb-space-lg flex flex-col gap-space-md overflow-y-auto no-scrollbar">
          {/* Top Drink Header */}
          <div className="flex items-center gap-space-md">
            <div className="relative w-16 h-16 rounded-xl overflow-hidden shrink-0 shadow-sm bg-surface-container flex items-center justify-center">
              {item.image_url ? (
                <img
                  src={resolveMediaUrl(item.image_url)}
                  alt={item.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <MaterialIcon
                  name="local_cafe"
                  className="text-[28px] text-outline/60"
                />
              )}
            </div>
            <div className="flex flex-col min-w-0 flex-1">
              {item.is_popular && (
                <div className="flex items-center gap-space-xs">
                  <span className="px-2 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-sm text-label-sm">
                    Barista Pick
                  </span>
                </div>
              )}
              <h2 className="font-headline-lg-mobile text-headline-lg-mobile text-on-surface mt-0.5 truncate">
                {item.name}
              </h2>
              <p className="font-title-md text-title-md text-secondary tabular-nums">
                ${item.price.toFixed(2)}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close customization"
              className="w-11 h-11 rounded-full bg-surface-container-low text-on-surface-variant flex items-center justify-center shrink-0 active:scale-95 transition-transform"
            >
              <MaterialIcon name="close" className="text-[20px]" />
            </button>
          </div>

          {/* Number of Cups */}
          <div className="flex items-center justify-between bg-surface-container-low rounded-xl p-space-md">
            <div className="flex flex-col">
              <span className="font-title-md text-title-md text-on-surface">
                {isPastry ? "Quantity" : "Number of Cups"}
              </span>
              <span className="font-body-md text-body-md text-on-surface-variant truncate max-w-[180px]">
                {item.description || "Freshly prepared to order"}
              </span>
            </div>
            <div className="flex items-center gap-space-sm bg-surface-container-lowest rounded-full p-1 shadow-sm">
              <button
                type="button"
                aria-label="Decrease cups"
                onClick={() => setCupCount((c) => Math.max(1, c - 1))}
                className="w-11 h-11 rounded-full bg-surface-container-low text-on-surface flex items-center justify-center active:scale-95 transition-transform"
              >
                <MaterialIcon name="remove" className="text-[20px]" />
              </button>
              <span className="w-8 text-center font-headline-sm text-headline-sm text-on-surface tabular-nums">
                {cupCount}
              </span>
              <button
                type="button"
                aria-label="Increase cups"
                onClick={() => setCupCount((c) => Math.min(12, c + 1))}
                className="w-11 h-11 rounded-full bg-primary-container text-on-primary flex items-center justify-center active:scale-95 transition-transform"
              >
                <MaterialIcon name="add" className="text-[20px]" />
              </button>
            </div>
          </div>

          {/* Sugar Selection (Per-Drink Mode) */}
          {item.sugar_type === "percentage" && (
            <div className="flex flex-col gap-space-sm">
              <div className="flex items-center justify-between">
                <span className="font-title-md text-title-md text-on-surface">
                  Sugar Level
                </span>
                <span className="font-label-sm text-label-sm text-secondary">
                  Percentage
                </span>
              </div>
              <div className="flex flex-wrap gap-space-sm">
                {SUGAR_PERCENT_OPTIONS.map((pct) => {
                  const selected = sugarPct === pct;
                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setSugarPct(pct)}
                      className={`min-h-[44px] px-4 rounded-full font-label-lg text-label-lg active:scale-95 transition-all tabular-nums ${
                        selected
                          ? "bg-primary-container text-on-primary shadow-sm"
                          : "bg-surface-container-low text-on-surface hover:bg-surface-container"
                      }`}
                    >
                      {pct}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {item.sugar_type === "packets" && (
            <div className="flex flex-col gap-space-sm">
              <div className="flex items-center justify-between">
                <span className="font-title-md text-title-md text-on-surface">
                  Sugar Packets
                </span>
                <span className="font-label-sm text-label-sm text-secondary">
                  Packets
                </span>
              </div>
              <div className="flex items-center justify-between bg-surface-container-low rounded-xl px-space-md py-space-sm">
                <div className="flex items-center gap-space-sm">
                  <MaterialIcon
                    name="grain"
                    className="text-secondary text-[20px]"
                  />
                  <span className="font-body-md text-body-md text-on-surface">
                    Raw Cane Sugar Packets
                  </span>
                </div>
                <div className="flex items-center gap-space-xs bg-surface-container-lowest rounded-full p-1 shadow-sm">
                  <button
                    type="button"
                    aria-label="Decrease sugar packets"
                    onClick={() => setPacketCount((p) => Math.max(0, p - 1))}
                    className="w-10 h-10 rounded-full bg-surface-container-low text-on-surface flex items-center justify-center active:scale-95 transition-transform"
                  >
                    <MaterialIcon name="remove" className="text-[18px]" />
                  </button>
                  <span className="w-8 text-center font-label-lg text-label-lg text-on-surface tabular-nums">
                    {packetCount}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase sugar packets"
                    onClick={() => setPacketCount((p) => Math.min(10, p + 1))}
                    className="w-10 h-10 rounded-full bg-primary-container text-on-primary flex items-center justify-center active:scale-95 transition-transform"
                  >
                    <MaterialIcon name="add" className="text-[18px]" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Ice Level (for Cold Drinks) */}
          {!isPastry && !isHot && (
            <div className="flex flex-col gap-space-sm">
              <span className="font-title-md text-title-md text-on-surface">
                Ice Level
              </span>
              <div className="grid grid-cols-3 gap-space-sm">
                {ICE_OPTIONS.map((opt) => {
                  const selected = iceLevel === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setIceLevel(opt)}
                      className={`min-h-[44px] px-3 rounded-full font-label-lg text-label-lg active:scale-95 transition-all ${
                        selected
                          ? "bg-primary-container text-on-primary shadow-sm"
                          : "bg-surface-container-low text-on-surface hover:bg-surface-container"
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Special Note */}
          <div className="flex flex-col gap-space-xs">
            <label
              htmlFor="special-note"
              className="font-title-md text-title-md text-on-surface"
            >
              Special Note{" "}
              <span className="font-body-md text-body-md text-on-surface-variant">
                (Optional)
              </span>
            </label>
            <input
              id="special-note"
              type="text"
              value={specialNote}
              onChange={(e) => setSpecialNote(e.target.value)}
              placeholder="e.g., extra hot, oat milk..."
              className="w-full min-h-[48px] px-space-md rounded-lg bg-surface-container-low text-on-surface placeholder:text-outline font-body-md text-body-md focus:outline-none focus:bg-surface-container transition-colors"
            />
          </div>

          {/* Primary CTA */}
          <button
            type="button"
            onClick={handleConfirm}
            className="w-full min-h-[52px] rounded-full bg-primary-container text-on-primary font-title-md text-title-md shadow-md flex items-center justify-center gap-space-sm active:scale-[0.98] transition-all tabular-nums"
          >
            <MaterialIcon name="shopping_bag" className="text-[20px]" />
            <span>Add to Order — ${total}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
