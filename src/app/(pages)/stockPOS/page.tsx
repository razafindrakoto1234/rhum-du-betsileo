"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRightLeft,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Loader2,
  Package,
  Search,
  ShoppingCart,
  Store,
  Box,
  Wine,
} from "lucide-react";
import Link from "next/link";
import { ProductData } from "@/types/product";
import { getProducts } from "@/lib/service/product/get-products-service";
import { searchProduct } from "@/lib/service/product/search-product-service";
import { getPosStocks } from "@/lib/service/stockPOS/get-posstock-service";
import SelectWarehouseTransferModal from "./selectWarehouseTransferModal";
import TransferCartModal from "./TransferCartModal";
import {
  getTransferCart,
  TRANSFER_CART_UPDATED_EVENT,
} from "@/lib/cart/transfert-cart";

const LOW_BOTTLE_THRESHOLD = 50;

export default function StockPOSPage() {
  const searchParams = useSearchParams();

  const posId =
    searchParams.get("POSId") ||
    searchParams.get("idPOS") ||
    searchParams.get("posId");
  const posName =
    searchParams.get("POSName") || searchParams.get("posName") || "";

  const [isSelectWarehouseModalOpen, setIsSelectWarehouseModalOpen] =
    useState<boolean>(false);
  const [selectedProductForTransfer, setSelectedProductForTransfer] =
    useState<ProductData | null>(null);
  const [selectedCapacityIdForTransfer, setSelectedCapacityIdForTransfer] =
    useState<string>("");

  const [isCartModalOpen, setIsCartModalOpen] = useState<boolean>(false);
  const [cartCount, setCartCount] = useState<number>(0);

  const [products, setProducts] = useState<ProductData[]>([]);
  const [loadingProducts, setLoadingProducts] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>("");

  const [POSStocks, setPOSStocks] = useState<Record<string, any>>({});

  // Pagination (6 par page)
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [lastId, setLastId] = useState<string | null>(null);
  const [pageCursors, setPageCursors] = useState<(string | null)[]>([null]);

  const PAGE_LIMIT = 6;

  const fetchPOSStock = useCallback(async () => {
    if (!posId) return;

    try {
      const response = await getPosStocks(posId);

      if (response?.success && Array.isArray(response.POSStocks)) {
        const mapStock: Record<string, any> = {};

        response.POSStocks.forEach((item: any) => {
          const pId = item.idProduct || item.productId;
          const cId = item.idCapacity || item.capacityId;

          if (pId && cId) {
            mapStock[`${pId}_${cId}`] = {
              idPOSStock: item.idPOSStock || `${posId}_${pId}_${cId}`,
              idProduct: pId,
              idCapacity: cId,
              carton: Number(item.cartonQuantity ?? item.carton ?? 0),
              bottle: Number(item.bottleQuantity ?? item.bottle ?? 0),
              total: Number(item.totalBottles ?? item.total ?? 0),
            };
          }
        });

        setPOSStocks(mapStock);
      }
    } catch (err) {
      console.error("Erreur récupération stocks :", err);
    }
  }, [posId]);

  useEffect(() => {
    if (posId) {
      fetchPOSStock();
    }
  }, [posId, fetchPOSStock]);

  // Synchronisation du compteur de lignes du panier pour ce point de vente
  useEffect(() => {
    if (!posId) {
      setCartCount(0);
      return;
    }

    const syncCartCount = () => {
      setCartCount(getTransferCart(posId).length);
    };

    const timer = setTimeout(syncCartCount, 0);

    const handleCartUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<{ idPOS?: string }>;
      if (!customEvent.detail?.idPOS || customEvent.detail.idPOS === posId) {
        syncCartCount();
      }
    };

    window.addEventListener(TRANSFER_CART_UPDATED_EVENT, handleCartUpdated);

    return () => {
      clearTimeout(timer);
      window.removeEventListener(
        TRANSFER_CART_UPDATED_EVENT,
        handleCartUpdated,
      );
    };
  }, [posId]);

  const getStockForCapacity = (productId: string, capacityId: string) => {
    const stockKey = `${productId}_${capacityId}`;
    return (
      POSStocks[stockKey] ||
      Object.values(POSStocks).find(
        (s: any) => s.idProduct === productId && s.idCapacity === capacityId,
      )
    );
  };

  const isStockBelowThreshold = (stock: any): boolean => {
    if (!stock) return false;
    const bottleCount = Number(stock.total ?? stock.bottle ?? 0);
    return bottleCount < LOW_BOTTLE_THRESHOLD;
  };

  const isProductLowStock = (product: ProductData): boolean => {
    if (!product.capacities || product.capacities.length === 0) return false;
    return product.capacities.some((cap, cIdx) => {
      const capacityId = cap.idCapacity || (cap as any).id || `cap-${cIdx}`;
      const stock = getStockForCapacity(product.idProduct, capacityId);
      return isStockBelowThreshold(stock);
    });
  };

  const fetchOrSearchProducts = useCallback(
    async (term: string, page: number, cursor: string | null) => {
      setLoadingProducts(true);
      try {
        if (term.trim() !== "") {
          const response = await searchProduct(term);
          if (response?.data) {
            setProducts(response.data);
            setHasMore(false);
          }
        } else {
          const response = await getProducts(PAGE_LIMIT, cursor);
          if (response?.data) {
            setProducts(response.data);
            setHasMore(response.pagination?.hasMore ?? false);
            setLastId(response.pagination?.lastId || null);
          }
        }
      } catch (err) {
        console.error("Erreur lors du chargement des produits :", err);
      } finally {
        setLoadingProducts(false);
      }
    },
    [PAGE_LIMIT],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      setCurrentPage(1);
      setPageCursors([null]);
      fetchOrSearchProducts(searchTerm, 1, null);
    }, 600);
    return () => clearTimeout(timer);
  }, [searchTerm, fetchOrSearchProducts]);

  const handleNextPage = () => {
    if (!hasMore || !lastId || loadingProducts) return;
    const nextPage = currentPage + 1;
    setPageCursors((prev) => {
      const updated = [...prev];
      updated[currentPage] = lastId;
      return updated;
    });
    setCurrentPage(nextPage);
    fetchOrSearchProducts(searchTerm, nextPage, lastId);
  };

  const handlePreviousPage = () => {
    if (currentPage <= 1 || loadingProducts) return;
    const prevPage = currentPage - 1;
    const prevCursor = pageCursors[prevPage - 1] ?? null;
    setCurrentPage(prevPage);
    fetchOrSearchProducts(searchTerm, prevPage, prevCursor);
  };

  const handleOpenSelectWarehouseModal = (
    product: ProductData,
    capacityId: string,
  ) => {
    setSelectedProductForTransfer(product);
    setSelectedCapacityIdForTransfer(capacityId);
    setIsSelectWarehouseModalOpen(true);
  };

  const handleTransferSuccess = () => {
    setSelectedProductForTransfer(null);
    setSelectedCapacityIdForTransfer("");
    fetchPOSStock();
    if (posId) {
      setCartCount(getTransferCart(posId).length);
    }
  };

  const isNextDisabled = !hasMore || !lastId || loadingProducts;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12 p-6">
      <Link
        href="/pointSale"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Retour aux points de vente</span>
      </Link>

      {/* En-tête de la page */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2 flex-wrap">
            <span>Stock Point de Vente</span>
            {posName && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 text-blue-600 text-xs font-semibold rounded-full border border-blue-100">
                <Store className="w-3.5 h-3.5" />
                {posName}
              </span>
            )}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Consultez tous les produits et leurs disponibilités pour ce point
            d'encaissement
          </p>
        </div>

        {/* Recherche + Bouton Panier de transfert */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Rechercher un produit..."
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-600 transition"
            />
          </div>

          <button
            type="button"
            onClick={() => setIsCartModalOpen(true)}
            disabled={!posId}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-full text-xs font-semibold transition shadow-sm disabled:opacity-50 shrink-0"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>Panier de Transfert</span>
            {cartCount > 0 && (
              <span className="px-2 py-0.5 bg-white text-blue-700 rounded-full text-[11px] font-bold">
                {cartCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Liste des produits sous forme de grille de cartes */}
      {loadingProducts ? (
        <div className="flex flex-col items-center justify-center py-20 text-slate-400 space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          <p className="text-xs font-medium">Chargement des produits...</p>
        </div>
      ) : products.length === 0 ? (
        <div className="bg-slate-50/50 border border-dashed border-slate-200 rounded-3xl p-16 text-center text-slate-500 shadow-sm space-y-3">
          <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mx-auto">
            <Package className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-800">
            Aucun produit trouvé
          </h3>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {products.map((product) => {
            const productHasLowStock = isProductLowStock(product);

            return (
              <div
                key={product.idProduct}
                className={`bg-white rounded-3xl p-5 shadow-xl shadow-slate-100 flex flex-col justify-between space-y-4 transition-all duration-200 border ${
                  productHasLowStock
                    ? "border-red-500 ring-1 ring-red-500/30"
                    : "border-slate-100 hover:border-slate-200"
                }`}
              >
                {/* Entête de la carte (Image + Nom) */}
                <div className="flex items-start gap-3.5">
                  <div className="w-14 h-14 rounded-2xl bg-slate-50 border border-slate-100 shrink-0 flex items-center justify-center overflow-hidden shadow-inner">
                    {product.imageURL ? (
                      <img
                        src={product.imageURL}
                        alt={product.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-6 h-6 text-slate-300" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Réf : {product.idProduct.substring(0, 8)}...
                    </span>
                    <h3 className="text-sm font-bold text-slate-900 truncate mt-0.5">
                      {product.name}
                    </h3>
                  </div>
                </div>

                {/* Formats et Capacités */}
                <div className="pt-3 border-t border-slate-50 space-y-2.5">
                  <span className="text-[11px] font-bold text-slate-700 uppercase">
                    Formats & Capacités
                  </span>

                  {product.capacities && product.capacities.length > 0 ? (
                    <div className="space-y-2">
                      {product.capacities.map((cap, cIdx) => {
                        const capacityId =
                          cap.idCapacity || (cap as any).id || `cap-${cIdx}`;
                        const currentPOSStock = getStockForCapacity(
                          product.idProduct,
                          capacityId,
                        );
                        const capLowStock =
                          isStockBelowThreshold(currentPOSStock);

                        return (
                          <div
                            key={capacityId}
                            className={`p-3 rounded-2xl flex items-center justify-between gap-2 text-xs border ${
                              capLowStock
                                ? "bg-red-50/50 border-red-500"
                                : "bg-slate-50 border-slate-100"
                            }`}
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-slate-900 truncate">
                                  {cap.capacity}
                                </span>
                                <span className="text-[11px] font-semibold text-blue-600 shrink-0">
                                  Ar {cap.price?.toLocaleString("fr-FR")}
                                </span>
                              </div>

                              {currentPOSStock ? (
                                <div className="space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1">
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-blue-50 text-blue-700 rounded text-[10px] font-bold border border-blue-100">
                                      <Box className="w-2.5 h-2.5 text-blue-600" />
                                      {currentPOSStock.carton} ctn
                                    </span>
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-amber-50 text-amber-700 rounded text-[10px] font-bold border border-amber-100">
                                      <Wine className="w-2.5 h-2.5 text-amber-600" />
                                      {currentPOSStock.bottle} btl
                                    </span>
                                  </div>
                                  <div className="text-[10px] font-medium text-slate-500">
                                    Total :{" "}
                                    <span
                                      className={`font-bold ${
                                        capLowStock
                                          ? "text-red-600"
                                          : "text-slate-900"
                                      }`}
                                    >
                                      {currentPOSStock.total} btl
                                    </span>
                                  </div>
                                </div>
                              ) : (
                                <span className="text-[10px] text-slate-400 italic">
                                  Stock non renseigné
                                </span>
                              )}
                            </div>

                            <div className="shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenSelectWarehouseModal(
                                    product,
                                    capacityId,
                                  )
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold transition shadow-sm"
                                title="Choisir un entrepôt"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" />
                                <span>Transférer</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400 italic">
                      Aucune capacité disponible.
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Barre de Pagination */}
      {!loadingProducts && products.length > 0 && searchTerm.trim() === "" && (
        <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-sm flex items-center justify-between mt-6">
          <div className="text-sm font-medium text-slate-600">
            Page <span className="font-bold text-slate-900">{currentPage}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePreviousPage}
              disabled={currentPage === 1 || loadingProducts}
              className="flex items-center gap-1.5 px-4 py-2 border border-slate-200 rounded-xl text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Précédent</span>
            </button>

            <button
              type="button"
              onClick={handleNextPage}
              disabled={isNextDisabled}
              className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition shadow-md shadow-blue-500/10"
            >
              <span>Suivant</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <SelectWarehouseTransferModal
        isOpen={isSelectWarehouseModalOpen}
        onClose={() => setIsSelectWarehouseModalOpen(false)}
        idPOS={posId || ""}
        posName={posName}
        product={selectedProductForTransfer}
        capacityId={selectedCapacityIdForTransfer}
        onTransferSuccess={handleTransferSuccess}
      />

      <TransferCartModal
        isOpen={isCartModalOpen}
        onClose={() => setIsCartModalOpen(false)}
        idPOS={posId || ""}
        posName={posName}
        onSuccess={handleTransferSuccess}
      />
    </div>
  );
}
