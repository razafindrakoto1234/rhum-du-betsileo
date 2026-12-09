"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRightLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Loader2,
  Package,
  Search,
  Warehouse,
} from "lucide-react";
import {
  getStockTransfersService,
  PaginationMeta,
  StockTransferWithItems,
} from "@/lib/service/stockTransfers/get-stock-transfers-service";

const PAGE_SIZE = 10;

function formatDateTime(value: any): string {
  if (!value) return "—";

  let ms = 0;
  if (typeof value.toMillis === "function") {
    ms = value.toMillis();
  } else if (typeof value.seconds === "number") {
    ms = value.seconds * 1000;
  } else if (value instanceof Date) {
    ms = value.getTime();
  } else if (typeof value === "number") {
    ms = value;
  } else if (typeof value === "string") {
    const parsed = Date.parse(value);
    ms = Number.isNaN(parsed) ? 0 : parsed;
  }

  if (!ms) return "—";

  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));
}

function getStatusBadge(status: string) {
  const normalized = String(status || "").toUpperCase();

  switch (normalized) {
    case "PENDING":
      return {
        label: "En attente",
        className: "bg-amber-50 text-amber-700 border-amber-200",
      };
    case "COMPLETED":
    case "RECEIVED":
    case "VALIDATED":
      return {
        label: normalized,
        className: "bg-emerald-50 text-emerald-700 border-emerald-200",
      };
    case "CANCELLED":
    case "REJECTED":
      return {
        label: normalized,
        className: "bg-rose-50 text-rose-700 border-rose-200",
      };
    default:
      return {
        label: normalized || "INCONNU",
        className: "bg-slate-100 text-slate-700 border-slate-200",
      };
  }
}

