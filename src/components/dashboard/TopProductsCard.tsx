"use client";

import {
  getTopProductsSalesStats,
  type TopProductItem,
} from "@/lib/service/dashboard/getTopProducts";
import { ReactElement, useEffect, useMemo, useState } from "react";

interface TopProductsCardProps {
  products: TopProductItem[];
  loading: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export function TopProductsCard({
  products,
  loading,
  error = null,
  onRetry,
}: TopProductsCardProps): ReactElement {
  const [search, setSearch] = useState("");
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsById, setStatsById] = useState<
    Record<string, { totalQuantity: number; sharePercent: number }>
  >({});

  const productIdsKey = useMemo(
    () => products.map((p) => p.productId).join(","),
    [products],
  );

  useEffect(() => {
    if (loading || products.length === 0) return;

    let cancelled = false;
    setStatsLoading(true);

    const ids = products.map((p) => p.productId);
    getTopProductsSalesStats(ids)
      .then((res) => {
        if (cancelled) return;
        const next: Record<
          string,
          { totalQuantity: number; sharePercent: number }
        > = {};
        for (const id of ids) {
          const stat = res.stats[id];
          next[id] = {
            totalQuantity: stat?.totalQuantity ?? 0,
            sharePercent: stat?.sharePercent ?? 0,
          };
        }
        setStatsById(next);
      })
      .catch(() => {
        if (!cancelled) setStatsById({});
      })
      .finally(() => {
        if (!cancelled) setStatsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [loading, productIdsKey, products]);

  const enrichedProducts = useMemo(() => {
    const merged = products.map((p) => {
      const s = statsById[p.productId];
      return {
        ...p,
        totalQuantity: s ? s.totalQuantity : p.totalQuantity,
        sharePercent: s ? s.sharePercent : p.sharePercent,
      };
    });

    const hasSales = merged.some((p) => p.totalQuantity > 0);
    if (!hasSales) {
      return merged;
    }

    return [...merged].sort((a, b) => b.totalQuantity - a.totalQuantity);
  }, [products, statsById]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return enrichedProducts;
    return enrichedProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.capacity.toLowerCase().includes(q),
    );
  }, [enrichedProducts, search]);

  const maxQty = Math.max(...filteredProducts.map((p) => p.totalQuantity), 0);
  const yMax = maxQty === 0 ? 100 : Math.ceil(maxQty / 50) * 50;

  const ticks = [
    yMax,
    Math.round(yMax * 0.75),
    Math.round(yMax * 0.5),
    Math.round(yMax * 0.25),
    0,
  ];

  const activeIndex =
    hoveredIndex !== null && hoveredIndex < filteredProducts.length
      ? hoveredIndex
      : 0;
  const activeProduct = filteredProducts[activeIndex];
  const minChartWidth = Math.max(680, filteredProducts.length * 76);

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-200/70 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Produits vendus ({filteredProducts.length})
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#38b2d8]" />
            Volume vendu
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#2b3a55]" />
            Plus vendu
          </span>

          {onRetry && !loading && (
            <button
              type="button"
              onClick={() => {
                setHoveredIndex(null);
                onRetry();
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100"
              title="Actualiser"
            >
              ↻
            </button>
          )}
        </div>
      </div>

      {!loading && activeProduct && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-900">
              {activeProduct.name}
            </span>
            {activeProduct.capacity && (
              <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                {activeProduct.capacity}
              </span>
            )}
          </div>
          <div className="tabular-nums text-slate-600">
            {statsLoading ? (
              <span className="text-[11px] text-slate-400">
                Calcul des ventes...
              </span>
            ) : (
              <>
                <strong className="text-slate-900">
                  {activeProduct.totalQuantity}
                </strong>{" "}
                u. · {activeProduct.sharePercent}%
              </>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="mt-4 flex-1">
        {loading ? (
          <div className="flex h-64 items-end justify-between gap-2 rounded-xl bg-slate-50/70 p-4">
            {Array.from({ length: 10 }).map((_, i) => (
              <div
                key={i}
                className="w-full animate-pulse rounded-t-full bg-slate-200"
                style={{ height: `${25 + ((i * 17) % 65)}%` }}
              />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-xs text-slate-400">
            Aucun produit trouvé
          </div>
        ) : (
          <div className="overflow-x-auto pb-2">
            <div style={{ minWidth: `${minChartWidth}px` }}>
              <div className="flex gap-3">
                <div className="flex h-60 w-9 shrink-0 flex-col justify-between pr-2 text-right text-[10px] font-medium text-slate-400 tabular-nums">
                  {ticks.map((tick, idx) => (
                    <span key={`${tick}-${idx}`}>{tick}</span>
                  ))}
                </div>

                <div className="relative flex h-60 flex-1 items-end justify-between gap-2 border-b border-l border-slate-200 px-2 pt-5">
                  {filteredProducts.map((product, index) => {
                    const heightPercent =
                      product.totalQuantity > 0 && yMax > 0
                        ? Math.max(
                            4,
                            Math.round((product.totalQuantity / yMax) * 100),
                          )
                        : 2;
                    const isTop = index === 0 && product.totalQuantity > 0;
                    const isActive = index === activeIndex;

                    return (
                      <div
                        key={`${product.productId}-${index}`}
                        onMouseEnter={() => setHoveredIndex(index)}
                        onMouseLeave={() => setHoveredIndex(null)}
                        className="group relative flex h-full flex-1 flex-col items-center justify-end"
                      >
                        {isTop && (
                          <span
                            className="mb-1.5 h-3 w-3 rounded-full bg-[#2b3a55] shadow-xs"
                            title={`Plus vendu : ${product.shortLabel}`}
                          />
                        )}

                        <div
                          className={`w-3.5 rounded-t-full transition-all duration-300 sm:w-4 ${
                            isActive
                              ? "bg-[#0284c7]"
                              : "bg-[#38b2d8] group-hover:bg-[#0284c7]"
                          }`}
                          style={{ height: `${heightPercent}%` }}
                          title={`${product.shortLabel} : ${product.totalQuantity} u. (${product.sharePercent}%)`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-2 flex gap-3">
                <div className="w-9 shrink-0" />
                <div className="flex flex-1 justify-between gap-2 px-2">
                  {filteredProducts.map((product, index) => (
                    <button
                      key={`lbl-${product.productId}-${index}`}
                      type="button"
                      onMouseEnter={() => setHoveredIndex(index)}
                      onFocus={() => setHoveredIndex(index)}
                      className="flex flex-1 flex-col items-center text-center"
                    >
                      <span className="line-clamp-1 text-[10px] font-semibold text-slate-700">
                        {product.name}
                      </span>
                      {product.capacity && (
                        <span className="line-clamp-1 text-[9px] text-slate-400">
                          {product.capacity}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
