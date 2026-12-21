"use client";

import { Loader2, Package, UserCheck, X } from "lucide-react";
import type { SaleByIdRecord } from "@/lib/service/sales/getSaleByIdService";

interface SaleDetailsModalProps {
  sale: SaleByIdRecord | null;
  loading: boolean;
  error: string;
  onClose: () => void;
}

// Formate un montant en Ariary (retourne "—" si null ou non fini)
function formatAriary(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return `Ar ${value.toLocaleString("fr-FR")}`;
}

// Formate une date ISO, Date ou Timestamp Firestore en affichage français court
function formatSaleDate(value: unknown): string {
  if (!value) return "—";
  let date: Date;

  if (value instanceof Date) {
    date = value;
  } else if (typeof value === "object") {
    const obj = value as {
      toDate?: () => Date;
      seconds?: number;
      _seconds?: number;
    };
    if (typeof obj.toDate === "function") {
      date = obj.toDate();
    } else {
      const sec = obj.seconds ?? obj._seconds;
      if (typeof sec !== "number") return "—";
      date = new Date(sec * 1000);
    }
  } else {
    date = new Date(String(value));
  }

  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Traduit l'unité technique en libellé court
function formatUnit(unit: string): string {
  if (unit === "carton") return "Carton";
  if (unit === "bottle") return "Bouteille";
  return unit || "—";
}

// Associe le statut de paiement au libellé et aux classes du badge
function getStatusBadge(status: SaleByIdRecord["paymentStatus"]) {
  if (status === "PAID") {
    return {
      label: "Payée",
      cls: "bg-emerald-50 text-emerald-700 border-emerald-100",
    };
  }
  if (status === "PARTIAL") {
    return {
      label: "Partielle",
      cls: "bg-amber-50 text-amber-700 border-amber-100",
    };
  }
  if (status === "UNPAID") {
    return {
      label: "Impayée",
      cls: "bg-rose-50 text-rose-700 border-rose-100",
    };
  }
  return {
    label: "Non suivi",
    cls: "bg-slate-100 text-slate-600 border-slate-200",
  };
}

export default function SaleDetailsModal({
  sale,
  loading,
  error,
  onClose,
}: SaleDetailsModalProps) {
  // Ne rien afficher tant qu'aucune vente n'est sélectionnée
  if (!sale && !loading && !error) return null;

  const badge = sale ? getStatusBadge(sale.paymentStatus) : null;
  const remaining = Math.max(0, Number(sale?.remainingAmount ?? 0));
  const items = sale?.items ?? [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
      <div className="bg-white border border-slate-100 rounded-3xl w-full max-w-xl max-h-[88vh] flex flex-col p-6 space-y-4 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              Détails de la vente
            </h2>
            <p className="text-xs text-slate-500 font-mono">
              {sale ? `#${sale.idSale.slice(0, 8)}` : "Chargement..."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer les détails"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-xl transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 overflow-y-auto flex-1 text-xs pr-1">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-8 text-slate-400 space-y-2">
              <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
              <span>Chargement de la vente...</span>
            </div>
          ) : error ? (
            <div className="p-3 bg-rose-50 border border-rose-100 text-rose-700 rounded-2xl font-medium">
              {error}
            </div>
          ) : (
            sale && (
              <>
                {/* Informations générales */}
                <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                      Client
                    </span>
                    <span className="font-bold text-slate-900 truncate">
                      {sale.clientName || sale.idClient || "—"}
                    </span>
                  </div>
                  {sale.clientPhone && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Téléphone</span>
                      <span className="font-semibold text-slate-700">
                        {sale.clientPhone}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Date</span>
                    <span className="font-semibold text-slate-800">
                      {formatSaleDate(sale.createdAt)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Statut</span>
                    {badge && (
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    )}
                  </div>
                </div>

                {/* Liste des produits vendus */}
                <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center gap-1.5 font-bold text-slate-800">
                    <Package className="w-3.5 h-3.5 text-blue-600" />
                    <span>Produits vendus ({items.length})</span>
                  </div>

                  {items.length === 0 ? (
                    <p className="text-slate-400 text-[11px]">
                      Aucun produit détaillé trouvé pour cette vente.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200/70">
                      {items.map((item) => (
                        <div
                          key={item.id}
                          className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">
                              {item.productName}{" "}
                              <span className="font-medium text-slate-500">
                                ({item.capacity})
                              </span>
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {item.quantity} {formatUnit(item.unit)} ×{" "}
                              {formatAriary(item.unitPrice)}
                            </p>
                          </div>
                          <span className="font-extrabold text-slate-900 shrink-0">
                            {formatAriary(item.totalPrice)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Récapitulatif financier */}
                <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 font-semibold">Total</span>
                    <span className="font-extrabold text-slate-900">
                      {formatAriary(sale.totalAmount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 font-semibold">Payé</span>
                    <span className="font-bold text-emerald-600">
                      {formatAriary(sale.paidAmount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/70">
                    <span className="text-slate-700 font-bold">Reste</span>
                    <span
                      className={`font-extrabold ${
                        remaining > 0 ? "text-amber-600" : "text-emerald-600"
                      }`}
                    >
                      {formatAriary(sale.remainingAmount)}
                    </span>
                  </div>
                </div>
              </>
            )
          )}
        </div>

        <div className="flex justify-end pt-1 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-2xl text-xs font-bold transition"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}
