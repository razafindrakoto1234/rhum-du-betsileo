"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, ShoppingCart, UserCheck, Warehouse, X } from "lucide-react";
import type { ProductData } from "@/types/product";
import type { ClientData } from "@/types/client";
import type { SaleUnitType } from "@/types/saleItems";
import { fetchClients } from "@/lib/service/client/fetchClientService";
import { getProducts } from "@/lib/service/product/get-products-service";
import { searchProduct } from "@/lib/service/product/search-product-service";
import { getBottlesPerCarton } from "@/lib/stock/bottlesPerCarton";
import AddModalConfirmation from "@/components/confirmation/addModalConfirmation";
import WarehouseSaleProducts, {
  type DraftQty,
  type StockEntry,
} from "./warehouseSaleProducts";
import WarehouseSaleCart, { type CartLine } from "./warehouseSaleCart";
import WarehouseSaleConfirm from "./warehouseSaleConfirm";
import { getClientDebt } from "@/lib/service/sales/getClientDebt";
import { createWarehouseSale } from "@/lib/service/sales/warehouseSaleService";

export type { StockEntry };

interface WarehouseSaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  warehouseId: string;
  warehouseName?: string;
  stocksMap: Record<string, StockEntry>;
  onSuccess?: () => void;
}

const MODAL_PAGE_LIMIT = 4;

// Convertit une ligne du panier en nombre total de bouteilles
const getLineBottles = (line: CartLine) =>
  line.unit === "carton"
    ? line.quantity * line.bottlesPerCarton
    : line.quantity;