export default function TransfersTrackingPage() {
  const [transfers, setTransfers] = useState<StockTransferWithItems[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: PAGE_SIZE,
    totalItems: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPrevPage: false,
  });
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");

  const loadTransfers = useCallback(
    async (pageToLoad: number, query: string) => {
      setLoading(true);
      setError("");

      try {
        const res = await getStockTransfersService({
          page: pageToLoad,
          limit: PAGE_SIZE,
          search: query,
        });

        setTransfers(res.data || []);
        if (res.pagination) {
          setPagination(res.pagination);
          setCurrentPage(res.pagination.page);
        }
      } catch (err: unknown) {
        console.error("Erreur chargement des transferts :", err);
        setError(
          err instanceof Error
            ? err.message
            : "Impossible de charger la liste des transferts.",
        );
        setTransfers([]);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    loadTransfers(currentPage, searchTerm);
  }, [currentPage, searchTerm, loadTransfers]);

  const handleSearchChange = (value: string) => {
    setSearchTerm(value);
    setCurrentPage(1);
  };

  const toggleExpandRow = (idTransfers: string) => {
    setExpandedIds((prev) =>
      prev.includes(idTransfers)
        ? prev.filter((id) => id !== idTransfers)
        : [...prev, idTransfers],
    );
  };

  return (
    <div className="max-w-7xl mx-auto p-6 space-y-6">
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
                <ArrowRightLeft className="w-5 h-5" />
              </div>
              <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
                Suivi des transferts
              </h1>
            </div>
            <p className="text-xs text-slate-500">
              Consultez l'état et l'historique des transferts de stock vers vos
              points de vente.
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Rechercher un transfert..."
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-600 transition"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl text-xs font-medium">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4">Référence</th>
                <th className="py-3.5 px-4">Point de vente</th>
                <th className="py-3.5 px-4">Statut</th>
                <th className="py-3.5 px-4">Lignes (items)</th>
                <th className="py-3.5 px-4">Date de mise à jour</th>
                <th className="py-3.5 px-4 text-right">Détails</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-14 text-center">
                    <div className="inline-flex items-center gap-2 text-slate-500 font-medium">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                      <span>Chargement des transferts...</span>
                    </div>
                  </td>
                </tr>
              ) : transfers.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-14 text-center text-slate-500 font-medium"
                  >
                    Aucun transfert trouvé.
                  </td>
                </tr>
              ) : (
                transfers.map((transfer) => {
                  const isExpanded = expandedIds.includes(transfer.idTransfers);
                  const badge = getStatusBadge(transfer.status);
                  const effectiveDate =
                    transfer.updatedAt || transfer.createdAt;

                  return (
                    <React.Fragment key={transfer.idTransfers}>
                      <tr className="hover:bg-slate-50/70 transition">
                        <td className="py-3.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                          #{transfer.idTransfers.slice(0, 8)}
                        </td>

                        <td className="py-3.5 px-4 font-semibold text-slate-800 whitespace-nowrap">
                          {transfer.posName || transfer.pointsOfSale || "—"}
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-blue-50 text-blue-700 rounded-lg font-bold text-[11px]">
                            <Package className="w-3.5 h-3.5" />
                            <span>{transfer.itemsCount} ligne(s)</span>
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-slate-500 whitespace-nowrap">
                          {formatDateTime(effectiveDate)}
                        </td>

                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              toggleExpandRow(transfer.idTransfers)
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 font-semibold transition"
                          >
                            <span>
                              {isExpanded ? "Masquer" : "Voir lignes"}
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/60">
                          <td colSpan={6} className="p-4">
                            {transfer.items.length === 0 ? (
                              <p className="text-xs text-slate-500 italic">
                                Aucune ligne enregistrée pour ce transfert.
                              </p>
                            ) : (
                              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                                <table className="w-full text-left border-collapse">
                                  <thead>
                                    <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-bold uppercase text-slate-500">
                                      <th className="py-2.5 px-3.5">Produit</th>
                                      <th className="py-2.5 px-3.5">
                                        Capacité
                                      </th>
                                      <th className="py-2.5 px-3.5">
                                        Entrepôt source
                                      </th>
                                      <th className="py-2.5 px-3.5">Cartons</th>
                                      <th className="py-2.5 px-3.5">
                                        Bouteilles
                                      </th>
                                      <th className="py-2.5 px-3.5">
                                        Reçu (Ctn / Btl)
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100 text-xs">
                                    {transfer.items.map((line) => (
                                      <tr key={line.idTransferItem}>
                                        <td className="py-2.5 px-3.5 font-semibold text-slate-800">
                                          {line.productName || "—"}
                                        </td>
                                        <td className="py-2.5 px-3.5 text-slate-600">
                                          {line.capacityLabel || "—"}
                                        </td>
                                        <td className="py-2.5 px-3.5 text-blue-700 font-medium">
                                          <span className="inline-flex items-center gap-1">
                                            <Warehouse className="w-3.5 h-3.5" />
                                            <span>
                                              {line.warehouseName ||
                                                line.warehouse ||
                                                "—"}
                                            </span>
                                          </span>
                                        </td>
                                        <td className="py-2.5 px-3.5 font-bold text-slate-800">
                                          {line.cartonQuantity} ctn
                                        </td>
                                        <td className="py-2.5 px-3.5 font-bold text-amber-700">
                                          {line.bottleQuantity} btl
                                        </td>
                                        <td className="py-2.5 px-3.5 font-bold text-emerald-700">
                                          {line.receiveCarton ?? 0} ctn /{" "}
                                          {line.receiveBottle ?? 0} btl
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 bg-slate-50/70 border-t border-slate-200 text-xs">
          <div className="text-slate-500 font-medium">
            Page{" "}
            <span className="font-bold text-slate-800">{pagination.page}</span>{" "}
            sur{" "}
            <span className="font-bold text-slate-800">
              {pagination.totalPages}
            </span>{" "}
            ({pagination.totalItems} transfert(s) — {pagination.limit} / page)
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={!pagination.hasPrevPage || loading}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40 transition"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Précédent</span>
            </button>

            {Array.from({ length: pagination.totalPages }, (_, i) => i + 1)
              .slice(
                Math.max(0, pagination.page - 3),
                Math.min(pagination.totalPages, pagination.page + 2),
              )
              .map((pageNum) => (
                <button
                  key={pageNum}
                  type="button"
                  onClick={() => setCurrentPage(pageNum)}
                  disabled={loading}
                  className={`w-8 h-8 rounded-xl font-bold transition ${
                    pageNum === pagination.page
                      ? "bg-blue-600 text-white shadow-sm"
                      : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {pageNum}
                </button>
              ))}

            <button
              type="button"
              onClick={() =>
                setCurrentPage((p) => Math.min(pagination.totalPages, p + 1))
              }
              disabled={!pagination.hasNextPage || loading}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40 transition"
            >
              <span>Suivant</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
