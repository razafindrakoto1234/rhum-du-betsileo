"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Banknote,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  ReceiptText,
  RefreshCw,
  Search,
  UserCheck,
  Warehouse,
} from "lucide-react";
import AddModalConfirmation from "@/components/confirmation/addModalConfirmation";
import { updateSalePayment } from "@/lib/service/sales/updateSalePaymentService";
import {
  getSaleById,
  type SaleByIdRecord,
} from "@/lib/service/sales/getSaleByIdService";
import SalePaymentModal from "./salePaymentModal";
import SaleDetailsModal from "./saleDetailsModal";
import {
  getWarehouseSales,
  type SalesPaginationMeta,
  type WarehouseSaleRecord,
} from "@/lib/service/sales/getWarehouseSaleService";

type StatusFilter = "ALL" | "PAID" | "PARTIAL" | "UNPAID" | "LEGACY";

const PAGE_SIZE = 10;

const INITIAL_PAGINATION: SalesPaginationMeta = {
  page: 1,
  limit: PAGE_SIZE,
  total: 0,
  totalPages: 1,
  hasNextPage: false,
  hasPrevPage: false,
};

interface PaymentConfirmationSummary {
  idSale: string;
  addedAmount: number;
  paidAmount: number;
  remainingAmount: number;
}

