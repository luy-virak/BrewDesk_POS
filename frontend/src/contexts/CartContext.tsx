import React, { createContext, useContext, useState } from "react";
import type { CartItem, MenuItem } from "../types";

interface CartContextValue {
  getCart: (shopSlug: string, tableNumber: number) => CartItem[];
  addToCart: (
    shopSlug: string,
    tableNumber: number,
    item: MenuItem,
    quantity: number,
    sugarSelection: string,
    iceLevel: string,
    specialNote: string
  ) => void;
  updateItemQty: (
    shopSlug: string,
    tableNumber: number,
    cartKey: string,
    delta: number
  ) => void;
  clearCart: (shopSlug: string, tableNumber: number) => void;
  getLastOrderId: (shopSlug: string, tableNumber: number) => number | null;
  setLastOrderId: (
    shopSlug: string,
    tableNumber: number,
    orderId: number | null
  ) => void;
}

const CartContext = createContext<CartContextValue | null>(null);

function cartStorageKey(shopSlug: string, tableNumber: number): string {
  return `brewdesk_cart_${shopSlug}_t${tableNumber}`;
}

function lastOrderKey(shopSlug: string, tableNumber: number): string {
  return `brewdesk_last_order_${shopSlug}_t${tableNumber}`;
}

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [, setTick] = useState(0);
  const bump = () => setTick((t) => t + 1);

  const getCart = (shopSlug: string, tableNumber: number): CartItem[] => {
    try {
      const raw = sessionStorage.getItem(cartStorageKey(shopSlug, tableNumber));
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  };

  const saveCart = (
    shopSlug: string,
    tableNumber: number,
    items: CartItem[]
  ) => {
    sessionStorage.setItem(
      cartStorageKey(shopSlug, tableNumber),
      JSON.stringify(items)
    );
    bump();
  };

  const addToCart = (
    shopSlug: string,
    tableNumber: number,
    menuItem: MenuItem,
    quantity: number,
    sugarSelection: string,
    iceLevel: string,
    specialNote: string
  ) => {
    const current = getCart(shopSlug, tableNumber);
    const normalizedNote = specialNote.trim();
    const key = `${menuItem.id}|${sugarSelection}|${iceLevel}|${normalizedNote}`;
    const existingIdx = current.findIndex((c) => c.cartKey === key);
    if (existingIdx >= 0) {
      current[existingIdx] = {
        ...current[existingIdx],
        quantity: current[existingIdx].quantity + quantity,
      };
    } else {
      current.push({
        cartKey: key,
        menuItem,
        quantity,
        sugarSelection,
        iceLevel,
        specialNote: normalizedNote,
      });
    }
    saveCart(shopSlug, tableNumber, current);
  };

  const updateItemQty = (
    shopSlug: string,
    tableNumber: number,
    cartKey: string,
    delta: number
  ) => {
    const current = getCart(shopSlug, tableNumber)
      .map((item) =>
        item.cartKey === cartKey
          ? { ...item, quantity: item.quantity + delta }
          : item
      )
      .filter((item) => item.quantity > 0);
    saveCart(shopSlug, tableNumber, current);
  };

  const clearCart = (shopSlug: string, tableNumber: number) => {
    sessionStorage.removeItem(cartStorageKey(shopSlug, tableNumber));
    bump();
  };

  const getLastOrderId = (
    shopSlug: string,
    tableNumber: number
  ): number | null => {
    const raw = sessionStorage.getItem(lastOrderKey(shopSlug, tableNumber));
    return raw ? Number(raw) : null;
  };

  const setLastOrderId = (
    shopSlug: string,
    tableNumber: number,
    orderId: number | null
  ) => {
    if (orderId === null) {
      sessionStorage.removeItem(lastOrderKey(shopSlug, tableNumber));
    } else {
      sessionStorage.setItem(
        lastOrderKey(shopSlug, tableNumber),
        String(orderId)
      );
    }
    bump();
  };

  return (
    <CartContext.Provider
      value={{
        getCart,
        addToCart,
        updateItemQty,
        clearCart,
        getLastOrderId,
        setLastOrderId,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
