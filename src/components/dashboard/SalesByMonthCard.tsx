"use client";

import type { SalesByMonthPayload } from "@/app/api/dashboard/sales-by-month/route";
import { ReactElement, useState } from "react";

interface SalesByMonthCardProps {
  data: SalesByMonthPayload | null;
  loading: boolean;
  error?: string | null;
  onSelectYear: (year: number) => void;
  onRefresh?: () => void;
}

export function SalesByMonthCard({
  data,
  loading,
  error = null,
  onSelectYear,
  onRefresh,
}: SalesByMonthCardProps): ReactElement {
  // Mois survolé ou sélectionné pour le bandeau récapitulatif
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);

  const months = data?.months ?? [];
  const availableYears = data?.availableYears ?? [];
  const selectedYear = data?.selectedYear ?? null;
  const totalSalesInYear = data?.totalSalesInYear ?? 0;

  // Échelle verticale graduée sur le nombre de ventes
  const maxCount = Math.max(...months.map((m) => m.salesCount), 0);
  const yMax = maxCount === 0 ? 10 : Math.ceil(maxCount / 5) * 5;
  const ticks = [
    yMax,
    Math.round(yMax * 0.75),
    Math.round(yMax * 0.5),
    Math.round(yMax * 0.25),
    0,
  ];

  // Mois actif (survolé ou mois ayant le plus de ventes)
  const topMonth = months.reduce(
    (best, cur) => (cur.salesCount > best.salesCount ? cur : best),
    months[0] ?? { month: 1, label: "Jan", salesCount: 0 },
  );
  const activePoint = months.find((m) => m.month === hoveredMonth) ?? topMonth;

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-200/70 bg-white p-5 shadow-xs">
      {/* En-tête : titre, sélecteur d'années existantes et bouton ↻ */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Ventes par mois</h2>
          <p className="text-[11px] text-slate-500">
            {selectedYear
              ? `${totalSalesInYear} ventes en ${selectedYear}`
              : "Aucune année disponible"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {availableYears.length > 0 && (
            <select
              value={selectedYear ?? ""}
              onChange={(e) => {
                setHoveredMonth(null);
                onSelectYear(Number(e.target.value));
              }}
              aria-label="Filtrer par année"
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 outline-none focus:border-sky-400"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          )}

          {onRefresh && (
            <button
              type="button"
              onClick={() => {
                setHoveredMonth(null);
                onRefresh();
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100"
              title="Actualiser"
            >
              ↻
            </button>
          )}
        </div>
      </div>

      {/* Bandeau du mois actif */}
      {!loading && activePoint && selectedYear && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs">
          <span className="font-semibold text-slate-800">
            {activePoint.label} {selectedYear}
          </span>
          <span className="tabular-nums text-slate-600">
            <strong className="text-slate-900">{activePoint.salesCount}</strong>{" "}
            ventes
          </span>
        </div>
      )}

      {/* Message d'erreur */}
      {error && (
        <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Graphe mensuel */}
      <div className="mt-4 flex-1">
        {loading ? (
          <div className="flex h-52 items-end justify-between gap-2 rounded-xl bg-slate-50/70 p-4">
            {Array.from({ length: 12 }).map((_, i) => (
              <div
                key={i}
                className="w-full animate-pulse rounded-t-full bg-slate-200"
                style={{ height: `${20 + ((i * 13) % 70)}%` }}
              />
            ))}
          </div>
        ) : months.length === 0 || availableYears.length === 0 ? (
          <div className="flex h-52 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400">
            Aucune vente trouvée
          </div>
        ) : (
          <div>
            <div className="flex gap-2.5">
              <div className="flex h-48 w-8 shrink-0 flex-col justify-between pr-1.5 text-right text-[10px] font-medium text-slate-400 tabular-nums">
                {ticks.map((tick, idx) => (
                  <span key={`${tick}-${idx}`}>{tick}</span>
                ))}
              </div>

              <div className="flex h-48 flex-1 items-end justify-between gap-1.5 border-b border-l border-slate-200 px-2 pt-4">
                {months.map((item) => {
                  const heightPercent =
                    item.salesCount > 0 && yMax > 0
                      ? Math.max(6, Math.round((item.salesCount / yMax) * 100))
                      : 2;
                  const isActive = activePoint?.month === item.month;
                  const isTop =
                    topMonth.salesCount > 0 && item.month === topMonth.month;

                  return (
                    <div
                      key={item.month}
                      onMouseEnter={() => setHoveredMonth(item.month)}
                      onMouseLeave={() => setHoveredMonth(null)}
                      className="group flex h-full flex-1 flex-col items-center justify-end"
                    >
                      {isTop && (
                        <span
                          className="mb-1 h-2.5 w-2.5 rounded-full bg-[#2b3a55]"
                          title={`Pic : ${item.label} (${item.salesCount})`}
                        />
                      )}
                      <div
                        className={`w-full max-w-[18px] rounded-t-full transition-all duration-300 ${
                          isActive
                            ? "bg-[#0284c7]"
                            : "bg-[#38b2d8] group-hover:bg-[#0284c7]"
                        }`}
                        style={{ height: `${heightPercent}%` }}
                        title={`${item.label} ${selectedYear} : ${item.salesCount} ventes`}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-2 flex gap-2.5">
              <div className="w-8 shrink-0" />
              <div className="flex flex-1 justify-between gap-1.5 px-2">
                {months.map((item) => (
                  <button
                    key={item.month}
                    type="button"
                    onMouseEnter={() => setHoveredMonth(item.month)}
                    onClick={() => setHoveredMonth(item.month)}
                    className="flex-1 text-center text-[10px] font-medium text-slate-600"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