// Formate une date ISO / Firestore en chaîne lisible (fr-FR)
function formatSaleDate(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Formate un montant en Ariary (avec repli si null)
function formatAriary(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return `Ar ${value.toLocaleString("fr-FR")}`;
}

export default function WarehouseSalesPage() {
  const searchParams = useSearchParams();
  const warehouseId = (searchParams.get("warehouseId") || "").trim();
  const warehouseName = (searchParams.get("warehouseName") || "").trim();

  const [sales, setSales] = useState<WarehouseSaleRecord[]>([]);
  const [pagination, setPagination] =
    useState<SalesPaginationMeta>(INITIAL_PAGINATION);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");

  // Orchestration de la modale de paiement externe
  const [selectedSale, setSelectedSale] = useState<WarehouseSaleRecord | null>(
    null,
  );
  const [paying, setPaying] = useState<boolean>(false);
  const [paymentError, setPaymentError] = useState<string>("");

  // Orchestration de la modale des détails de vente
  const [detailsOpen, setDetailsOpen] = useState<boolean>(false);
  const [detailsSale, setDetailsSale] = useState<SaleByIdRecord | null>(null);
  const [loadingDetails, setLoadingDetails] = useState<boolean>(false);
  const [detailsError, setDetailsError] = useState<string>("");

  // Confirmation affichée après enregistrement du paiement
  const [confirmationSummary, setConfirmationSummary] =
    useState<PaymentConfirmationSummary | null>(null);

  // Charge la page courante des ventes de l'entrepôt via le backend paginé
  const loadSales = useCallback(
    async (pageToLoad: number = currentPage) => {
      if (!warehouseId) return;

      setLoading(true);
      setError("");

      try {
        const response = await getWarehouseSales({
          warehouseId,
          page: pageToLoad,
          limit: PAGE_SIZE,
        });

        setSales(Array.isArray(response?.data) ? response.data : []);
        if (response?.pagination) {
          setPagination(response.pagination);
          setCurrentPage(response.pagination.page);
        } else {
          setPagination({
            ...INITIAL_PAGINATION,
            page: pageToLoad,
          });
        }
      } catch (err: any) {
        setError(
          err?.message || "Impossible de charger l'historique des ventes.",
        );
      } finally {
        setLoading(false);
      }
    },
    [warehouseId, currentPage],
  );

  useEffect(() => {
    loadSales(currentPage);
  }, [loadSales, currentPage]);

  // Réinitialise la page à 1 lors d'un changement d'entrepôt
  useEffect(() => {
    setCurrentPage(1);
    setPagination(INITIAL_PAGINATION);
  }, [warehouseId]);

  const handleOpenPaymentModal = (sale: WarehouseSaleRecord) => {
    setSelectedSale(sale);
    setPaymentError("");
  };

  const handleClosePaymentModal = () => {
    if (paying) return;
    setSelectedSale(null);
    setPaymentError("");
  };

  // Ouvre la modale de détails et récupère la vente fraîche via GET /api/sales/[idSale]
  const handleOpenDetailsModal = async (sale: WarehouseSaleRecord) => {
    setDetailsOpen(true);
    setDetailsError("");
    setLoadingDetails(true);
    setDetailsSale({
      idSale: sale.idSale,
      idWarehouse: sale.idWarehouse ?? "",
      idClient: sale.idClient ?? "",
      clientName: sale.clientName ?? null,
      clientPhone: sale.clientPhone ?? null,
      createdAt: sale.createdAt ?? null,
      totalAmount: sale.totalAmount ?? 0,
      paidAmount: sale.paidAmount ?? null,
      remainingAmount: sale.remainingAmount ?? null,
      paymentStatus: sale.paymentStatus ?? "LEGACY",
    });

    try {
      const response = await getSaleById(sale.idSale);
      if (response.data) {
        setDetailsSale(response.data);
      }
    } catch (err: any) {
      setDetailsError(
        err?.message || "Impossible de charger les détails de la vente.",
      );
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleCloseDetailsModal = () => {
    setDetailsOpen(false);
    setDetailsError("");
    setDetailsSale(null);
  };

  // Soumet le paiement au service et déclenche la modale de confirmation
  const handleSubmitPayment = async (amount: number) => {
    if (!selectedSale) return;

    const remaining = Math.max(0, Number(selectedSale.remainingAmount ?? 0));

    if (!Number.isFinite(amount) || amount <= 0) {
      setPaymentError("Veuillez saisir un montant supérieur à 0 Ar.");
      return;
    }

    if (amount > remaining) {
      setPaymentError(
        `Le montant ne peut pas dépasser le reste à payer (${formatAriary(remaining)}).`,
      );
      return;
    }

    setPaying(true);
    setPaymentError("");

    try {
      const response = await updateSalePayment({
        idSale: selectedSale.idSale,
        amount,
      });

      const previousPaid = Number(selectedSale.paidAmount ?? 0);
      const updated = response?.data;

      setSelectedSale(null);
      setConfirmationSummary({
        idSale: selectedSale.idSale,
        addedAmount: updated?.addedAmount ?? amount,
        paidAmount: updated?.paidAmount ?? previousPaid + amount,
        remainingAmount:
          updated?.remainingAmount ?? Math.max(0, remaining - amount),
      });
    } catch (err: any) {
      setPaymentError(
        err?.message || "Erreur lors de l'enregistrement du paiement.",
      );
    } finally {
      setPaying(false);
    }
  };

  const handleCloseConfirmation = async () => {
    setConfirmationSummary(null);
    await loadSales(currentPage);
  };

  // Filtrage par recherche (client / référence) et statut de paiement sur la page chargée
  const filteredSales = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    return sales.filter((sale) => {
      const saleStatus = sale.paymentStatus ?? "LEGACY";
      if (statusFilter !== "ALL" && saleStatus !== statusFilter) {
        return false;
      }

      if (!query) return true;
      const clientLabel = (
        sale.clientName ||
        sale.idClient ||
        ""
      ).toLowerCase();
      const idLabel = (sale.idSale || "").toLowerCase();
      return clientLabel.includes(query) || idLabel.includes(query);
    });
  }, [sales, searchTerm, statusFilter]);

  const rangeStart =
    pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const rangeEnd = Math.min(
    pagination.page * pagination.limit,
    pagination.total,
  );

  const backToStockHref = warehouseId
    ? `/stock?warehouseId=${encodeURIComponent(warehouseId)}${
        warehouseName
          ? `&warehouseName=${encodeURIComponent(warehouseName)}`
          : ""
      }`
    : "/stock";

  const displayWarehouseTitle =
    warehouseName ||
    (warehouseId ? `Dépôt #${warehouseId.slice(0, 8)}` : "Entrepôt");

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Retour vers la page stock de l'entrepôt */}
      <Link
        href={backToStockHref}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Retour au stock</span>
      </Link>

      {/* En-tête */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5 flex-wrap">
            <Warehouse className="w-6 h-6 text-blue-600 shrink-0" />
            <span>{displayWarehouseTitle}</span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 text-blue-600 text-xs font-semibold rounded-full border border-blue-100">
              <ReceiptText className="w-3.5 h-3.5" />
              Liste des ventes
            </span>
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Historique des ventes entrepôt, montants encaissés et restes à payer
          </p>
        </div>

        {warehouseId && (
          <button
            type="button"
            onClick={() => loadSales(currentPage)}
            disabled={loading}
            className="px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-2xl text-xs font-bold transition inline-flex items-center gap-2 disabled:opacity-60 self-start sm:self-auto"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            <span>Actualiser</span>
          </button>
        )}
      </div>

      {!warehouseId ? (
        <div className="bg-white border border-slate-100 rounded-3xl p-10 text-center space-y-3 shadow-sm">
          <p className="text-sm font-semibold text-slate-800">
            Aucun entrepôt sélectionné.
          </p>
          <Link
            href="/warehouse"
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-2xl text-xs font-bold"
          >
            Choisir un entrepôt
          </Link>
        </div>
      ) : (
        <>
          {/* Barre de recherche & filtre statut */}
          <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Rechercher client ou référence..."
                className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-600"
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { key: "ALL", label: "Toutes" },
                  { key: "PAID", label: "Payées" },
                  { key: "PARTIAL", label: "Partielles" },
                  { key: "UNPAID", label: "Impayées" },
                  { key: "LEGACY", label: "Sans suivi" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                    statusFilter === tab.key
                      ? "bg-blue-600 text-white"
                      : "bg-slate-50 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="p-4 bg-rose-50 border border-rose-100 text-rose-700 rounded-2xl text-sm font-medium">
              {error}
            </div>
          )}

          {/* Tableau des ventes */}
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-400 space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
              <p className="text-sm font-medium">Chargement des ventes...</p>
            </div>
          ) : filteredSales.length === 0 ? (
            <div className="bg-white border border-slate-100 rounded-3xl p-12 text-center text-slate-500 shadow-sm">
              <ReceiptText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <h3 className="text-base font-semibold text-slate-800">
                Aucune vente trouvée
              </h3>
            </div>
          ) : (
            <div className="bg-white border border-slate-100 rounded-3xl shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 uppercase text-[10px] font-bold">
                      <th className="py-3.5 px-4">Référence</th>
                      <th className="py-3.5 px-4">Client</th>
                      <th className="py-3.5 px-4">Date</th>
                      <th className="py-3.5 px-4 text-right">Total</th>
                      <th className="py-3.5 px-4 text-right">Payé</th>
                      <th className="py-3.5 px-4 text-right">Reste</th>
                      <th className="py-3.5 px-4 text-center">Statut</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSales.map((sale) => {
                      const status = sale.paymentStatus;
                      const badge =
                        status === "PAID"
                          ? {
                              label: "Payée",
                              cls: "bg-emerald-50 text-emerald-700 border-emerald-100",
                            }
                          : status === "PARTIAL"
                            ? {
                                label: "Partielle",
                                cls: "bg-amber-50 text-amber-700 border-amber-100",
                              }
                            : status === "UNPAID"
                              ? {
                                  label: "Impayée",
                                  cls: "bg-rose-50 text-rose-700 border-rose-100",
                                }
                              : {
                                  label: "Non suivi",
                                  cls: "bg-slate-100 text-slate-600 border-slate-200",
                                };

                      const hasRemaining =
                        Number(sale.remainingAmount ?? 0) > 0;

                      return (
                        <tr
                          key={sale.idSale}
                          className="hover:bg-slate-50/60 transition"
                        >
                          <td className="py-3.5 px-4 font-mono text-[11px] font-bold text-slate-800">
                            #{sale.idSale.slice(0, 8)}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                              <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                              <span>
                                {sale.clientName ||
                                  sale.idClient ||
                                  "Client inconnu"}
                              </span>
                            </div>
                            {sale.clientPhone && (
                              <p className="text-[10px] text-slate-400 pl-5">
                                {sale.clientPhone}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">
                            {formatSaleDate(sale.createdAt)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-extrabold text-slate-900 whitespace-nowrap">
                            {formatAriary(sale.totalAmount)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-bold text-emerald-600 whitespace-nowrap">
                            {formatAriary(sale.paidAmount)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-bold text-amber-600 whitespace-nowrap">
                            {formatAriary(sale.remainingAmount)}
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenDetailsModal(sale)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[11px] font-bold transition"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Détails</span>
                              </button>
                              {hasRemaining ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenPaymentModal(sale)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[11px] font-bold transition"
                                >
                                  <Banknote className="w-3.5 h-3.5" />
                                  <span>Payer</span>
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400 px-1">
                                  —
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Barre de pagination pilotée par le backend */}
              {pagination.totalPages > 1 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-t border-slate-100 bg-slate-50/50 text-xs">
                  <p className="text-slate-500">
                    Affichage{" "}
                    <span className="font-bold text-slate-800">
                      {rangeStart}–{rangeEnd}
                    </span>{" "}
                    sur{" "}
                    <span className="font-bold text-slate-800">
                      {pagination.total}
                    </span>{" "}
                    ventes
                  </p>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setCurrentPage((prev) => Math.max(1, prev - 1))
                      }
                      disabled={!pagination.hasPrevPage || loading}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-[11px] font-bold transition disabled:opacity-40 disabled:pointer-events-none"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Précédent</span>
                    </button>

                    <span className="px-2.5 py-1 text-[11px] font-bold text-slate-700">
                      Page {pagination.page} / {pagination.totalPages}
                    </span>

                    <button
                      type="button"
                      onClick={() => setCurrentPage((prev) => prev + 1)}
                      disabled={!pagination.hasNextPage || loading}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-[11px] font-bold transition disabled:opacity-40 disabled:pointer-events-none"
                    >
                      <span>Suivant</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Composant dédié à la saisie du paiement */}
      <SalePaymentModal
        sale={selectedSale}
        submitting={paying}
        error={paymentError}
        onClose={handleClosePaymentModal}
        onSubmit={handleSubmitPayment}
      />

      {/* Modale des détails d'une vente */}
      <SaleDetailsModal
        sale={detailsOpen ? detailsSale : null}
        loading={loadingDetails}
        error={detailsError}
        onClose={handleCloseDetailsModal}
      />

      {/* Confirmation après enregistrement du paiement */}
      <AddModalConfirmation
        isOpen={Boolean(confirmationSummary)}
        onClose={handleCloseConfirmation}
        title="Paiement enregistré !"
        message={
          confirmationSummary
            ? `Vente #${confirmationSummary.idSale.slice(0, 8)} • Ajouté : ${formatAriary(
                confirmationSummary.addedAmount,
              )} • Total payé : ${formatAriary(
                confirmationSummary.paidAmount,
              )} • Reste : ${formatAriary(confirmationSummary.remainingAmount)}.`
            : ""
        }
        buttonText="Continuer"
      />
    </div>
  );
}
