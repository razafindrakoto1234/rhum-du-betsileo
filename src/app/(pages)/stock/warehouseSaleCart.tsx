"use client";

import { Minus, Plus, ShoppingCart, Trash2 } from "lucide-react";
import type { SaleUnitType } from "@/types/saleItems";

export interface CartLine {
  key: string; // `${warehouseStock}_${unit}`
  productId: string;
  productName: string;
  capacityId: string;
  capacityLabel: string;
  warehouseStock: string;
  unit: SaleUnitType;
  quantity: number;
  unitPrice: number;
  bottlesPerCarton: number;
  maxTotalBottles: number;
}

interface WarehouseSaleCartProps {
  cart: CartLine[];
  visibleCart: CartLine[];
  totalBottles: number;
  filterKey: string;
  onResetFilter: () => void;
  onUpdateQty: (lineKey: string, delta: number) => void;
  onUpdatePrice: (lineKey: string, price: number) => void;
  onRemoveLine: (lineKey: string) => void;
}

export default function WarehouseSaleCart({
  cart,
  visibleCart,
  totalBottles,
  filterKey,
  onResetFilter,
  onUpdateQty,
  onUpdatePrice,
  onRemoveLine,
}: WarehouseSaleCartProps) {
  return (
    <div className="pt-4 border-t border-slate-200 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
          <ShoppingCart className="w-4 h-4 text-blue-600" />
          <span>Panier ({totalBottles} btl au total)</span>
        </span>
        <div className="flex items-center gap-2">
          {filterKey !== "ALL" && (
            <button
              type="button"
              onClick={onResetFilter}
              className="text-[11px] font-semibold text-blue-600 hover:underline"
            >
              Tout afficher
            </button>
          )}
          <span className="text-[11px] font-semibold text-slate-500">
            {visibleCart.length} / {cart.length} ligne(s)
          </span>
        </div>
      </div>

      {visibleCart.length === 0 ? (
        <p className="text-xs text-slate-400 italic text-center py-4 bg-slate-50 border border-dashed border-slate-200 rounded-2xl">
          Indiquez des cartons et/ou des bouteilles puis cliquez sur « Mettre
          dans le panier ».
        </p>
      ) : (
        <div className="divide-y divide-slate-100 border border-slate-100 rounded-2xl overflow-hidden">
          {visibleCart.map((line) => {
            const lineBottles =
              line.unit === "carton"
                ? line.quantity * line.bottlesPerCarton
                : line.quantity;

            return (
              <div
                key={line.key}
                className="px-4 py-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 truncate">
                    {line.productName} — {line.capacityLabel}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {line.unit === "carton"
                      ? `Carton (${line.bottlesPerCarton} btl/carton = ${lineBottles} btl)`
                      : `Bouteille (${lineBottles} btl)`}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
                  <div className="inline-flex items-center border border-slate-200 rounded-xl bg-slate-50">
                    <button
                      type="button"
                      onClick={() => onUpdateQty(line.key, -1)}
                      className="p-1.5 text-slate-600 hover:bg-slate-200/70 rounded-l-xl"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="px-2.5 font-bold text-slate-900">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateQty(line.key, 1)}
                      className="p-1.5 text-slate-600 hover:bg-slate-200/70 rounded-r-xl"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  <input
                    type="number"
                    min={0}
                    value={line.unitPrice}
                    onChange={(e) =>
                      onUpdatePrice(line.key, Number(e.target.value))
                    }
                    className="w-24 px-2 py-1 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-right text-slate-900"
                    title="Prix unitaire (Ar)"
                  />

                  <span className="w-24 text-right font-extrabold text-slate-900">
                    {(line.quantity * line.unitPrice).toLocaleString("fr-FR")}{" "}
                    Ar
                  </span>

                  <button
                    type="button"
                    onClick={() => onRemoveLine(line.key)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                    aria-label="Retirer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
