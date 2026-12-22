"use client";

import type { PosSalesDonutPayload } from "@/app/api/dashboard/pos-sales-donut/route";
import { ReactElement, useState } from "react";

// Palette des segments de l'anneau
const COLORS = [
  "#38b2d8",
  "#2b3a55",
  "#0ea5e9",
  "#14b8a6",
  "#f59e0b",
  "#6366f1",
];

interface PosSalesDonutCardProps {
  data: PosSalesDonutPayload | null;
  loading: boolean;
  error?: string | null;
  onRefresh?: () => void;
}

export function PosSalesDonutCard({
  data,
  loading,
  error = null,
  onRefresh,
}: PosSalesDonutCardProps): ReactElement {
  // POS mis en avant au survol ou au clic
  const [hoveredPosId, setHoveredPosId] = useState<string | null>(null);

  const slices = data?.slices ?? [];
  const totalSalesCount = data?.totalSalesCount ?? 0;

  // Géométrie du cercle SVG
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  // Segment actif (survolé ou premier POS par défaut)
  const activeSlice =
    slices.find((s) => s.posId === hoveredPosId) ?? slices[0] ?? null;

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-200/70 bg-white p-5 shadow-xs">
      {/* En-tête : titre, compteur global et bouton ↻ */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Ventes par Point de vente
          </h2>
          <p className="text-[11px] text-slate-500">
            {totalSalesCount} ventes rattachées aux Points de ventes
          </p>
        </div>

        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100"
            title="Actualiser"
          >
            ↻
          </button>
        )}
      </div>

      {/* Bandeau de détail du POS actif (nombre de ventes + part %) */}
      {!loading && activeSlice && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs">
          <span className="truncate font-semibold text-slate-800">
            {activeSlice.label}
          </span>
          <span className="shrink-0 tabular-nums text-slate-600">
            <strong className="text-slate-900">{activeSlice.salesCount}</strong>{" "}
            ventes · {activeSlice.sharePercent}%
          </span>
        </div>
      )}

      {/* Message d'erreur */}
      {error && (
        <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* États : chargement, vide, ou anneau + légende */}
      {loading ? (
        <div className="mt-4 flex flex-1 items-center justify-center">
          <div className="h-36 w-36 animate-pulse rounded-full bg-slate-100" />
        </div>
      ) : slices.length === 0 ? (
        <div className="mt-4 flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400">
          Aucune vente POS trouvée
        </div>
      ) : (
        <div className="mt-4 flex flex-1 flex-col items-center justify-between gap-4 sm:flex-row">
          {/* Graphique en anneau SVG */}
          <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
            <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke="#f1f5f9"
                strokeWidth="16"
              />
              {slices.map((slice, idx) => {
                const dash =
                  totalSalesCount > 0
                    ? (slice.salesCount / totalSalesCount) * circumference
                    : 0;
                const dashOffset = -offset;
                offset += dash;

                const isHighlighted = activeSlice?.posId === slice.posId;

                return (
                  <circle
                    key={slice.posId}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke={COLORS[idx % COLORS.length]}
                    strokeWidth={isHighlighted ? "19" : "16"}
                    strokeDasharray={`${dash} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    className="cursor-pointer transition-all duration-200"
                    onMouseEnter={() => setHoveredPosId(slice.posId)}
                    onMouseLeave={() => setHoveredPosId(null)}
                  />
                );
              })}
            </svg>

            {/* Total central (nombre de ventes) */}
            <div className="pointer-events-none absolute text-center">
              <div className="text-base font-bold text-slate-900 tabular-nums">
                {totalSalesCount}
              </div>
              <div className="text-[10px] text-slate-400">ventes</div>
            </div>
          </div>

          {/* Légende interactive */}
          <div className="w-full flex-1 space-y-2">
            {slices.map((slice, idx) => {
              const isHighlighted = activeSlice?.posId === slice.posId;

              return (
                <button
                  key={slice.posId}
                  type="button"
                  onMouseEnter={() => setHoveredPosId(slice.posId)}
                  onMouseLeave={() => setHoveredPosId(null)}
                  onClick={() => setHoveredPosId(slice.posId)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-xs transition ${
                    isHighlighted ? "bg-slate-50" : "hover:bg-slate-50/70"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2 font-medium text-slate-700">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: COLORS[idx % COLORS.length] }}
                    />
                    <span className="truncate">{slice.label}</span>
                  </span>
                  <span className="shrink-0 tabular-nums text-slate-600">
                    <strong className="text-slate-900">
                      {slice.salesCount}
                    </strong>{" "}
                    ({slice.sharePercent}%)
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
