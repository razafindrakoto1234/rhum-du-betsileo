"use client";

import type { PosSalesDonutPayload } from "@/app/api/dashboard/pos-sales-donut/route";
import type { SalesByMonthPayload } from "@/app/api/dashboard/sales-by-month/route";
import { PosSalesDonutCard } from "@/components/dashboard/PosSalesDonutCard";
import { SalesByMonthCard } from "@/components/dashboard/SalesByMonthCard";
import { TopProductsCard } from "@/components/dashboard/TopProductsCard";
import { getDebtSalesCount } from "@/lib/service/dashboard/getDebtSalesCount";
import { getPointsOfSaleCount } from "@/lib/service/dashboard/getPointsOfSaleCount";
import { getPosSalesDonut } from "@/lib/service/dashboard/getPosSalesDonut";
import { getRemainingTotal } from "@/lib/service/dashboard/getRemainingTotal";
import { getSalesByMonth } from "@/lib/service/dashboard/getSalesByMonth";
import {
  getTopProducts,
  type TopProductItem,
} from "@/lib/service/dashboard/getTopProducts";
import { getTransfersCount } from "@/lib/service/dashboard/getTransfersCount";
import { useRouter } from "next/navigation";
import { ReactElement, useCallback, useEffect, useState } from "react";

export default function DashboardPage(): ReactElement {
  const router = useRouter();

  // 1. Points de vente existants
  const [posCount, setPosCount] = useState<number | null>(null);
  const [loadingPos, setLoadingPos] = useState<boolean>(true);
  const [errorPos, setErrorPos] = useState<string | null>(null);

  // 2. Transferts en cours (PENDING)
  const [pendingTransfersCount, setPendingTransfersCount] = useState<
    number | null
  >(null);
  const [loadingTransfers, setLoadingTransfers] = useState<boolean>(true);
  const [errorTransfers, setErrorTransfers] = useState<string | null>(null);

  // 3. Ventes avec dette restante
  const [debtSalesCount, setDebtSalesCount] = useState<number | null>(null);
  const [loadingDebtSales, setLoadingDebtSales] = useState<boolean>(true);
  const [errorDebtSales, setErrorDebtSales] = useState<string | null>(null);

  // 4. Total global des restes en Ar
  const [totalRemainingAmount, setTotalRemainingAmount] = useState<
    number | null
  >(null);
  const [loadingRemaining, setLoadingRemaining] = useState<boolean>(true);
  const [errorRemaining, setErrorRemaining] = useState<string | null>(null);

  // 5. Produits / statistiques
  const [topProducts, setTopProducts] = useState<TopProductItem[]>([]);
  const [loadingTopProducts, setLoadingTopProducts] = useState<boolean>(true);
  const [errorTopProducts, setErrorTopProducts] = useState<string | null>(null);

  // 6. Répartition des ventes par POS (donut)
  const [posDonutData, setPosDonutData] = useState<PosSalesDonutPayload | null>(
    null,
  );
  const [loadingPosDonut, setLoadingPosDonut] = useState<boolean>(true);
  const [errorPosDonut, setErrorPosDonut] = useState<string | null>(null);

  // 7. Ventes par mois (filtrées par année existante)
  const [salesByMonthData, setSalesByMonthData] =
    useState<SalesByMonthPayload | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [loadingSalesByMonth, setLoadingSalesByMonth] = useState<boolean>(true);
  const [errorSalesByMonth, setErrorSalesByMonth] = useState<string | null>(
    null,
  );

  const formatAriary = (amount: number | null): string => {
    if (amount === null || Number.isNaN(amount)) return "--";
    return `${Math.round(amount)
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, " ")} Ar`;
  };

  const refreshTopProducts = useCallback(async () => {
    setLoadingTopProducts(true);
    setErrorTopProducts(null);
    try {
      const res = await getTopProducts(true);
      if (res.success && res.data) {
        setTopProducts(res.data.products);
      } else {
        setErrorTopProducts(
          res.error || "Impossible de charger le Top 10 produits.",
        );
      }
    } catch (error: any) {
      setErrorTopProducts(
        error?.message || "Erreur de chargement du Top 10 produits.",
      );
    } finally {
      setLoadingTopProducts(false);
    }
  }, []);

  const refreshPosDonut = useCallback(async () => {
    setLoadingPosDonut(true);
    setErrorPosDonut(null);
    try {
      const res = await getPosSalesDonut(true);
      if (res.success && res.data) {
        setPosDonutData(res.data);
      } else {
        setErrorPosDonut(
          res.error || "Impossible de charger les ventes par POS.",
        );
      }
    } catch (error: any) {
      setErrorPosDonut(
        error?.message || "Erreur de chargement des ventes par POS.",
      );
    } finally {
      setLoadingPosDonut(false);
    }
  }, []);

  const loadSalesByMonth = useCallback(
    async (year?: number | null, forceRefresh = false) => {
      setLoadingSalesByMonth(true);
      setErrorSalesByMonth(null);
      try {
        const res = await getSalesByMonth({ year, forceRefresh });
        if (res.success && res.data) {
          setSalesByMonthData(res.data);
          setSelectedYear(res.data.selectedYear);
        } else {
          setErrorSalesByMonth(
            res.error || "Impossible de charger les ventes par mois.",
          );
        }
      } catch (error: any) {
        setErrorSalesByMonth(
          error?.message || "Erreur de chargement des ventes par mois.",
        );
      } finally {
        setLoadingSalesByMonth(false);
      }
    },
    [],
  );

  const loadDashboardStats = useCallback(
    async (forceRefresh = false) => {
      setLoadingPos(true);
      setLoadingTransfers(true);
      setLoadingDebtSales(true);
      setLoadingRemaining(true);
      setLoadingTopProducts(true);
      setLoadingPosDonut(true);
      setLoadingSalesByMonth(true);

      setErrorPos(null);
      setErrorTransfers(null);
      setErrorDebtSales(null);
      setErrorRemaining(null);
      setErrorTopProducts(null);
      setErrorPosDonut(null);
      setErrorSalesByMonth(null);

      const [
        posResult,
        transfersResult,
        debtSalesResult,
        remainingResult,
        topProductsResult,
        posDonutResult,
        salesByMonthResult,
      ] = await Promise.allSettled([
        getPointsOfSaleCount(),
        getTransfersCount("PENDING"),
        getDebtSalesCount(),
        getRemainingTotal(),
        getTopProducts(forceRefresh),
        getPosSalesDonut(forceRefresh),
        getSalesByMonth({ year: selectedYear, forceRefresh }),
      ]);

      if (posResult.status === "fulfilled") {
        const res = posResult.value;
        if (res.success && res.data) setPosCount(res.data.total);
        else
          setErrorPos(res.error || "Impossible de récupérer le total des POS.");
      } else {
        setErrorPos(
          posResult.reason?.message ||
            "Erreur de chargement des points de vente.",
        );
      }
      setLoadingPos(false);

      if (transfersResult.status === "fulfilled") {
        const res = transfersResult.value;
        if (res.success && res.data) setPendingTransfersCount(res.data.total);
        else
          setErrorTransfers(
            res.error || "Impossible de récupérer les transferts en attente.",
          );
      } else {
        setErrorTransfers(
          transfersResult.reason?.message ||
            "Erreur de chargement des transferts.",
        );
      }
      setLoadingTransfers(false);

      if (debtSalesResult.status === "fulfilled") {
        const res = debtSalesResult.value;
        if (res.success && res.data) setDebtSalesCount(res.data.total);
        else
          setErrorDebtSales(
            res.error || "Impossible de récupérer les ventes avec dette.",
          );
      } else {
        setErrorDebtSales(
          debtSalesResult.reason?.message ||
            "Erreur de chargement des dettes clients.",
        );
      }
      setLoadingDebtSales(false);

      if (remainingResult.status === "fulfilled") {
        const res = remainingResult.value;
        if (res.success && res.data)
          setTotalRemainingAmount(res.data.totalRemaining);
        else
          setErrorRemaining(
            res.error || "Impossible de calculer le total des restes.",
          );
      } else {
        setErrorRemaining(
          remainingResult.reason?.message ||
            "Erreur de calcul du total des restes.",
        );
      }
      setLoadingRemaining(false);

      if (topProductsResult.status === "fulfilled") {
        const res = topProductsResult.value;
        if (res.success && res.data) setTopProducts(res.data.products);
        else
          setErrorTopProducts(
            res.error || "Impossible de charger le Top 10 produits.",
          );
      } else {
        setErrorTopProducts(
          topProductsResult.reason?.message ||
            "Erreur de chargement du Top 10 produits.",
        );
      }
      setLoadingTopProducts(false);

      if (posDonutResult.status === "fulfilled") {
        const res = posDonutResult.value;
        if (res.success && res.data) setPosDonutData(res.data);
        else
          setErrorPosDonut(
            res.error || "Impossible de charger les ventes par POS.",
          );
      } else {
        setErrorPosDonut(
          posDonutResult.reason?.message ||
            "Erreur de chargement des ventes par POS.",
        );
      }
      setLoadingPosDonut(false);

      if (salesByMonthResult.status === "fulfilled") {
        const res = salesByMonthResult.value;
        if (res.success && res.data) {
          setSalesByMonthData(res.data);
          setSelectedYear(res.data.selectedYear);
        } else {
          setErrorSalesByMonth(
            res.error || "Impossible de charger les ventes par mois.",
          );
        }
      } else {
        setErrorSalesByMonth(
          salesByMonthResult.reason?.message ||
            "Erreur de chargement des ventes par mois.",
        );
      }
      setLoadingSalesByMonth(false);
    },
    [selectedYear],
  );

  useEffect(() => {
    void loadDashboardStats(false);
  }, [loadDashboardStats]);

  const isAnyLoading =
    loadingPos ||
    loadingTransfers ||
    loadingDebtSales ||
    loadingRemaining ||
    loadingTopProducts ||
    loadingPosDonut ||
    loadingSalesByMonth;

  return (
    <div className="min-h-screen bg-[#f4f6fb] p-4 md:p-6">
      <div className="mx-auto max-w-7xl space-y-5">
        <header className="flex flex-col gap-3 rounded-2xl border border-slate-200/70 bg-white px-5 py-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900">
              Tableau de bord
            </h1>
            <p className="text-xs text-slate-500">
              Rhum du Betsileo · Vue d'ensemble
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadDashboardStats(true)}
            disabled={isAnyLoading}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
          >
            <svg
              className={`h-3.5 w-3.5 ${
                isAnyLoading ? "animate-spin text-indigo-600" : "text-slate-500"
              }`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
              />
            </svg>
            Actualiser
          </button>
        </header>

        {(errorPos || errorTransfers || errorDebtSales || errorRemaining) && (
          <div className="space-y-2">
            {errorPos && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
                Points de vente : {errorPos}
              </div>
            )}
            {errorTransfers && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
                Transferts : {errorTransfers}
              </div>
            )}
            {errorDebtSales && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
                Dettes clients : {errorDebtSales}
              </div>
            )}
            {errorRemaining && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
                Total des restes : {errorRemaining}
              </div>
            )}
          </div>
        )}

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <button
            type="button"
            onClick={() => router.push("/point-of-sale")}
            className="group relative flex min-h-[112px] items-center justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-500 to-blue-600 p-4 text-left text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <div className="relative z-10 flex h-full flex-col justify-between">
              <span className="text-xs font-medium text-white/90">
                Points de vente
              </span>
              {loadingPos ? (
                <div className="mt-2 h-7 w-14 animate-pulse rounded-md bg-white/30" />
              ) : (
                <span className="mt-2 text-2xl font-extrabold tracking-tight">
                  {posCount ?? "--"}
                </span>
              )}
            </div>
            <span className="relative z-10 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-semibold">
              Existants
            </span>
          </button>

          <button
            type="button"
            onClick={() => router.push("/transfers")}
            className="group relative flex min-h-[112px] items-center justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-sky-400 to-cyan-500 p-4 text-left text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <div className="relative z-10 flex h-full flex-col justify-between">
              <span className="text-xs font-medium text-white/95">
                Transferts en cours
              </span>
              {loadingTransfers ? (
                <div className="mt-2 h-7 w-14 animate-pulse rounded-md bg-white/30" />
              ) : (
                <span className="mt-2 text-2xl font-extrabold tracking-tight">
                  {pendingTransfersCount ?? "--"}
                </span>
              )}
            </div>
            <span className="relative z-10 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-semibold">
              EN COURS
            </span>
          </button>

          <button
            type="button"
            onClick={() => router.push("/sales")}
            className="group relative flex min-h-[112px] items-center justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 p-4 text-left text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <div className="relative z-10 flex h-full flex-col justify-between">
              <span className="text-xs font-medium text-white/95">
                Dettes clients
              </span>
              {loadingDebtSales ? (
                <div className="mt-2 h-7 w-14 animate-pulse rounded-md bg-white/30" />
              ) : (
                <span className="mt-2 text-2xl font-extrabold tracking-tight">
                  {debtSalesCount ?? "--"}
                </span>
              )}
            </div>
            <span className="relative z-10 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-semibold">
              Reste ≠ 0
            </span>
          </button>

          <button
            type="button"
            onClick={() => router.push("/sales")}
            className="group relative flex min-h-[112px] items-center justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 p-4 text-left text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <div className="relative z-10 flex h-full flex-col justify-between">
              <span className="text-xs font-medium text-white/95">
                Total des restes
              </span>
              {loadingRemaining ? (
                <div className="mt-2 h-7 w-24 animate-pulse rounded-md bg-white/30" />
              ) : (
                <span className="mt-2 text-xl font-extrabold tracking-tight sm:text-2xl">
                  {formatAriary(totalRemainingAmount)}
                </span>
              )}
            </div>
            <div className="relative z-10 flex flex-col gap-1.5">
              <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-semibold">
                Global
              </span>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] text-white/85">
                À encaisser
              </span>
            </div>
          </button>
        </section>

        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <TopProductsCard
              products={topProducts}
              loading={loadingTopProducts}
              error={errorTopProducts}
              onRetry={refreshTopProducts}
            />
          </div>

          <div className="lg:col-span-5">
            <PosSalesDonutCard
              data={posDonutData}
              loading={loadingPosDonut}
              error={errorPosDonut}
              onRefresh={refreshPosDonut}
            />
          </div>
        </section>

        <section>
          <SalesByMonthCard
            data={salesByMonthData}
            loading={loadingSalesByMonth}
            error={errorSalesByMonth}
            onSelectYear={(yr) => void loadSalesByMonth(yr, false)}
            onRefresh={() => void loadSalesByMonth(selectedYear, true)}
          />
        </section>
      </div>
    </div>
  );
}
