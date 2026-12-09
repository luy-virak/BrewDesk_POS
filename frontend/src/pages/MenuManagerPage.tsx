import React, { useCallback, useEffect, useMemo, useState } from "react";
import { DashboardLayout } from "../components/DashboardLayout";
import { MaterialIcon } from "../components/MaterialIcon";
import { useAuth } from "../contexts/AuthContext";
import { api, connectShopWs, resolveMediaUrl } from "../lib/api";
import { dashboardCache } from "../lib/dashboardCache";
import type { MenuItem, SugarType, WsEvent } from "../types";

const DEFAULT_CATEGORIES: Array<{ id: string; label: string }> = [
  { id: "Espresso & Hot", label: "Espresso & Hot" },
  { id: "Iced & Cold Brew", label: "Iced & Cold Brew" },
  { id: "Matcha & Teas", label: "Matcha & Teas" },
  { id: "Pastries & Bites", label: "Pastries & Bites" },
];

export const MenuManagerPage: React.FC = () => {
  const { session, shop } = useAuth();
  const [items, setItems] = useState<MenuItem[]>(
    () => dashboardCache.getMenu(shop?.id) ?? []
  );
  const [wsConnected, setWsConnected] = useState(false);

  const catStorageKey = `brewdesk_categories_v3_${shop?.id || "default"}`;
  const [savedCategories, setSavedCategories] = useState<
    Array<{ id: string; label: string }>
  >(() => {
    try {
      const raw = localStorage.getItem(
        `brewdesk_categories_v3_${shop?.id || "default"}`
      );
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (x): x is { id: string; label: string } =>
              Boolean(x) &&
              typeof x === "object" &&
              typeof (x as { id?: unknown }).id === "string" &&
              typeof (x as { label?: unknown }).label === "string"
          );
        }
      }
    } catch {
      // fallback to defaults
    }
    return DEFAULT_CATEGORIES;
  });

  const [addCategoryOpen, setAddCategoryOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [categoryToDelete, setCategoryToDelete] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [deletingCategory, setDeletingCategory] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<MenuItem | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);
  const [exitingItemIds, setExitingItemIds] = useState<Record<number, boolean>>(
    {}
  );
  const [catDropdownOpen, setCatDropdownOpen] = useState(false);
  const [catSearchQuery, setCatSearchQuery] = useState("");

  const allCategories = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();
    savedCategories.forEach((c) => {
      const key = c.id.trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, { id: c.id.trim(), label: c.label.trim() });
      }
    });
    items.forEach((item) => {
      const cat = (item.category || "").trim();
      const key = cat.toLowerCase();
      if (cat && !map.has(key)) {
        map.set(key, { id: cat, label: cat });
      }
    });
    return Array.from(map.values());
  }, [savedCategories, items]);

  const filterTabs = useMemo(
    () => [{ id: "all", label: "All Items" }, ...allCategories],
    [allCategories]
  );

  const filteredModalCategories = useMemo(() => {
    const q = catSearchQuery.trim().toLowerCase();
    if (!q) return allCategories;
    return allCategories.filter(
      (c) =>
        c.id.toLowerCase().includes(q) || c.label.toLowerCase().includes(q)
    );
  }, [allCategories, catSearchQuery]);

  const persistCategories = (next: Array<{ id: string; label: string }>) => {
    setSavedCategories(next);
    try {
      localStorage.setItem(catStorageKey, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newCategoryName.trim();
    if (!cleaned) {
      setCategoryError("Please enter a category name.");
      return;
    }
    if (cleaned.length > 40) {
      setCategoryError("Category name must be 40 characters or less.");
      return;
    }
    const exists = allCategories.some(
      (c) =>
        c.id.toLowerCase() === cleaned.toLowerCase() ||
        c.label.toLowerCase() === cleaned.toLowerCase()
    );
    if (exists) {
      setCategoryError("This category already exists.");
      return;
    }
    persistCategories([...allCategories, { id: cleaned, label: cleaned }]);
    setCategoryFilter(cleaned);
    setNewCategoryName("");
    setCategoryError(null);
  };

  const handleConfirmDeleteCategory = async () => {
    if (!categoryToDelete) return;
    setDeletingCategory(true);
    try {
      await handleRemoveCategory(categoryToDelete.id);
      setCategoryToDelete(null);
    } finally {
      setDeletingCategory(false);
    }
  };

  const handleRemoveCategory = async (catId: string) => {
    const remaining = allCategories.filter(
      (c) => c.id.toLowerCase() !== catId.toLowerCase()
    );
    const affectedItems = items.filter(
      (i) => i.category.toLowerCase() === catId.toLowerCase()
    );
    const fallbackCategory = remaining[0]?.id || "Uncategorized";
    if (affectedItems.length > 0 && session) {
      const updatedList = await Promise.all(
        affectedItems.map((item) =>
          api.updateMenuItem(session.token, item.id, {
            category: fallbackCategory,
          })
        )
      );
      const updatedById = new Map(updatedList.map((u) => [u.id, u]));
      setItems((prev) => {
        const nextItems = prev.map((m) => updatedById.get(m.id) ?? m);
        dashboardCache.setMenu(shop?.id, nextItems);
        return nextItems;
      });
    }
    persistCategories(remaining);
    if (categoryFilter === catId) {
      setCategoryFilter("all");
    }
    if (formCategory === catId) {
      setFormCategory(fallbackCategory);
    }
  };

  const [categoryFilter, setCategoryFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"default" | "price-asc" | "price-desc">(
    "default"
  );
  const [stockFilter, setStockFilter] = useState<"all" | "in" | "out">("all");

  const [editingPriceId, setEditingPriceId] = useState<number | null>(null);
  const [priceDraft, setPriceDraft] = useState("");

  // Modal state for Add / Edit Drink
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [formName, setFormName] = useState("");
  const [formDesc, setFormDesc] = useState("");
  const [formPrice, setFormPrice] = useState("");
  const [formCategory, setFormCategory] = useState("Iced Coffee");
  const [formSugarType, setFormSugarType] = useState<SugarType>("percentage");
  const [formImageUrl, setFormImageUrl] = useState("");
  const [formPopular, setFormPopular] = useState(false);
  const [formAvailable, setFormAvailable] = useState(true);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [savingForm, setSavingForm] = useState(false);

  const loadMenu = useCallback(async () => {
    if (!session) return;
    try {
      const list = await api.listMyMenu(session.token);
      setItems(list);
      dashboardCache.setMenu(shop?.id, list);
    } catch (err) {
      console.warn("Could not load menu items:", err);
    }
  }, [session, shop?.id]);

  useEffect(() => {
    void loadMenu();
  }, [loadMenu]);

  useEffect(() => {
    if (!shop?.shop_slug) return;
    return connectShopWs(shop.shop_slug, {
      onOpen: () => setWsConnected(true),
      onClose: () => setWsConnected(false),
      onMessage: (event) => {
        try {
          const msg = JSON.parse(event.data) as WsEvent<unknown>;
          if (msg.type === "MENU_UPDATED") {
            const updated = msg.payload as MenuItem;
            setItems((prev) => {
              const exists = prev.some((i) => i.id === updated.id);
              return exists
                ? prev.map((i) => (i.id === updated.id ? updated : i))
                : [...prev, updated];
            });
          } else if (msg.type === "MENU_DELETED") {
            const { id } = msg.payload as { id: number };
            setItems((prev) => prev.filter((i) => i.id !== id));
          }
        } catch {
          // ignore
        }
      },
    });
  }, [shop?.shop_slug]);

  const filteredItems = useMemo(() => {
    let list = [...items];
    if (categoryFilter !== "all") {
      list = list.filter((i) => i.category === categoryFilter);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          (i.description || "").toLowerCase().includes(q)
      );
    }
    if (stockFilter === "in") {
      list = list.filter((i) => i.is_available);
    } else if (stockFilter === "out") {
      list = list.filter((i) => !i.is_available);
    }
    if (sortBy === "price-asc") {
      list.sort((a, b) => a.price - b.price);
    } else if (sortBy === "price-desc") {
      list.sort((a, b) => b.price - a.price);
    }
    return list;
  }, [items, categoryFilter, searchQuery, sortBy, stockFilter]);

  const inStockCount = items.filter((i) => i.is_available).length;
  const outCount = items.length - inStockCount;

  const openAddModal = () => {
    setEditingItem(null);
    setFormName("");
    setFormDesc("");
    setFormPrice("");
    setFormCategory(allCategories[0]?.id || "Iced Coffee");
    setFormSugarType("percentage");
    setFormImageUrl("");
    setFormPopular(false);
    setFormAvailable(true);
    setCatDropdownOpen(false);
    setCatSearchQuery("");
    setModalOpen(true);
  };

  const openEditModal = (item: MenuItem) => {
    setEditingItem(item);
    setFormName(item.name);
    setFormDesc(item.description || "");
    setFormPrice(item.price.toFixed(2));
    setFormCategory(item.category);
    setFormSugarType(item.sugar_type);
    setFormImageUrl(item.image_url);
    setFormPopular(item.is_popular);
    setFormAvailable(item.is_available);
    setCatDropdownOpen(false);
    setCatSearchQuery("");
    setModalOpen(true);
  };

  const handlePhotoUpload = async (file: File) => {
    if (!session) return;
    setUploadingImg(true);
    try {
      const res = await api.uploadMenuImage(session.token, file);
      setFormImageUrl(res.url);
    } catch (err) {
      console.warn("Could not upload menu photo:", err);
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !formName.trim()) return;
    const parsedPrice = Math.max(0.25, parseFloat(formPrice) || 3.5);
    setSavingForm(true);
    try {
      if (editingItem) {
        const updated = await api.updateMenuItem(
          session.token,
          editingItem.id,
          {
            name: formName.trim(),
            description: formDesc.trim(),
            price: parsedPrice,
            image_url: formImageUrl,
            category: formCategory,
            sugar_type: formSugarType,
            is_available: formAvailable,
            is_popular: formPopular,
          }
        );
        setItems((prev) => {
          const next = prev.map((m) => (m.id === updated.id ? updated : m));
          dashboardCache.setMenu(shop?.id, next);
          return next;
        });
      } else {
        const created = await api.createMenuItem(session.token, {
          name: formName.trim(),
          description: formDesc.trim(),
          price: parsedPrice,
          image_url: formImageUrl,
          category: formCategory,
          sugar_type: formSugarType,
          is_available: formAvailable,
          is_popular: formPopular,
        });
        setItems((prev) => {
          const exists = prev.some((m) => m.id === created.id);
          const next = exists
            ? prev.map((m) => (m.id === created.id ? created : m))
            : [...prev, created];
          dashboardCache.setMenu(shop?.id, next);
          return next;
        });
      }
      setModalOpen(false);
    } finally {
      setSavingForm(false);
    }
  };

  const handleToggleStock = async (item: MenuItem) => {
    if (!session) return;
    const updated = await api.updateMenuItem(session.token, item.id, {
      is_available: !item.is_available,
    });
    setItems((prev) => prev.map((m) => (m.id === item.id ? updated : m)));
  };

  const handleCycleSugarMode = async (item: MenuItem) => {
    if (!session) return;
    const modes: SugarType[] = ["percentage", "packets", "none"];
    const next = modes[(modes.indexOf(item.sugar_type) + 1) % modes.length];
    const updated = await api.updateMenuItem(session.token, item.id, {
      sugar_type: next,
    });
    setItems((prev) => prev.map((m) => (m.id === item.id ? updated : m)));
  };

  const handleCommitInlinePrice = async (item: MenuItem) => {
    if (!session) return;
    const parsed = parseFloat(priceDraft);
    setEditingPriceId(null);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed === item.price) return;
    const updated = await api.updateMenuItem(session.token, item.id, {
      price: parsed,
    });
    setItems((prev) => prev.map((m) => (m.id === item.id ? updated : m)));
  };

  const handleConfirmDeleteItem = async () => {
    if (!session || !itemToDelete) return;
    const target = itemToDelete;
    setDeletingItem(true);
    try {
      await api.deleteMenuItem(session.token, target.id);
      setItemToDelete(null);
      setExitingItemIds((prev) => ({ ...prev, [target.id]: true }));
      await new Promise((resolve) => setTimeout(resolve, 260));
      setItems((prev) => {
        const next = prev.filter((m) => m.id !== target.id);
        dashboardCache.setMenu(shop?.id, next);
        return next;
      });
      setExitingItemIds((prev) => {
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
    } finally {
      setDeletingItem(false);
    }
  };

  return (
    <DashboardLayout wsConnected={wsConnected}>
      <div className="flex flex-col w-full pb-space-xl pt-space-lg">
        {/* Top Operational Banner & Quick Stats */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-space-md mb-space-lg">
          <div>
            <h1 className="font-headline-lg text-headline-lg text-primary tracking-tight">
              Menu &amp; Catalog Manager
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant mt-0.5">
              Manage live table offerings, sugar customization modes, prices,
              and instant stock switches.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-space-sm">
            <button
              type="button"
              onClick={openAddModal}
              className="flex items-center gap-2 px-space-lg py-2.5 rounded-full bg-primary-container text-on-primary hover:bg-primary font-label-lg text-label-lg shadow-md transition-all active:scale-[0.97]"
            >
              <MaterialIcon
                name="add_circle"
                className="text-[20px] text-secondary-fixed"
              />
              <span className="tracking-wide">Add New Drink</span>
            </button>
          </div>
        </div>

        {/* KPI Metrics Grid — matching Daily Sales & Table QRs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md mb-space-lg">
          <button
            type="button"
            onClick={() => setStockFilter("all")}
            className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm hover:shadow-md transition-all flex items-center justify-between text-left cursor-pointer"
          >
            <div>
              <p className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                Total Items
              </p>
              <p className="font-headline-md text-headline-md text-primary mt-0.5 tabular-nums">
                {items.length} {items.length === 1 ? "Drink" : "Drinks"}
              </p>
              <span className="font-label-sm text-label-sm text-secondary font-medium">
                Live on customer menu
              </span>
            </div>
            <div className="w-12 h-12 rounded-full bg-secondary-fixed/50 flex items-center justify-center text-on-secondary-container shrink-0">
              <MaterialIcon name="restaurant_menu" className="text-[24px]" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStockFilter("in")}
            className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm hover:shadow-md transition-all flex items-center justify-between text-left cursor-pointer"
          >
            <div>
              <p className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                In Stock
              </p>
              <p className="font-headline-md text-headline-md text-tertiary-container mt-0.5 tabular-nums">
                {inStockCount} {inStockCount === 1 ? "Item" : "Items"}
              </p>
              <span className="font-label-sm text-label-sm text-on-tertiary-container font-medium flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-on-tertiary-container" />
                Available to order
              </span>
            </div>
            <div className="w-12 h-12 rounded-full bg-tertiary-fixed/40 flex items-center justify-center text-on-tertiary-container shrink-0">
              <MaterialIcon name="check_circle" className="text-[24px]" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStockFilter("out")}
            className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm hover:shadow-md transition-all flex items-center justify-between text-left cursor-pointer"
          >
            <div>
              <p className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                Out of Stock
              </p>
              <p
                className={`font-headline-md text-headline-md mt-0.5 tabular-nums ${
                  outCount > 0 ? "text-error" : "text-primary"
                }`}
              >
                {outCount} {outCount === 1 ? "Item" : "Items"}
              </p>
              <span className="font-label-sm text-label-sm text-outline font-medium">
                {outCount > 0 ? "Paused on QR menu" : "Everything available"}
              </span>
            </div>
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${
                outCount > 0
                  ? "bg-error-container/70 text-on-error-container"
                  : "bg-surface-container-high text-on-surface-variant"
              }`}
            >
              <MaterialIcon name="inventory_2" className="text-[24px]" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setNewCategoryName("");
              setCategoryError(null);
              setAddCategoryOpen(true);
            }}
            className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm hover:shadow-md transition-all flex items-center justify-between text-left group cursor-pointer"
          >
            <div>
              <p className="font-label-sm text-label-sm text-on-surface-variant uppercase flex items-center gap-1.5">
                <span>Categories</span>
                <span className="text-[11px] normal-case font-semibold text-secondary group-hover:underline">
                  Manage
                </span>
              </p>
              <p className="font-headline-md text-headline-md text-secondary mt-0.5 tabular-nums">
                {allCategories.length}{" "}
                {allCategories.length === 1 ? "Group" : "Groups"}
              </p>
              <span className="font-label-sm text-label-sm text-on-secondary-container font-medium">
                Click to add or remove
              </span>
            </div>
            <div className="w-12 h-12 rounded-full bg-secondary-fixed group-hover:bg-secondary-container flex items-center justify-center text-on-secondary-container transition-colors shrink-0">
              <MaterialIcon name="category" className="text-[22px]" />
            </div>
          </button>
        </div>

        {/* Filter, Search, and Category Control Bar */}
        <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm mb-space-lg flex flex-col gap-space-md">
          {/* Category Filter Chips — full wrapping row + Add Category button */}
          <div className="flex flex-wrap items-center gap-2">
            {filterTabs.map((cat) => {
              const count =
                cat.id === "all"
                  ? items.length
                  : items.filter((i) => i.category === cat.id).length;
              const active = categoryFilter === cat.id;
              return (
                <div
                  key={cat.id}
                  className={`inline-flex items-center rounded-full transition-all tabular-nums ${
                    active
                      ? "bg-primary-container text-on-primary shadow-sm"
                      : "bg-surface-container-low hover:bg-surface-container text-on-surface-variant hover:text-primary"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`py-2 font-label-lg text-label-lg whitespace-nowrap ${
                      cat.id !== "all" ? "pl-4 pr-1.5" : "px-4"
                    }`}
                  >
                    {cat.label}{" "}
                    <span className="ml-1 opacity-75 text-xs">{count}</span>
                  </button>
                  {cat.id !== "all" && (
                    <button
                      type="button"
                      onClick={() =>
                        setCategoryToDelete({ id: cat.id, label: cat.label })
                      }
                      title={`Delete "${cat.label}"`}
                      className="pr-2.5 pl-0.5 py-2 opacity-60 hover:opacity-100 transition-opacity flex items-center"
                    >
                      <MaterialIcon name="close" className="text-[14px]" />
                    </button>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setNewCategoryName("");
                setCategoryError(null);
                setAddCategoryOpen(true);
              }}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full border border-dashed border-outline-variant hover:border-primary hover:bg-surface-container-low text-on-surface-variant hover:text-primary font-label-lg text-label-lg whitespace-nowrap transition-all cursor-pointer active:scale-95"
            >
              <MaterialIcon name="add" className="text-[17px]" />
              <span>Add Category</span>
            </button>
          </div>

          {/* Search & Sort Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm pt-3 border-t border-surface-container">
            <div className="relative flex-1 max-w-md">
              <MaterialIcon
                name="search"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[20px]"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search menu items..."
                className="w-full bg-surface-container-low hover:bg-surface-container focus:bg-surface-container-lowest text-primary placeholder:text-outline pl-10 pr-4 py-2 rounded-lg font-body-md text-body-md transition-colors outline-none focus:ring-2 focus:ring-secondary-container"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="relative">
                <select
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(
                      e.target.value as "default" | "price-asc" | "price-desc"
                    )
                  }
                  className="appearance-none bg-surface-container-low hover:bg-surface-container text-primary font-label-sm text-label-sm py-2.5 pl-3.5 pr-9 rounded-lg cursor-pointer transition-colors outline-none focus:ring-2 focus:ring-secondary-container"
                >
                  <option value="default">Sort: Default</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                </select>
                <MaterialIcon
                  name="expand_more"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline text-[18px] pointer-events-none"
                />
              </div>

              <div className="relative">
                <select
                  value={stockFilter}
                  onChange={(e) =>
                    setStockFilter(e.target.value as "all" | "in" | "out")
                  }
                  className="appearance-none bg-surface-container-low hover:bg-surface-container text-primary font-label-sm text-label-sm py-2.5 pl-3.5 pr-9 rounded-lg cursor-pointer transition-colors outline-none focus:ring-2 focus:ring-secondary-container"
                >
                  <option value="all">Stock: All ({items.length})</option>
                  <option value="in">In Stock Only</option>
                  <option value="out">Out of Stock</option>
                </select>
                <MaterialIcon
                  name="expand_more"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline text-[18px] pointer-events-none"
                />
              </div>
            </div>
          </div>
        </div>

        {/* 4-Column Responsive Menu Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-space-lg">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              className={`bg-surface-container-lowest rounded-xl shadow-sm hover:shadow-md transition-all duration-300 ease-out flex flex-col justify-between group overflow-hidden animate-scale-in ${
                exitingItemIds[item.id]
                  ? "opacity-0 scale-95 -translate-y-1 pointer-events-none"
                  : !item.is_available
                  ? "opacity-90"
                  : "opacity-100 scale-100"
              }`}
            >
              <div className="p-space-md">
                <div className="relative w-full h-44 rounded-xl overflow-hidden bg-surface-container mb-space-md">
                  {item.image_url ? (
                    <img
                      src={resolveMediaUrl(item.image_url)}
                      alt={item.name}
                      className={`w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 ${
                        !item.is_available ? "grayscale-[0.4]" : ""
                      }`}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-outline/50">
                      <MaterialIcon name="local_cafe" className="text-[44px]" />
                    </div>
                  )}
                  <div className="absolute top-2.5 left-2.5">
                    <span className="bg-surface-container-lowest/90 backdrop-blur-md px-2.5 py-1 rounded-full font-label-sm text-label-sm text-primary font-semibold shadow-sm">
                      {item.category}
                    </span>
                  </div>
                  <div className="absolute top-2.5 right-2.5">
                    {item.is_available ? (
                      <span className="flex items-center gap-1 bg-surface-container-lowest/95 backdrop-blur-md px-2 py-0.5 rounded-full font-label-sm text-label-sm text-on-tertiary-container font-semibold shadow-sm">
                        <span className="w-1.5 h-1.5 rounded-full bg-on-tertiary-container animate-pulse" />
                        Available
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 bg-error-container/95 backdrop-blur-md px-2 py-0.5 rounded-full font-label-sm text-label-sm text-on-error-container font-semibold shadow-sm">
                        <span className="w-1.5 h-1.5 rounded-full bg-error" />
                        Sold Out
                      </span>
                    )}
                  </div>
                </div>

                {/* Info & Inline Price Editor */}
                <div className="flex items-start justify-between gap-2 mb-1">
                  <h3 className="font-headline-sm text-headline-sm text-primary tracking-tight truncate">
                    {item.name}
                  </h3>
                  {editingPriceId === item.id ? (
                    <input
                      autoFocus
                      type="number"
                      step="0.25"
                      value={priceDraft}
                      onChange={(e) => setPriceDraft(e.target.value)}
                      onBlur={() => handleCommitInlinePrice(item)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          void handleCommitInlinePrice(item);
                        }
                      }}
                      className="w-20 px-2 py-1 rounded-md bg-secondary-fixed text-primary font-label-sm text-label-sm font-bold outline-none tabular-nums"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPriceId(item.id);
                        setPriceDraft(item.price.toFixed(2));
                      }}
                      className="flex items-center gap-1 bg-surface-container-low px-2 py-1 rounded-md font-label-sm text-label-sm font-bold text-primary hover:bg-secondary-fixed transition-colors tabular-nums shrink-0"
                      title="Click to edit price"
                    >
                      <span>${item.price.toFixed(2)}</span>
                      <MaterialIcon
                        name="edit"
                        className="text-[14px] text-outline"
                      />
                    </button>
                  )}
                </div>

                <p className="font-body-md text-body-md text-on-surface-variant mb-space-sm line-clamp-2 min-h-[40px]">
                  {item.description || "House specialty item."}
                </p>

                {/* Sugar Mode Selector Pill */}
                <div className="flex flex-wrap gap-1.5 mb-space-md">
                  <button
                    type="button"
                    onClick={() => handleCycleSugarMode(item)}
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-label-sm text-label-sm font-medium transition-colors ${
                      item.sugar_type === "percentage"
                        ? "bg-secondary-fixed/70 text-on-secondary-fixed"
                        : item.sugar_type === "packets"
                        ? "bg-primary-fixed text-on-primary-fixed"
                        : "bg-surface-container text-on-surface-variant"
                    }`}
                    title="Click to cycle sugar customization mode"
                  >
                    <MaterialIcon name="tune" className="text-[13px]" />
                    <span>
                      {item.sugar_type === "percentage"
                        ? "Sugar: 0–125%"
                        : item.sugar_type === "packets"
                        ? "Sugar: Packets"
                        : "Sugar: None"}
                    </span>
                  </button>
                  {item.is_popular && (
                    <span className="bg-secondary-container/25 px-2 py-0.5 rounded-full font-label-sm text-label-sm text-secondary font-medium">
                      Popular
                    </span>
                  )}
                </div>
              </div>

              {/* Card Footer Actions */}
              <div className="p-space-md pt-0 mt-auto">
                <div className="bg-surface-container-low p-2.5 rounded-lg flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={item.is_available}
                      onChange={() => handleToggleStock(item)}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-surface-dim rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute relative after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-on-tertiary-container" />
                    <span
                      className={`font-label-sm text-label-sm font-semibold ${
                        item.is_available ? "text-on-surface" : "text-error"
                      }`}
                    >
                      {item.is_available ? "In Stock" : "Out of Stock"}
                    </span>
                  </label>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="p-1.5 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors"
                      title="Edit Drink"
                    >
                      <MaterialIcon name="edit_note" className="text-[18px]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setItemToDelete(item)}
                      className="p-1.5 rounded-full hover:bg-error-container text-on-surface-variant hover:text-on-error-container transition-colors"
                      title="Delete Drink"
                    >
                      <MaterialIcon name="delete" className="text-[18px]" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Add / Edit Drink Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[60] bg-primary/45 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="bg-surface-container-lowest rounded-xl max-w-lg w-full p-space-lg shadow-xl relative max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-space-md">
              <h3 className="font-headline-sm text-headline-sm text-primary">
                {editingItem ? `Edit ${editingItem.name}` : "Add New Drink"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface-container text-on-surface-variant"
              >
                <MaterialIcon name="close" />
              </button>
            </div>

            <form className="space-y-4" onSubmit={handleSaveModal}>
              <div className="flex items-center gap-4">
                {formImageUrl ? (
                  <img
                    src={resolveMediaUrl(formImageUrl)}
                    alt="Drink preview"
                    className="w-20 h-20 rounded-xl object-cover bg-surface-container shrink-0"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-xl bg-surface-container flex items-center justify-center text-outline/50 shrink-0">
                    <MaterialIcon name="local_cafe" className="text-[28px]" />
                  </div>
                )}
                <div className="flex-1 space-y-2">
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-surface-container-low hover:bg-surface-container text-primary font-label-sm text-label-sm cursor-pointer transition-colors">
                    <MaterialIcon name="add_a_photo" className="text-[18px]" />
                    <span>
                      {uploadingImg ? "Uploading..." : "Upload Drink Photo"}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handlePhotoUpload(f);
                      }}
                    />
                  </label>
                  <input
                    type="url"
                    value={formImageUrl}
                    onChange={(e) => setFormImageUrl(e.target.value)}
                    placeholder="Or paste image URL..."
                    className="w-full bg-surface-container-low px-3 py-1.5 rounded-lg text-xs text-on-surface placeholder:text-on-surface/30 outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary-container transition-all duration-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-label-sm text-label-sm text-on-surface-variant mb-1">
                    Drink / Item Name *
                  </label>
                  <input
                    required
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Caramel Macchiato"
                    className="w-full bg-surface-container-low px-3 py-2 rounded-lg font-body-md text-body-md text-on-surface placeholder:text-on-surface/30 outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary-container transition-all duration-200"
                  />
                </div>
                <div>
                  <label className="block font-label-sm text-label-sm text-on-surface-variant mb-1">
                    Price (USD) *
                  </label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    placeholder="e.g. 4.50"
                    className="w-full bg-surface-container-low px-3 py-2 rounded-lg font-body-md text-body-md text-on-surface placeholder:text-on-surface/30 outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary-container transition-all duration-200 tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block font-label-sm text-label-sm text-on-surface-variant mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Double espresso with velvety milk..."
                  className="w-full bg-surface-container-low px-3 py-2 rounded-lg font-body-md text-body-md text-on-surface placeholder:text-on-surface/30 outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary-container transition-all duration-200"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="relative">
                  <label className="block font-label-sm text-label-sm text-on-surface-variant mb-1">
                    Category
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setCatDropdownOpen((open) => !open);
                      setCatSearchQuery("");
                    }}
                    className="w-full bg-surface-container-low hover:bg-surface-container px-3 py-2 rounded-lg font-body-md text-body-md text-on-surface flex items-center justify-between gap-2 transition-colors text-left"
                  >
                    <span className="truncate">{formCategory || "Select category"}</span>
                    <MaterialIcon
                      name={catDropdownOpen ? "expand_less" : "expand_more"}
                      className="text-[18px] text-outline shrink-0"
                    />
                  </button>

                  {catDropdownOpen && (
                    <div className="absolute left-0 right-0 mt-1.5 bg-surface-container-lowest rounded-xl shadow-xl border border-outline-variant/50 z-30 overflow-hidden animate-dropdown-in">
                      {allCategories.length > 5 && (
                        <div className="p-2 border-b border-surface-container">
                          <div className="relative">
                            <MaterialIcon
                              name="search"
                              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[16px] text-outline"
                            />
                            <input
                              type="text"
                              autoFocus
                              value={catSearchQuery}
                              onChange={(e) => setCatSearchQuery(e.target.value)}
                              placeholder="Search categories..."
                              className="w-full bg-surface-container-low pl-8 pr-2.5 py-1.5 rounded-lg text-xs text-on-surface placeholder:text-on-surface/35 outline-none focus:ring-2 focus:ring-secondary-container"
                            />
                          </div>
                        </div>
                      )}
                      <div className="max-h-48 overflow-y-auto p-1">
                        {filteredModalCategories.length === 0 ? (
                          <p className="text-xs text-on-surface-variant text-center py-3">
                            No matching category
                          </p>
                        ) : (
                          filteredModalCategories.map((cat) => {
                            const selected = formCategory === cat.id;
                            return (
                              <button
                                key={cat.id}
                                type="button"
                                onClick={() => {
                                  setFormCategory(cat.id);
                                  setCatDropdownOpen(false);
                                  setCatSearchQuery("");
                                }}
                                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors text-left ${
                                  selected
                                    ? "bg-primary-container text-on-primary font-semibold"
                                    : "text-on-surface hover:bg-surface-container-low"
                                }`}
                              >
                                <span className="truncate">{cat.label}</span>
                                {selected && (
                                  <MaterialIcon
                                    name="check"
                                    className="text-[16px] shrink-0"
                                  />
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-label-sm text-label-sm text-on-surface-variant mb-1">
                    Sugar Customization Mode
                  </label>
                  <select
                    value={formSugarType}
                    onChange={(e) =>
                      setFormSugarType(e.target.value as SugarType)
                    }
                    className="w-full bg-surface-container-low px-3 py-2 rounded-lg font-body-md text-body-md text-on-surface outline-none"
                  >
                    <option value="percentage">Percentage (0%–125%)</option>
                    <option value="packets">Sugar Packets (0, 1, 2...)</option>
                    <option value="none">None (Hidden)</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer font-label-sm text-label-sm">
                  <input
                    type="checkbox"
                    checked={formAvailable}
                    onChange={(e) => setFormAvailable(e.target.checked)}
                    className="accent-primary-container w-4 h-4"
                  />
                  <span>In Stock Immediately</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer font-label-sm text-label-sm">
                  <input
                    type="checkbox"
                    checked={formPopular}
                    onChange={(e) => setFormPopular(e.target.checked)}
                    className="accent-secondary-container w-4 h-4"
                  />
                  <span>Mark as Popular</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-full font-label-lg text-label-lg text-on-surface-variant hover:bg-surface-container"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingForm || uploadingImg}
                  className="px-5 py-2 rounded-full bg-primary-container text-on-primary font-label-lg text-label-lg font-bold hover:bg-primary shadow-sm disabled:opacity-60"
                >
                  {savingForm
                    ? "Saving..."
                    : editingItem
                    ? "Save Changes"
                    : "Create Drink"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Remove Custom Categories Modal */}
      {addCategoryOpen && (
        <div
          className="fixed inset-0 z-[60] bg-primary/45 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setAddCategoryOpen(false)}
        >
          <div
            className="bg-surface-container-lowest rounded-2xl max-w-sm w-full p-6 shadow-2xl animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-secondary-fixed text-on-secondary-fixed flex items-center justify-center">
                  <MaterialIcon name="category" className="text-[18px]" />
                </div>
                <h3 className="font-headline-sm text-headline-sm text-primary">
                  Manage Categories
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAddCategoryOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface-container text-on-surface-variant"
              >
                <MaterialIcon name="close" />
              </button>
            </div>

            {categoryError && (
              <div className="mb-3 p-2.5 rounded-lg bg-error-container text-on-error-container text-xs font-semibold">
                {categoryError}
              </div>
            )}

            <form className="space-y-3" onSubmit={handleAddCategory}>
              <div>
                <label className="block font-label-sm text-label-sm text-on-surface-variant uppercase mb-1">
                  New Category Name *
                </label>
                <div className="flex items-center gap-2">
                  <input
                    required
                    autoFocus
                    type="text"
                    maxLength={40}
                    value={newCategoryName}
                    onChange={(e) => {
                      setNewCategoryName(e.target.value);
                      if (categoryError) setCategoryError(null);
                    }}
                    placeholder="e.g. Smoothies, Frappes"
                    className="flex-1 bg-surface-container-low px-3.5 py-2 rounded-lg font-body-md text-body-md text-on-surface placeholder:text-on-surface/30 outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary-container transition-all duration-200"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-primary-container hover:bg-primary text-on-primary font-label-lg text-sm font-bold shadow-sm active:scale-[0.98] transition-all shrink-0"
                  >
                    Add
                  </button>
                </div>
              </div>
            </form>

            {/* All Active Categories List with Remove (except All Items) */}
            <div className="mt-5 pt-4 border-t border-surface-container">
              <p className="font-label-sm text-[11px] uppercase tracking-wider text-on-surface-variant font-semibold mb-2">
                Active Categories ({allCategories.length})
              </p>
              {allCategories.length === 0 ? (
                <p className="text-xs text-on-surface-variant/70 py-2">
                  No categories yet. Add one above!
                </p>
              ) : (
                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                  {allCategories.map((cat) => {
                    const count = items.filter(
                      (i) => i.category === cat.id
                    ).length;
                    return (
                      <div
                        key={cat.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-container-low"
                      >
                        <div className="min-w-0">
                          <span className="font-label-lg text-sm font-semibold text-primary truncate block">
                            {cat.label}
                          </span>
                          <span className="text-[11px] text-on-surface-variant tabular-nums">
                            {count} {count === 1 ? "item" : "items"}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setCategoryToDelete({ id: cat.id, label: cat.label })
                          }
                          title={`Delete "${cat.label}"`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-error-container/70 hover:bg-error-container text-on-error-container text-xs font-semibold transition-colors shrink-0"
                        >
                          <MaterialIcon name="delete" className="text-[15px]" />
                          <span>Remove</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-4">
              <button
                type="button"
                onClick={() => setAddCategoryOpen(false)}
                className="px-4 py-1.5 rounded-full font-label-lg text-sm text-on-surface-variant hover:bg-surface-container transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Category Confirmation Modal */}
      {categoryToDelete && (
        <div
          className="fixed inset-0 z-[70] bg-primary/45 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => {
            if (!deletingCategory) setCategoryToDelete(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="bg-surface-container-lowest rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-outline-variant/30 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center text-center">
              <div className="w-12 h-12 rounded-full bg-error-container text-on-error-container flex items-center justify-center mb-3 shadow-sm">
                <MaterialIcon name="delete" className="text-[22px]" />
              </div>
              <h3 className="font-headline-sm text-headline-sm text-primary">
                Delete Category?
              </h3>
              <p className="font-body-md text-body-md text-on-surface-variant mt-1.5">
                Are you sure you want to delete{" "}
                <span className="font-semibold text-primary">
                  {categoryToDelete.label}
                </span>
                ?
              </p>
            </div>
            <div className="mt-6 flex items-center gap-2.5">
              <button
                type="button"
                disabled={deletingCategory}
                onClick={() => setCategoryToDelete(null)}
                className="flex-1 py-2.5 px-4 rounded-full bg-surface-container-low hover:bg-surface-container text-primary font-label-lg text-label-lg font-semibold transition-all active:scale-[0.98]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingCategory}
                onClick={() => void handleConfirmDeleteCategory()}
                className="flex-1 py-2.5 px-4 rounded-full bg-error hover:opacity-90 text-on-error font-label-lg text-label-lg font-semibold shadow-sm transition-all active:scale-[0.98] disabled:opacity-60"
              >
                {deletingCategory ? "Deleting..." : "Yes, Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Drink Confirmation Modal */}
      {itemToDelete && (
        <div
          className="fixed inset-0 z-[70] bg-primary/45 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => {
            if (!deletingItem) setItemToDelete(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="bg-surface-container-lowest rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-outline-variant/30 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center text-center">
              <div className="w-12 h-12 rounded-full bg-error-container text-on-error-container flex items-center justify-center mb-3 shadow-sm">
                <MaterialIcon name="delete" className="text-[22px]" />
              </div>
              <h3 className="font-headline-sm text-headline-sm text-primary">
                Delete Drink?
              </h3>
              <p className="font-body-md text-body-md text-on-surface-variant mt-1.5">
                Do you want to delete{" "}
                <span className="font-semibold text-primary">
                  {itemToDelete.name}
                </span>
                ? It will be removed from your live customer menu.
              </p>
            </div>
            <div className="mt-6 flex items-center gap-2.5">
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => setItemToDelete(null)}
                className="flex-1 py-2.5 px-4 rounded-full bg-surface-container-low hover:bg-surface-container text-primary font-label-lg text-label-lg font-semibold transition-all active:scale-[0.98]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => void handleConfirmDeleteItem()}
                className="flex-1 py-2.5 px-4 rounded-full bg-error hover:opacity-90 text-on-error font-label-lg text-label-lg font-semibold shadow-sm transition-all active:scale-[0.98] disabled:opacity-60"
              >
                {deletingItem ? "Deleting..." : "Yes, Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
};
