"use client";

import React, { useEffect, useState } from "react";
import { Box, ShoppingCart, Warehouse, Wine, X } from "lucide-react";
import { ProductData } from "@/types/product";
import { WarehouseData, WarehouseStockData } from "@/types/warehouse";
import { addToTransferCart, getTransferCart } from "@/lib/cart/transfert-cart";

interface StockTransfersModalProps {
  isOpen: boolean;
  onClose: () => void;
  idPOS: string;
  posName?: string;
  warehouse: WarehouseData | null;
  warehouseStocks?: WarehouseStockData[];
  product: ProductData | null;
  initialCapacityId?: string;
  onSuccess: () => void;
}

/**
 * Retourne le nombre de bouteilles par carton selon la contenance (affichage indicatif).
 */
function getBottlesPerCarton(capacityStr: string): number {
  const cap = capacityStr.toLowerCase();
  if (cap.includes("75") || cap.includes("75cl")) return 9;
  if (cap.includes("25") || cap.includes("25cl")) return 30;
  if (cap.includes("1l") || cap.includes("100cl")) return 6;
  return 1;
}

/**
 * Modale permettant de saisir une quantité (cartons / bouteilles) depuis un entrepôt
 * et de l'ajouter au panier de transfert du point de vente cible.
 */
export default function StockTransfersModal({
  isOpen,
  onClose,
  idPOS,
  posName = "",
  warehouse,
  warehouseStocks = [],
  product,
  initialCapacityId = "",
  onSuccess,
}: StockTransfersModalProps) {
  // Champs de saisie (chaîne vide autorisée pour faciliter la frappe)
  const [cartonQuantity, setCartonQuantity] = useState<number | "">("");
  const [bottleQuantity, setBottleQuantity] = useState<number | "">("");
  // Message d'erreur de validation
  const [error, setError] = useState<string>("");

  // Réinitialise le formulaire à chaque ouverture ou changement de produit/capacité
  useEffect(() => {
    if (!isOpen || !product) return;

    setError("");
    setCartonQuantity("");
    setBottleQuantity("");
  }, [isOpen, product, initialCapacityId]);

  // N'affiche rien si la modale est fermée ou si les données requises manquent
  if (!isOpen || !product || !warehouse) return null;

  // Détermine la capacité sélectionnée (ou la première disponible par défaut)
  const resolvedCapacityId =
    initialCapacityId ||
    product.capacities?.[0]?.idCapacity ||
    (product.capacities?.[0] as { id?: string } | undefined)?.id ||
    "";

  const selectedCap = product.capacities?.find(
    (c, idx) =>
      (c.idCapacity || (c as { id?: string }).id || `cap-${idx}`) ===
      resolvedCapacityId,
  );
  const capacityText = selectedCap?.capacity || "";
  const bottlesPerCarton = getBottlesPerCarton(capacityText);

  // Recherche le stock d'entrepôt correspondant à la capacité ciblée
  const matchingCapStock = warehouseStocks.find(
    (s) =>
      (s as unknown as { idCapacity?: string }).idCapacity ===
      resolvedCapacityId,
  );

  // Stock brut disponible dans l'entrepôt (par capacité si trouvé, sinon cumulé)
  const rawAvailableCartons = matchingCapStock
    ? Number(
        (matchingCapStock as unknown as { cartonQuantity?: number })
          .cartonQuantity ?? 0,
      )
    : warehouseStocks.reduce(
        (sum, s) =>
          sum +
          Number(
            (s as unknown as { cartonQuantity?: number }).cartonQuantity ?? 0,
          ),
        0,
      );

  const rawAvailableBottles = matchingCapStock
    ? Number(
        (matchingCapStock as unknown as { bottleQuantity?: number })
          .bottleQuantity ?? 0,
      )
    : warehouseStocks.reduce(
        (sum, s) =>
          sum +
          Number(
            (s as unknown as { bottleQuantity?: number }).bottleQuantity ?? 0,
          ),
        0,
      );

  const totalWarehouseBottles = matchingCapStock
    ? Number(
        (matchingCapStock as unknown as { totalBottles?: number })
          .totalBottles ?? 0,
      )
    : warehouseStocks.reduce(
        (sum, s) =>
          sum +
          Number((s as unknown as { totalBottles?: number }).totalBottles ?? 0),
        0,
      );

  // Vérifie si ce couple (entrepôt + produit + capacité) est déjà dans le panier
  const existingInCart = getTransferCart(idPOS).find(
    (item) =>
      item.itemKey ===
      `${warehouse.idWarehouse}_${product.idProduct}_${resolvedCapacityId}`,
  );

  // Déduit les quantités déjà réservées dans le panier pour éviter de dépasser le stock
  const availableCartons = Math.max(
    0,
    rawAvailableCartons - (existingInCart?.cartonQuantity ?? 0),
  );
  const availableBottles = Math.max(
    0,
    rawAvailableBottles - (existingInCart?.bottleQuantity ?? 0),
  );

  // Conversion numérique sécurisée pour le calcul et la validation
  const cartonsNum = Math.max(0, Number(cartonQuantity) || 0);
  const bottlesNum = Math.max(0, Number(bottleQuantity) || 0);
  const totalCalculated = cartonsNum * bottlesPerCarton + bottlesNum;

  // Valide les quantités puis ajoute la ligne au panier local
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!warehouse.idWarehouse) {
      setError("Entrepôt source introuvable.");
      return;
    }

    if (!idPOS || !resolvedCapacityId) {
      setError("Capacité ou point de vente introuvable.");
      return;
    }

    if (cartonsNum <= 0 && bottlesNum <= 0) {
      setError("Veuillez saisir une quantité en cartons ou en bouteilles.");
      return;
    }

    if (cartonsNum > availableCartons) {
      setError(
        `Quantité cartons supérieure au stock disponible (${availableCartons} ctn).`,
      );
      return;
    }

    if (bottlesNum > availableBottles) {
      setError(
        `Quantité bouteilles supérieure au stock disponible (${availableBottles} btl).`,
      );
      return;
    }

    addToTransferCart({
      idPOS,
      posName,
      warehouse: warehouse.idWarehouse,
      warehouseName: warehouse.name,
      idProduct: product.idProduct,
      productName: product.name,
      idCapacity: resolvedCapacityId,
      capacityLabel: capacityText,
      posStock: `${idPOS}_${product.idProduct}_${resolvedCapacityId}`,
      cartonQuantity: cartonsNum,
      bottleQuantity: bottlesNum,
      bottlesPerCarton,
    });

    onSuccess();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-5">
        {/* En-tête de la modale */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
              <ShoppingCart className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Ajouter au panier de transfert
              </h2>
              <p className="text-xs text-slate-500">
                {posName
                  ? `Vers : ${posName}`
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

        {/* Récapitulatif du produit, de la capacité, de l'entrepôt et des stocks */}
        <div className="bg-slate-50 border border-slate-100 rounded-2xl p-3.5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">
                Produit & Capacité
              </span>
              <h3 className="text-sm font-bold text-slate-800 truncate">
                {product.name}
              </h3>
              {capacityText && (
                <span className="inline-block mt-1 px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-100 rounded-lg text-[11px] font-bold">
                  {capacityText}
                  {selectedCap?.price
                    ? ` — Ar ${selectedCap.price.toLocaleString("fr-FR")}`
                    : ""}
                </span>
              )}
            </div>

            <div className="text-right shrink-0">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">
                Entrepôt source
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 mt-0.5">
                <Warehouse className="w-3.5 h-3.5" />
                {warehouse.name}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-slate-200/60 text-[11px]">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-white text-blue-800 rounded-lg font-bold border border-blue-100">
              <Box className="w-3 h-3 text-blue-600" />
              {availableCartons} ctn
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-white text-amber-800 rounded-lg font-bold border border-amber-100">
              <Wine className="w-3 h-3 text-amber-600" />
              {availableBottles} btl
            </span>
            <span className="text-slate-600 font-semibold ml-auto">
              Total : {totalWarehouseBottles} btl(s)
            </span>
          </div>
        </div>

        {/* Message d'erreur si la saisie est invalide ou dépasse le stock */}
        {error && (
          <div className="p-3 bg-rose-50 border border-rose-100 text-rose-700 rounded-xl text-xs">
            {error}
          </div>
        )}

        {/* Formulaire de saisie des quantités */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Cartons (max {availableCartons})
              </label>
              <input
                type="number"
                min={0}
                max={availableCartons}
                value={cartonQuantity}
                onChange={(e) =>
                  setCartonQuantity(
                    e.target.value === "" ? "" : Number(e.target.value),
                  )
                }
                placeholder="ex: 2"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Bouteilles (max {availableBottles})
              </label>
              <input
                type="number"
                min={0}
                max={availableBottles}
                value={bottleQuantity}
                onChange={(e) =>
                  setBottleQuantity(
                    e.target.value === "" ? "" : Number(e.target.value),
                  )
                }
                placeholder="ex: 0"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900"
              />
            </div>
          </div>

          {/* Aperçu du calcul total en bouteilles */}
          {selectedCap && (
            <div className="bg-blue-50/70 border border-blue-100 rounded-2xl p-3 text-xs text-blue-900 flex flex-col gap-1">
              <span className="font-semibold text-blue-800">
                Règle ({capacityText} : 1 carton = {bottlesPerCarton} btls) :
              </span>
              <span className="font-bold text-blue-700">
                {cartonsNum} carton(s) ({cartonsNum * bottlesPerCarton} btls) +{" "}
                {bottlesNum} btl(s) ={" "}
                <span className="underline">
                  {totalCalculated} bouteilles à ajouter
                </span>
              </span>
            </div>
          )}

          {/* Boutons d'action */}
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
              className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition flex items-center justify-center gap-2 shadow-md"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>Ajouter au panier</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
