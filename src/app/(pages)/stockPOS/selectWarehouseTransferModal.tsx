"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  Box,
  Loader2,
  Warehouse,
  Wine,
  X,
} from "lucide-react";
import { ProductData } from "@/types/product";
import { WarehouseData, WarehouseStockData } from "@/types/warehouse";
import { listenWarehouseStock } from "@/lib/service/warehouseStock/listenWarehouseStock";
import { getWarehouses } from "@/lib/service/warehouse/get-warehouse-service";
import StockTransfersModal from "./stockTransferModal";

// Seuil minimal de bouteilles requis dans l'entrepôt pour autoriser le transfert
const MIN_WAREHOUSE_BOTTLES = 100;

interface SelectWarehouseTransferModalProps {
  isOpen: boolean;
  onClose: () => void;
  idPOS: string;
  posName?: string;
  product: ProductData | null;
  capacityId: string;
  onTransferSuccess: () => void;
}

export default function SelectWarehouseTransferModal({
  isOpen,
  onClose,
  idPOS,
  posName = "",
  product,
  capacityId,
  onTransferSuccess,
}: SelectWarehouseTransferModalProps) {
  const [warehouses, setWarehouses] = useState<WarehouseData[]>([]);
  const [loadingWarehouses, setLoadingWarehouses] = useState<boolean>(false);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>("");
  const [warehouseStocks, setWarehouseStocks] = useState<WarehouseStockData[]>(
    [],
  );
  const [listening, setListening] = useState<boolean>(false);
  const [error, setError] = useState<string>("");

  // État interne pour ouvrir `StockTransfersModal` avec l'entrepôt source et ses stocks
  const [isTransferModalOpen, setIsTransferModalOpen] =
    useState<boolean>(false);
  const [confirmedWarehouse, setConfirmedWarehouse] =
    useState<WarehouseData | null>(null);
  const [confirmedStocks, setConfirmedStocks] = useState<WarehouseStockData[]>(
    [],
  );

  // Charge la liste des entrepôts actifs à l'ouverture
  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;

    const loadWarehouses = async () => {
      setLoadingWarehouses(true);
      setError("");
      setSelectedWarehouseId("");
      setWarehouseStocks([]);
      setIsTransferModalOpen(false);
      setConfirmedWarehouse(null);
      setConfirmedStocks([]);

      try {
        const response = await getWarehouses(100, null);
        if (!isMounted) return;

        const list = Array.isArray(response?.data) ? response.data : [];
        const activeList = list.filter(
          (wh) => !wh.status || wh.status === "ACTIVE",
        );

        setWarehouses(activeList);
      } catch (err: any) {
        console.error("Erreur chargement entrepôts :", err);
        if (isMounted) {
          setError(
            err?.message || "Impossible de charger la liste des entrepôts.",
          );
        }
      } finally {
        if (isMounted) {
          setLoadingWarehouses(false);
        }
      }
    };

    loadWarehouses();

    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  // Écoute le stock du produit dans l'entrepôt sélectionné en temps réel
  useEffect(() => {
    if (
      !isOpen ||
      isTransferModalOpen ||
      !selectedWarehouseId ||
      !product?.idProduct
    ) {
      setWarehouseStocks([]);
      setListening(false);
      return;
    }

    setListening(true);
    setError("");

    const stopListening = listenWarehouseStock(
      {
        idWarehouse: selectedWarehouseId,
        idProduct: product.idProduct,
      },
      (stocks) => {
        setWarehouseStocks(stocks);
        setListening(false);
      },
      (err) => {
        setError(err.message || "Erreur lors de l'écoute du stock entrepôt.");
        setListening(false);
      },
    );

    return () => stopListening();
  }, [isOpen, isTransferModalOpen, selectedWarehouseId, product?.idProduct]);

  if (!product) return null;

  const totalCartonsInWarehouse = warehouseStocks.reduce(
    (sum, item: any) => sum + Number(item.cartonQuantity ?? 0),
    0,
  );

  const totalBottlesVracInWarehouse = warehouseStocks.reduce(
    (sum, item: any) => sum + Number(item.bottleQuantity ?? 0),
    0,
  );

  const totalProductBottlesInWarehouse = warehouseStocks.reduce(
    (sum, item: any) => sum + Number(item.totalBottles ?? 0),
    0,
  );

  const isBelowMinimumThreshold =
    Boolean(selectedWarehouseId) &&
    !listening &&
    totalProductBottlesInWarehouse < MIN_WAREHOUSE_BOTTLES;

  const selectedWarehouse = warehouses.find(
    (wh) => wh.idWarehouse === selectedWarehouseId,
  );

  // Valide l'entrepôt source et ouvre `StockTransfersModal`
  const handleConfirmWarehouse = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!selectedWarehouseId || !selectedWarehouse) {
      setError("Veuillez sélectionner un entrepôt.");
      return;
    }

    if (listening) {
      setError("Veuillez patienter pendant la vérification du stock.");
      return;
    }

    if (totalProductBottlesInWarehouse < MIN_WAREHOUSE_BOTTLES) {
      setError(
        `Transfert impossible : total de ${totalProductBottlesInWarehouse} bouteille(s) dans l'entrepôt (minimum requis : ${MIN_WAREHOUSE_BOTTLES}).`,
      );
      return;
    }

    setConfirmedWarehouse(selectedWarehouse);
    setConfirmedStocks(warehouseStocks);
    setIsTransferModalOpen(true);
  };

  const handleCloseTransferModal = () => {
    setIsTransferModalOpen(false);
    setConfirmedWarehouse(null);
    setConfirmedStocks([]);
    onClose();
  };

  const handleCompleteTransfer = () => {
    setIsTransferModalOpen(false);
    setConfirmedWarehouse(null);
    setConfirmedStocks([]);
    onTransferSuccess();
    onClose();
  };

  return (
    <>
      {isOpen && !isTransferModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
                  <Warehouse className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Choisir un Entrepôt
                  </h2>
                  <p className="text-xs text-slate-500">
                    {posName
                      ? `Destination : ${posName}`
                      : `POS #${idPOS.substring(0, 8)}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-100 rounded-2xl p-3.5">
              <span className="text-[10px] font-bold uppercase text-slate-400">
                Produit concerné
              </span>
              <h3 className="text-sm font-bold text-slate-800">
                {product.name}
              </h3>
            </div>

            {error && (
              <div className="p-3 bg-rose-50 border border-rose-100 text-rose-700 rounded-xl text-xs">
                {error}
              </div>
            )}

            <form onSubmit={handleConfirmWarehouse} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Entrepôt source
                </label>
                <select
                  value={selectedWarehouseId}
                  onChange={(e) => setSelectedWarehouseId(e.target.value)}
                  disabled={loadingWarehouses || warehouses.length === 0}
                  required
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 disabled:opacity-60"
                >
                  <option value="">
                    {loadingWarehouses
                      ? "Chargement des entrepôts..."
                      : warehouses.length === 0
                        ? "Aucun entrepôt disponible"
                        : "Sélectionner un entrepôt"}
                  </option>
                  {warehouses.map((wh) => (
                    <option key={wh.idWarehouse} value={wh.idWarehouse}>
                      {wh.name}
                      {wh.location ? ` (${wh.location})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              {selectedWarehouseId && (
                <div
                  className={`rounded-2xl p-3.5 text-xs border space-y-2 ${
                    isBelowMinimumThreshold
                      ? "bg-rose-50/80 border-rose-200 text-rose-800"
                      : "bg-blue-50/70 border-blue-100 text-blue-900"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">
                      {listening
                        ? "Vérification du stock..."
                        : "Stock disponible dans l'entrepôt :"}
                    </span>
                    {listening ? (
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                    ) : (
                      <span
                        className={`font-bold ${
                          isBelowMinimumThreshold
                            ? "text-rose-600"
                            : "text-blue-700"
                        }`}
                      >
                        Total : {totalProductBottlesInWarehouse} btl(s)
                      </span>
                    )}
                  </div>

                  {!listening && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-white/80 text-blue-800 rounded-lg text-[11px] font-bold border border-blue-200/70">
                        <Box className="w-3 h-3 text-blue-600" />
                        {totalCartonsInWarehouse} carton(s)
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-white/80 text-amber-800 rounded-lg text-[11px] font-bold border border-amber-200/70">
                        <Wine className="w-3 h-3 text-amber-600" />
                        {totalBottlesVracInWarehouse} bouteille(s)
                      </span>
                    </div>
                  )}

                  {isBelowMinimumThreshold && (
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-700 pt-0.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Minimum requis : {MIN_WAREHOUSE_BOTTLES} bouteilles pour
                        autoriser le transfert.
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center gap-3 pt-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 py-2.5 border border-slate-200 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={
                    !selectedWarehouseId ||
                    loadingWarehouses ||
                    listening ||
                    isBelowMinimumThreshold
                  }
                  className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition flex items-center justify-center gap-2 shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <ArrowRightLeft className="w-4 h-4" />
                  <span>Continuer</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <StockTransfersModal
        isOpen={isTransferModalOpen}
        onClose={handleCloseTransferModal}
        idPOS={idPOS}
        posName={posName}
        warehouse={confirmedWarehouse}
        warehouseStocks={confirmedStocks}
        product={product}
        initialCapacityId={capacityId}
        onSuccess={handleCompleteTransfer}
      />
    </>
  );
}
