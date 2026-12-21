"use client";

import { Loader2, ShieldCheck } from "lucide-react";
import type { CartLine } from "./warehouseSaleCart";

interface WarehouseSaleConfirmProps {
  warehouseName: string;
  clientName?: string;
  cart: CartLine[];
  totalAmount: number;
  previousRemaining: number;
  unpaidSalesCount: number;
  loadingDebt?: boolean;
  totalBottles: number;
  paidAmount: number;
  remainingAmount: number;
  submitting: boolean;
  onPaidAmountChange: (value: number) => void;
  onBack: () => void;
  onConfirm: () => void;
}

export default function WarehouseSaleConfirm({
  warehouseName,
  clientName,
  cart,
  totalAmount,
  previousRemaining,
  unpaidSalesCount,
  loadingDebt = false,
  totalBottles,
  paidAmount,
  remainingAmount,
  submitting,
  onPaidAmountChange,
  onBack,
  onConfirm,
}: WarehouseSaleConfirmProps) {
  // Montant global à régler = ancien reste du client + nouvelle vente
  const combinedTotal = previousRemaining + totalAmount;

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="bg-white border border-slate-100 rounded-3xl w-full max-w-lg p-6 space-y-4 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-50 text-blue-600 rounded-2xl">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Confirmer la vente entrepôt
            </h3>
            <p className="text-xs text-slate-500">
              {warehouseName} • Client :{" "}
              <span className="font-semibold text-slate-800">
                {clientName || "—"}
              </span>
            </p>
          </div>
        </div>

        <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-2xl">
          {cart.map((line) => {
            const lineBottles =
              line.unit === "carton"
                ? line.quantity * line.bottlesPerCarton
                : line.quantity;

            return (
              <div
                key={line.key}
                className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-slate-800 truncate">
                    {line.productName} ({line.capacityLabel})
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {line.quantity}{" "}
                    {line.unit === "carton" ? "carton(s)" : "bouteille(s)"} •{" "}
                    {lineBottles} btl
                  </p>
                </div>
                <span className="font-extrabold text-slate-900 shrink-0">
                  {(line.quantity * line.unitPrice).toLocaleString("fr-FR")} Ar
                </span>
              </div>
            );
          })}
        </div>

        <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-600">
              Nouvelle vente ({totalBottles} btl)
            </span>
            <span className="font-bold text-slate-900">
              Ar {totalAmount.toLocaleString("fr-FR")}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-600">
              Ancien reste client
              {unpaidSalesCount > 0 ? ` (${unpaidSalesCount} vente(s))` : ""}
            </span>
            {loadingDebt ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
            ) : (
              <span
                className={`font-bold ${
                  previousRemaining > 0 ? "text-amber-600" : "text-slate-500"
                }`}
              >
                Ar {previousRemaining.toLocaleString("fr-FR")}
              </span>
            )}
          </div>

          <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between">
            <span className="font-bold text-slate-800">Total cumulé</span>
            <span className="text-sm font-extrabold text-slate-900">
              Ar {combinedTotal.toLocaleString("fr-FR")}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="paid-amount-input"
              className="font-semibold text-slate-700"
            >
              Montant payé (Ar)
            </label>
            <input
              id="paid-amount-input"
              type="number"
              min={0}
              max={combinedTotal}
              value={paidAmount}
              onChange={(e) => {
                const val = Number(e.target.value);
                onPaidAmountChange(Number.isFinite(val) ? val : 0);
              }}
              className="w-36 px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-right font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-600"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => onPaidAmountChange(combinedTotal)}
              className="px-2.5 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg text-[11px] font-bold text-slate-700 transition"
            >
              Tout solder ({combinedTotal.toLocaleString("fr-FR")})
            </button>
            <button
              type="button"
              onClick={() => onPaidAmountChange(Math.round(combinedTotal / 2))}
              className="px-2.5 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg text-[11px] font-bold text-slate-700 transition"
            >
              Moitié (50 %)
            </button>
            <button
              type="button"
              onClick={() => onPaidAmountChange(0)}
              className="px-2.5 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg text-[11px] font-bold text-slate-700 transition"
            >
              Non payé (0 Ar)
            </button>
          </div>

          <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between">
            <span className="font-semibold text-slate-600">
              Reste cumulé à payer
            </span>
            <span
              className={`text-sm font-extrabold ${
                remainingAmount > 0 ? "text-amber-600" : "text-emerald-600"
              }`}
            >
              Ar {remainingAmount.toLocaleString("fr-FR")}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onBack}
            disabled={submitting}
            className="px-4 py-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-2xl text-xs font-bold transition"
          >
            Retour
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={submitting || loadingDebt}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold flex items-center gap-2 disabled:opacity-60 transition"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              {submitting ? "Enregistrement..." : "Confirmer et débiter"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
