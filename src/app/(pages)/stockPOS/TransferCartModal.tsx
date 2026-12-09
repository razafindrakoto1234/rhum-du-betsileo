"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRightLeft,
  Box,
  Loader2,
  ShoppingCart,
  Trash2,
  Warehouse,
  Wine,
  X,
} from "lucide-react";
import { createStockTransferService } from "@/lib/service/stockTransfers/create-stock-transfer-service";
import { createTransferItemService } from "@/lib/service/transferItem/create-transfer-item-service";
import AddModalConfirmation from "@/components/confirmation/addModalConfirmation";
import {
  clearTransferCart,
  getTransferCart,
  removeFromTransferCart,
  TRANSFER_CART_UPDATED_EVENT,
  TransferCartItem,
} from "@/lib/cart/transfert-cart";

interface TransferCartModalProps {
  isOpen: boolean;
  onClose: () => void;
  idPOS: string;
  posName?: string;
  onSuccess: () => void;
}

/**
 * Modale affichant le panier de transfert d'un point de vente (idPOS)
 * et gérant la création groupée du transfert en base (PENDING + lignes).
 */
export default function TransferCartModal({
  isOpen,
  onClose,
  idPOS,
  posName = "",
  onSuccess,
}: TransferCartModalProps) {
  // Lignes du panier chargées depuis le stockage local pour ce POS
  const [items, setItems] = useState<TransferCartItem[]>([]);
  // État de chargement pendant l'envoi des requêtes de validation
  const [submitting, setSubmitting] = useState<boolean>(false);
  // Message d'erreur éventuel affiché dans la modale
  const [error, setError] = useState<string>("");
  // Affiche la modale de confirmation une fois le transfert validé
  const [showConfirmation, setShowConfirmation] = useState<boolean>(false);

  // Synchronise l'état local avec le panier persisté pour `idPOS`
  const syncCart = useCallback(() => {
    setItems(getTransferCart(idPOS));
  }, [idPOS]);

  useEffect(() => {
    if (!isOpen) return;

    // Réagit aux mises à jour du panier déclenchées depuis d'autres composants
    const handleCartEvent = (e: Event) => {
      const customEvent = e as CustomEvent<{ idPOS?: string }>;
      if (!customEvent.detail?.idPOS || customEvent.detail.idPOS === idPOS) {
        syncCart();
      }
    };

    // Réinitialise l'état d'ouverture de façon asynchrone pour éviter les rendus en cascade
    const timer = setTimeout(() => {
      setError("");
      setShowConfirmation(false);
      syncCart();
    }, 0);

    window.addEventListener(TRANSFER_CART_UPDATED_EVENT, handleCartEvent);

    return () => {
      clearTimeout(timer);
      window.removeEventListener(TRANSFER_CART_UPDATED_EVENT, handleCartEvent);
    };
  }, [isOpen, idPOS, syncCart]);

  // Ne rend rien si la modale est fermée et qu'aucune confirmation n'est affichée
  if (!isOpen && !showConfirmation) return null;

  // Supprime une ligne précise du panier
  const handleRemoveItem = (itemKey: string) => {
    setError("");
    const updated = removeFromTransferCart(idPOS, itemKey);
    setItems(updated);
  };

  // Vide toutes les lignes du panier pour ce point de vente
  const handleClearCart = () => {
    setError("");
    clearTransferCart(idPOS);
    setItems([]);
  };

  // Valide le lot : crée d'abord l'en-tête PENDING, puis chaque ligne `transfersItem`
  const handleValidateTransfer = async () => {
    setError("");

    if (!idPOS) {
      setError("Point de vente introuvable.");
      return;
    }

    if (items.length === 0) {
      setError("Le panier de transfert est vide.");
      return;
    }

    setSubmitting(true);

    try {
      // Étape 1 : création unique de l'en-tête du transfert (statut PENDING)
      const transferRes = await createStockTransferService({
        pointsOfSale: idPOS,
      });

      const createdTransferId = transferRes.data?.idTransfers;
      if (!createdTransferId) {
        throw new Error(
          "Identifiant du transfert non retourné par le serveur.",
        );
      }

      // Étape 2 : création séquentielle de chaque ligne avec son entrepôt source
      for (const item of items) {
        await createTransferItemService({
          transfers: createdTransferId,
          posStock: item.posStock,
          cartonQuantity: item.cartonQuantity,
          bottleQuantity: item.bottleQuantity,
          warehouse: item.warehouse,
          idProduct: item.idProduct,
          idCapacity: item.idCapacity,
        });
      }

      // Étape 3 : nettoyage du panier et affichage de la confirmation
      clearTransferCart(idPOS);
      setItems([]);
      setShowConfirmation(true);
    } catch (err: unknown) {
      console.error("Erreur validation panier transfert :", err);
      const message =
        err instanceof Error
          ? err.message
          : "Erreur lors de la validation du transfert. Vérifiez les stocks disponibles.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  // Ferme la confirmation et notifie la page parente pour rafraîchir les données
  const handleCloseConfirmation = () => {
    setShowConfirmation(false);
    onSuccess();
    onClose();
  };

  // Calcule le nombre total de bouteilles cumulées sur l'ensemble du panier
  const totalBottlesAllItems = items.reduce(
    (sum, item) =>
      sum + item.cartonQuantity * item.bottlesPerCarton + item.bottleQuantity,
    0,
  );

  return (
    <>
      {isOpen && !showConfirmation && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-5 max-h-[90vh] flex flex-col">
            {/* En-tête : titre, compteur de lignes, POS cible et bouton fermer */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
                  <ShoppingCart className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Panier de transfert ({items.length})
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
                disabled={submitting}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Zone d'affichage des erreurs */}
            {error && (
              <div className="p-3 bg-rose-50 border border-rose-100 text-rose-700 rounded-xl text-xs">
                {error}
              </div>
            )}

            {/* Liste scrollable des articles ajoutés au panier */}
            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {items.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-500 bg-slate-50 rounded-2xl border border-slate-100">
                  Aucune ligne dans le panier pour ce point de vente.
                </div>
              ) : (
                items.map((item) => {
                  const lineBottles =
                    item.cartonQuantity * item.bottlesPerCarton +
                    item.bottleQuantity;

                  return (
                    <div
                      key={item.itemKey}
                      className="bg-slate-50 border border-slate-100 rounded-2xl p-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1.5 min-w-0">
                        {/* Nom du produit et badge de capacité */}
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-slate-800">
                            {item.productName}
                          </span>
                          {item.capacityLabel && (
                            <span className="px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-100 rounded-lg text-[11px] font-bold">
                              {item.capacityLabel}
                            </span>
                          )}
                        </div>

                        {/* Entrepôt source de cette ligne */}
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700">
                          <Warehouse className="w-3.5 h-3.5 shrink-0" />
                          <span>Entrepôt : {item.warehouseName}</span>
                        </div>

                        {/* Détail cartons, bouteilles et équivalent total en bouteilles */}
                        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-white text-blue-800 rounded-lg font-bold border border-blue-100">
                            <Box className="w-3 h-3 text-blue-600" />
                            {item.cartonQuantity} ctn
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-white text-amber-800 rounded-lg font-bold border border-amber-100">
                            <Wine className="w-3 h-3 text-amber-600" />
                            {item.bottleQuantity} btl
                          </span>
                          <span className="text-slate-600 font-semibold">
                            = {lineBottles} btl(s)
                          </span>
                        </div>
                      </div>

                      {/* Bouton de suppression de la ligne */}
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.itemKey)}
                        disabled={submitting}
                        title="Supprimer cette ligne"
                        className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Pied de modale : récapitulatif global et actions Vider / Valider */}
            {items.length > 0 && (
              <div className="border-t border-slate-100 pt-4 space-y-3">
                <div className="flex items-center justify-between text-xs bg-blue-50/70 border border-blue-100 rounded-2xl px-4 py-2.5 text-blue-900">
                  <span className="font-semibold">Total cumulé :</span>
                  <span className="font-bold text-blue-700">
                    {items.length} ligne(s) — {totalBottlesAllItems}{" "}
                    bouteille(s)
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleClearCart}
                    disabled={submitting}
                    className="px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Vider
                  </button>

                  <button
                    type="button"
                    onClick={handleValidateTransfer}
                    disabled={submitting}
                    className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-full text-xs font-semibold transition flex items-center justify-center gap-2 shadow-md disabled:opacity-50"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Validation en cours...</span>
                      </>
                    ) : (
                      <>
                        <ArrowRightLeft className="w-4 h-4" />
                        <span>Valider le transfert</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modale de confirmation affichée après succès de la validation */}
      <AddModalConfirmation
        isOpen={showConfirmation}
        onClose={handleCloseConfirmation}
        title="Transfert Validé !"
        message="Le transfert a été créé en statut PENDING et toutes les lignes ont mis à jour les stocks d'entrepôt."
      />
    </>
  );
}
