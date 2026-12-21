"use client";

import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { WarehouseSaleRecord } from "@/lib/service/sales/getWarehouseSaleService";

interface SalePaymentModalProps {
  sale: WarehouseSaleRecord | null;
  submitting: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (amount: number) => void;
}

// Formate un montant en Ariary (avec repli si null)
function formatAriary(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return `Ar ${value.toLocaleString("fr-FR")}`;
}

export default function SalePaymentModal({
  sale,
  submitting,
  error,
  onClose,
  onSubmit,
}: SalePaymentModalProps) {
  const [paymentAmount, setPaymentAmount] = useState<number>(0);

  // Synchronise le montant proposé à chaque ouverture sur une nouvelle vente
  useEffect(() => {
    if (!sale) return;
    setPaymentAmount(Math.max(0, Number(sale.remainingAmount ?? 0)));
  }, [sale]);

  if (!sale) return null;

  const remaining = Math.max(0, Number(sale.remainingAmount ?? 0));
  const currentPaid = Math.max(0, Number(sale.paidAmount ?? 0));
  const safeAmount = Math.max(0, Number(paymentAmount) || 0);

  // Aperçu du cumul (le calcul final reste vérifié côté serveur)
  const previewPaid = currentPaid + safeAmount;
  const previewRemaining = Math.max(0, remaining - safeAmount);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(safeAmount);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
      <div className="bg-white border border-slate-100 rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              Nouveau paiement
            </h2>
            <p className="text-xs text-slate-500">
              Vente #{sale.idSale.slice(0, 8)} •{" "}
              {sale.clientName || sale.idClient || "Client"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Fermer la modale de paiement"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-xl transition disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 bg-rose-50 border border-rose-100 text-rose-700 rounded-2xl text-xs font-medium">
            {error}
          </div>
        )}

        <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Total vente</span>
            <span className="font-bold text-slate-900">
              {formatAriary(sale.totalAmount)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Déjà payé</span>
            <span className="font-bold text-emerald-600">
              {formatAriary(sale.paidAmount)}
            </span>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-slate-200/70">
            <span className="font-semibold text-slate-700">Reste actuel</span>
            <span className="font-extrabold text-amber-600">
              {formatAriary(remaining)}
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="new-payment-amount"
              className="text-xs font-bold text-slate-700"
            >
              Montant du paiement actuel (Ar)
            </label>
            <input
              id="new-payment-amount"
              type="number"
              min={1}
              max={remaining}
              value={paymentAmount}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                setPaymentAmount(Number.isFinite(parsed) ? parsed : 0);
              }}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-100 focus:border-emerald-600"
            />
            <button
              type="button"
              onClick={() => setPaymentAmount(remaining)}
              className="text-[11px] font-bold text-emerald-600 hover:underline"
            >
              Solder le reste ({formatAriary(remaining)})
            </button>
          </div>

          <div className="bg-emerald-50/60 border border-emerald-100 rounded-2xl p-3 space-y-1 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Nouveau total payé</span>
              <span className="font-extrabold text-emerald-700">
                {formatAriary(previewPaid)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Nouveau reste</span>
              <span className="font-extrabold text-amber-700">
                {formatAriary(previewRemaining)}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-2xl text-xs font-bold transition disabled:opacity-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60 transition"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {submitting ? "Validation..." : "Valider le paiement"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