export default function WarehouseSaleModal({
  isOpen,
  onClose,
  warehouseId,
  warehouseName = "",
  stocksMap,
  onSuccess,
}: WarehouseSaleModalProps) {
  const [clients, setClients] = useState<ClientData[]>([]);
  const [loadingClients, setLoadingClients] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState("");

  const [products, setProducts] = useState<ProductData[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);
  const [pageCursors, setPageCursors] = useState<(string | null)[]>([null]);

  const [draftQtyByCap, setDraftQtyByCap] = useState<Record<string, DraftQty>>(
    {},
  );
  const [cart, setCart] = useState<CartLine[]>([]);
  const [filterKey, setFilterKey] = useState("ALL");

  // États de confirmation + cumul de la dette client
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [previousRemaining, setPreviousRemaining] = useState(0);
  const [unpaidSalesCount, setUnpaidSalesCount] = useState(0);
  const [loadingDebt, setLoadingDebt] = useState(false);
  const [paidAmount, setPaidAmount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [isSuccessOpen, setIsSuccessOpen] = useState(false);
  const [lastSummary, setLastSummary] = useState<{
    total: number;
    paid: number | null;
    remaining: number | null;
  }>({ total: 0, paid: null, remaining: null });

  // Charge ou recherche les produits paginés depuis Firestore
  const loadProducts = useCallback(
    async (term: string, page: number, cursor: string | null) => {
      setLoadingProducts(true);
      setError("");
      try {
        if (term.trim() !== "") {
          const res = await searchProduct(term.trim());
          setProducts(Array.isArray(res?.data) ? res.data : []);
          setHasMore(false);
          setLastId(null);
        } else {
          const res = await getProducts(MODAL_PAGE_LIMIT, cursor);
          setProducts(Array.isArray(res?.data) ? res.data : []);
          setHasMore(Boolean(res?.pagination?.hasMore));
          setLastId(res?.pagination?.lastId ?? null);
        }
        setCurrentPage(page);
      } catch (err: any) {
        setError(err?.message || "Impossible de charger les produits.");
      } finally {
        setLoadingProducts(false);
      }
    },
    [],
  );

  // Réinitialise l'état à l'ouverture de la modale
  useEffect(() => {
    if (!isOpen) return;
    setError("");
    setSelectedClientId("");
    setSearchTerm("");
    setCart([]);
    setFilterKey("ALL");
    setDraftQtyByCap({});
    setIsConfirmOpen(false);
    setPreviousRemaining(0);
    setUnpaidSalesCount(0);
    setLoadingDebt(false);
    setPaidAmount(0);
    setIsSuccessOpen(false);
    setCurrentPage(1);
    setPageCursors([null]);

    setLoadingClients(true);
    fetchClients(100, null, "")
      .then((res) => setClients(Array.isArray(res.data) ? res.data : []))
      .catch(() => setError("Impossible de charger la liste des clients."))
      .finally(() => setLoadingClients(false));

    loadProducts("", 1, null);
  }, [isOpen, loadProducts]);

  // Recherche avec anti-rebond
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      setPageCursors([null]);
      loadProducts(searchTerm, 1, null);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchTerm, isOpen, loadProducts]);

  // Réinitialise le filtre panier si la ligne filtrée a été retirée
  useEffect(() => {
    if (filterKey !== "ALL" && !cart.some((l) => l.key === filterKey)) {
      setFilterKey("ALL");
    }
  }, [cart, filterKey]);

  const selectedClient = useMemo(
    () => clients.find((c) => c.idClient === selectedClientId) || null,
    [clients, selectedClientId],
  );

  const cartBottlesByStock = useMemo(() => {
    const map: Record<string, number> = {};
    for (const l of cart) {
      map[l.warehouseStock] = (map[l.warehouseStock] ?? 0) + getLineBottles(l);
    }
    return map;
  }, [cart]);

  const visibleCart = useMemo(
    () =>
      filterKey === "ALL" ? cart : cart.filter((l) => l.key === filterKey),
    [cart, filterKey],
  );

  const totalAmount = useMemo(
    () => cart.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0),
    [cart],
  );

  const totalBottles = useMemo(
    () => cart.reduce((sum, l) => sum + getLineBottles(l), 0),
    [cart],
  );

  // Totaux cumulés : ancien reste du client + nouvelle vente
  const combinedTotal = useMemo(
    () => previousRemaining + totalAmount,
    [previousRemaining, totalAmount],
  );

  const safePaidAmount = useMemo(
    () =>
      Math.min(
        Math.max(0, Number.isFinite(paidAmount) ? paidAmount : 0),
        combinedTotal,
      ),
    [paidAmount, combinedTotal],
  );

  const remainingAmount = useMemo(
    () => Math.max(0, combinedTotal - safePaidAmount),
    [combinedTotal, safePaidAmount],
  );

  if (!isOpen && !isSuccessOpen) return null;

  const displayWarehouseName =
    warehouseName.trim() || `Dépôt #${warehouseId.slice(0, 8)}`;

  const handleDraftChange = (
    stockKey: string,
    field: "cartons" | "bottles",
    value: number,
  ) => {
    const safe = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
    setDraftQtyByCap((prev) => ({
      ...prev,
      [stockKey]: {
        ...(prev[stockKey] ?? { cartons: 0, bottles: 0 }),
        [field]: safe,
      },
    }));
  };

  const handleAddToCart = (
    product: ProductData,
    capId: string,
    capacityLabel: string,
    basePrice: number,
  ) => {
    setError("");
    const stockKey = `${product.idProduct}_${capId}`;
    const stock = stocksMap[stockKey];
    if (!stock || stock.total <= 0) {
      setError(`Stock insuffisant pour ${product.name} (${capacityLabel}).`);
      return;
    }

    const draft = draftQtyByCap[stockKey] ?? { cartons: 0, bottles: 0 };
    if (draft.cartons <= 0 && draft.bottles <= 0) {
      setError("Saisissez au moins 1 carton ou 1 bouteille.");
      return;
    }

    const perCarton = getBottlesPerCarton(capacityLabel);
    const warehouseStock = stock.stockId || `${warehouseId}_${stockKey}`;
    const addedBottles = draft.cartons * perCarton + draft.bottles;
    const already = cartBottlesByStock[warehouseStock] ?? 0;

    if (already + addedBottles > stock.total) {
      setError(`Stock dépassé pour ${product.name} (${capacityLabel}).`);
      return;
    }

    setCart((prev) => {
      const next = [...prev];
      const upsert = (unit: SaleUnitType, qty: number, unitPrice: number) => {
        if (qty <= 0) return;
        const key = `${warehouseStock}_${unit}`;
        const i = next.findIndex((l) => l.key === key);
        if (i >= 0) next[i] = { ...next[i], quantity: next[i].quantity + qty };
        else
          next.push({
            key,
            productId: product.idProduct,
            productName: product.name,
            capacityId: capId,
            capacityLabel,
            warehouseStock,
            unit,
            quantity: qty,
            unitPrice,
            bottlesPerCarton: perCarton,
            maxTotalBottles: stock.total,
          });
      };
      upsert("carton", draft.cartons, basePrice * perCarton);
      upsert("bottle", draft.bottles, basePrice);
      return next;
    });

    setDraftQtyByCap((prev) => ({
      ...prev,
      [stockKey]: { cartons: 0, bottles: 0 },
    }));
  };

  const handleUpdateQty = (lineKey: string, delta: number) => {
    setError("");
    const target = cart.find((l) => l.key === lineKey);
    if (!target) return;
    const nextQty = target.quantity + delta;
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((l) => l.key !== lineKey));
      return;
    }
    if (delta > 0) {
      const otherBottles = cart
        .filter(
          (l) =>
            l.warehouseStock === target.warehouseStock && l.key !== lineKey,
        )
        .reduce((s, l) => s + getLineBottles(l), 0);
      const nextBottles =
        target.unit === "carton" ? nextQty * target.bottlesPerCarton : nextQty;
      if (otherBottles + nextBottles > target.maxTotalBottles) {
        setError(`Stock maximum atteint pour ${target.productName}.`);
        return;
      }
    }
    setCart((prev) =>
      prev.map((l) => (l.key === lineKey ? { ...l, quantity: nextQty } : l)),
    );
  };

  // Charge l'ancien reste du client avant d'afficher la modale de confirmation
  const handleOpenConfirm = async () => {
    if (!selectedClientId || cart.length === 0) return;

    setError("");
    setLoadingDebt(true);
    setIsConfirmOpen(true);

    try {
      const debtRes = await getClientDebt(selectedClientId);
      const prevRem = Math.max(
        0,
        Number(debtRes?.data?.previousRemaining ?? 0),
      );
      const unpaidCount = Math.max(
        0,
        Number(debtRes?.data?.unpaidSalesCount ?? 0),
      );

      setPreviousRemaining(prevRem);
      setUnpaidSalesCount(unpaidCount);
      setPaidAmount(prevRem + totalAmount);
    } catch (err: any) {
      setPreviousRemaining(0);
      setUnpaidSalesCount(0);
      setPaidAmount(totalAmount);
      setError(
        err?.message || "Impossible de vérifier l'ancien reste du client.",
      );
    } finally {
      setLoadingDebt(false);
    }
  };

  // Enregistre la vente entrepôt (sécurisée par token admin côté service/API)
  const handleConfirmSale = async () => {
    if (!warehouseId || !selectedClientId || cart.length === 0) return;

    setError("");
    setSubmitting(true);
    try {
      // Paiement attribué à la vente courante borné à son montant total
      const salePaidAmount = Math.min(safePaidAmount, totalAmount);

      const res = await createWarehouseSale({
        idWarehouse: warehouseId,
        idClient: selectedClientId,
        paidAmount: salePaidAmount,
        items: cart.map((l) => ({
          warehouseStock: l.warehouseStock,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          unit: l.unit,
          capacity: l.capacityLabel,
          bottlesPerCarton: l.bottlesPerCarton,
        })),
      });

      const createdSale = res.data?.sale;
      setLastSummary({
        total: combinedTotal,
        paid: safePaidAmount,
        remaining:
          createdSale?.remainingAmount !== undefined &&
          createdSale?.remainingAmount !== null
            ? remainingAmount
            : remainingAmount,
      });

      setIsConfirmOpen(false);
      setIsSuccessOpen(true);
    } catch (err: any) {
      setIsConfirmOpen(false);
      setError(err?.message || "Erreur lors de l'enregistrement.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {isOpen && !isSuccessOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-100 rounded-3xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2.5 bg-blue-600 text-white rounded-2xl shadow-md shadow-blue-500/20 shrink-0">
                  <Warehouse className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600">
                    Entrepôt sélectionné
                  </span>
                  <h2 className="text-base font-extrabold text-slate-900 truncate">
                    {displayWarehouseName}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto flex-1">
              {error && (
                <div className="p-3 bg-rose-50 border border-rose-100 text-rose-700 rounded-2xl text-xs font-medium">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-blue-600" />
                    <span>Choisir un client *</span>
                  </label>
                  {loadingClients ? (
                    <div className="flex items-center gap-2 text-xs text-slate-400 py-2.5">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                      <span>Chargement...</span>
                    </div>
                  ) : (
                    <select
                      value={selectedClientId}
                      onChange={(e) => setSelectedClientId(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-medium text-slate-900"
                    >
                      <option value="">-- Sélectionner un client --</option>
                      {clients.map((c) => (
                        <option key={c.idClient} value={c.idClient}>
                          {c.name}
                          {c.phone ? ` • ${c.phone}` : ""}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <ShoppingCart className="w-4 h-4 text-blue-600" />
                    <span>Produits dans le panier ({cart.length})</span>
                  </label>
                  <select
                    value={filterKey}
                    onChange={(e) => setFilterKey(e.target.value)}
                    disabled={cart.length === 0}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-medium text-slate-900 disabled:opacity-50"
                  >
                    <option value="ALL">
                      {cart.length === 0
                        ? "Panier vide"
                        : `Tous (${cart.length} lignes • ${totalBottles} btl)`}
                    </option>
                    {cart.map((l) => (
                      <option key={l.key} value={l.key}>
                        {l.productName} — {l.capacityLabel} ({l.quantity}{" "}
                        {l.unit === "carton" ? "carton" : "btl"})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <WarehouseSaleProducts
                warehouseId={warehouseId}
                products={products}
                stocksMap={stocksMap}
                cartBottlesByStock={cartBottlesByStock}
                draftQtyByCap={draftQtyByCap}
                searchTerm={searchTerm}
                loading={loadingProducts}
                currentPage={currentPage}
                isNextDisabled={
                  !hasMore ||
                  !lastId ||
                  loadingProducts ||
                  searchTerm.trim() !== ""
                }
                onSearchChange={setSearchTerm}
                onDraftChange={handleDraftChange}
                onAddToCart={handleAddToCart}
                onPrevPage={() => {
                  if (currentPage <= 1 || loadingProducts) return;
                  const prev = currentPage - 1;
                  loadProducts("", prev, pageCursors[prev - 1] ?? null);
                }}
                onNextPage={() => {
                  if (!hasMore || !lastId || loadingProducts) return;
                  const next = currentPage + 1;
                  setPageCursors((p) => {
                    const copy = [...p];
                    copy[currentPage] = lastId;
                    return copy;
                  });
                  loadProducts("", next, lastId);
                }}
              />

              <WarehouseSaleCart
                cart={cart}
                visibleCart={visibleCart}
                totalBottles={totalBottles}
                filterKey={filterKey}
                onResetFilter={() => setFilterKey("ALL")}
                onUpdateQty={handleUpdateQty}
                onUpdatePrice={(key, price) =>
                  setCart((prev) =>
                    prev.map((l) =>
                      l.key === key
                        ? { ...l, unitPrice: Math.max(0, price) }
                        : l,
                    ),
                  )
                }
                onRemoveLine={(key) =>
                  setCart((prev) => prev.filter((l) => l.key !== key))
                }
              />
            </div>

            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div>
                <p className="text-[11px] text-slate-500">Total général</p>
                <p className="text-base font-extrabold text-slate-900">
                  Ar {totalAmount.toLocaleString("fr-FR")}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="px-4 py-2.5 bg-white border border-slate-200 text-slate-700 rounded-2xl text-xs font-bold"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={handleOpenConfirm}
                  disabled={
                    submitting || cart.length === 0 || !selectedClientId
                  }
                  className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold disabled:opacity-60"
                >
                  Valider la vente
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isOpen && isConfirmOpen && !isSuccessOpen && (
        <WarehouseSaleConfirm
          warehouseName={displayWarehouseName}
          clientName={selectedClient?.name}
          cart={cart}
          totalAmount={totalAmount}
          previousRemaining={previousRemaining}
          unpaidSalesCount={unpaidSalesCount}
          loadingDebt={loadingDebt}
          totalBottles={totalBottles}
          paidAmount={safePaidAmount}
          remainingAmount={remainingAmount}
          submitting={submitting}
          onPaidAmountChange={setPaidAmount}
          onBack={() => setIsConfirmOpen(false)}
          onConfirm={handleConfirmSale}
        />
      )}

      <AddModalConfirmation
        isOpen={isSuccessOpen}
        onClose={() => {
          setIsSuccessOpen(false);
          onSuccess?.();
          onClose();
        }}
        title="Vente enregistrée !"
        message={`Total cumulé : Ar ${lastSummary.total.toLocaleString("fr-FR")} • Payé : Ar ${(
          lastSummary.paid ?? 0
        ).toLocaleString("fr-FR")} • Reste cumulé : Ar ${(
          lastSummary.remaining ?? 0
        ).toLocaleString("fr-FR")}.`}
        buttonText="Continuer"
      />
    </>
  );
}
