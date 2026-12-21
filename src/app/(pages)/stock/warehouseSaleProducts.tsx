"use client";

import {
  Box,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Loader2,
  Package,
  Plus,
  Search,
  Wine,
} from "lucide-react";
import type { ProductData } from "@/types/product";
import { getBottlesPerCarton } from "@/lib/stock/bottlesPerCarton";

export interface StockEntry {
  stockId?: string;
  carton: number;
  bottle: number;
  total: number;
}

export interface DraftQty {
  cartons: number;
  bottles: number;
}

interface WarehouseSaleProductsProps {
  warehouseId: string;
  products: ProductData[];
  stocksMap: Record<string, StockEntry>;
  cartBottlesByStock: Record<string, number>;
  draftQtyByCap: Record<string, DraftQty>;
  searchTerm: string;
  loading: boolean;
  currentPage: number;
  isNextDisabled: boolean;
  onSearchChange: (value: string) => void;
  onDraftChange: (
    stockKey: string,
    field: "cartons" | "bottles",
    value: number,
  ) => void;
  onAddToCart: (
    product: ProductData,
    capId: string,
    capacityLabel: string,
    basePrice: number,
  ) => void;
  onPrevPage: () => void;
  onNextPage: () => void;
}

export default function WarehouseSaleProducts({
  warehouseId,
  products,
  stocksMap,
  cartBottlesByStock,
  draftQtyByCap,
  searchTerm,
  loading,
  currentPage,
  isNextDisabled,
  onSearchChange,
  onDraftChange,
  onAddToCart,
  onPrevPage,
  onNextPage,
}: WarehouseSaleProductsProps) {
  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
          <Package className="w-4 h-4 text-blue-600" />
          <span>Produits disponibles</span>
        </span>

        <div className="relative w-full sm:w-56">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Rechercher un produit..."
            className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-600"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
          <span>Chargement des produits...</span>
        </div>
      ) : products.length === 0 ? (
        <div className="text-center py-8 bg-slate-50 border border-dashed border-slate-200 rounded-2xl text-xs text-slate-400">
          Aucun produit trouvé.
        </div>
      ) : (
        <div className="space-y-2.5">
          {products.map((product) => (
            <div
              key={product.idProduct}
              className="p-4 bg-slate-50/70 border border-slate-100 rounded-2xl space-y-3"
            >
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-xl bg-white border border-slate-100 shrink-0 flex items-center justify-center overflow-hidden">
                  {product.imageURL ? (
                    <img
                      src={product.imageURL}
                      alt={product.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="w-6 h-6 text-slate-300" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-xs font-extrabold text-slate-900 truncate">
                    {product.name}
                  </p>
                  <span className="text-[10px] font-semibold text-slate-400">
                    Réf: {product.idProduct.slice(0, 8)}
                  </span>
                </div>
              </div>

              {product.capacities && product.capacities.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {product.capacities.map((cap, idx) => {
                    const capId = cap.idCapacity || `cap-${idx}`;
                    const stockKey = `${product.idProduct}_${capId}`;
                    const stock = stocksMap[stockKey];
                    const warehouseStock =
                      stock?.stockId || `${warehouseId}_${stockKey}`;
                    const perCarton = getBottlesPerCarton(cap.capacity);
                    const draft = draftQtyByCap[stockKey] ?? {
                      cartons: 0,
                      bottles: 0,
                    };
                    const inCartBottles =
                      cartBottlesByStock[warehouseStock] ?? 0;

                    return (
                      <div
                        key={capId}
                        className="bg-white border border-slate-100 rounded-xl p-3 space-y-2.5 text-[11px]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="font-bold text-slate-800">
                                {cap.capacity}
                              </p>
                              <span className="text-[10px] text-slate-400">
                                ({perCarton}/carton)
                              </span>
                              {inCartBottles > 0 && (
                                <span className="px-1.5 py-0.5 bg-blue-50 text-blue-700 rounded-md text-[10px] font-bold">
                                  {inCartBottles} btl au panier
                                </span>
                              )}
                            </div>
                            <p className="text-blue-600 font-semibold">
                              Ar {(cap.price ?? 0).toLocaleString("fr-FR")} /
                              btl
                            </p>
                          </div>

                          {stock ? (
                            <div className="text-right space-y-0.5 shrink-0">
                              <div className="flex items-center justify-end gap-1 text-slate-600 font-semibold">
                                <Box className="w-3 h-3 text-blue-600" />
                                <span>{stock.carton}</span>
                                <Wine className="w-3 h-3 text-amber-600 ml-1" />
                                <span>{stock.bottle}</span>
                              </div>
                              <p className="text-[10px] text-slate-400">
                                Total : {stock.total} btl
                              </p>
                            </div>
                          ) : (
                            <span className="text-[10px] italic text-slate-400">
                              Non initialisé
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-50">
                          <label className="space-y-0.5">
                            <span className="text-[10px] font-semibold text-slate-500">
                              Cartons
                            </span>
                            <input
                              type="number"
                              min={0}
                              value={draft.cartons}
                              disabled={!stock || stock.total <= 0}
                              onChange={(e) =>
                                onDraftChange(
                                  stockKey,
                                  "cartons",
                                  Number(e.target.value),
                                )
                              }
                              className="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-semibold text-slate-900 disabled:opacity-50"
                            />
                          </label>

                          <label className="space-y-0.5">
                            <span className="text-[10px] font-semibold text-slate-500">
                              Bouteilles
                            </span>
                            <input
                              type="number"
                              min={0}
                              value={draft.bottles}
                              disabled={!stock || stock.total <= 0}
                              onChange={(e) =>
                                onDraftChange(
                                  stockKey,
                                  "bottles",
                                  Number(e.target.value),
                                )
                              }
                              className="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-semibold text-slate-900 disabled:opacity-50"
                            />
                          </label>
                        </div>

                        <button
                          type="button"
                          disabled={!stock || stock.total <= 0}
                          onClick={() =>
                            onAddToCart(
                              product,
                              capId,
                              cap.capacity,
                              Number(cap.price ?? 0),
                            )
                          }
                          className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-bold disabled:opacity-40 disabled:cursor-not-allowed transition"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Mettre dans le panier</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[11px] italic text-slate-400">
                  Aucun format disponible.
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="pt-2 flex items-center justify-between gap-3 border-t border-slate-100">
        <span className="text-xs font-medium text-slate-500">
          Page <span className="font-bold text-slate-900">{currentPage}</span>
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onPrevPage}
            disabled={currentPage <= 1 || loading}
            className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Précédent</span>
          </button>
          <button
            type="button"
            onClick={onNextPage}
            disabled={isNextDisabled}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition shadow-sm"
          >
            <span>Suivant</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
