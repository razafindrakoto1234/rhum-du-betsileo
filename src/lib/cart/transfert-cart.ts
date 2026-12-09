"use client";

export interface TransferCartItem {
  /** Clé unique de la ligne : `${warehouse}_${idProduct}_${idCapacity}` */
  itemKey: string;
  idPOS: string;
  posName?: string;
  warehouse: string;
  warehouseName: string;
  idProduct: string;
  productName: string;
  idCapacity: string;
  capacityLabel: string;
  posStock: string;
  cartonQuantity: number;
  bottleQuantity: number;
  bottlesPerCarton: number;
}

const STORAGE_PREFIX = "rhum_transfer_cart_";
export const TRANSFER_CART_UPDATED_EVENT = "transfer-cart-updated";

function getStorageKey(idPOS: string): string {
  return `${STORAGE_PREFIX}${idPOS}`;
}

function notifyCartUpdated(idPOS: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(TRANSFER_CART_UPDATED_EVENT, { detail: { idPOS } }),
  );
}

/** Récupère toutes les lignes du panier pour un point de vente donné */
export function getTransferCart(idPOS: string): TransferCartItem[] {
  if (typeof window === "undefined" || !idPOS) return [];
  try {
    const raw = localStorage.getItem(getStorageKey(idPOS));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Sauvegarde le panier complet pour un point de vente */
export function saveTransferCart(idPOS: string, items: TransferCartItem[]) {
  if (typeof window === "undefined" || !idPOS) return;
  try {
    if (items.length === 0) {
      localStorage.removeItem(getStorageKey(idPOS));
    } else {
      localStorage.setItem(getStorageKey(idPOS), JSON.stringify(items));
    }
    notifyCartUpdated(idPOS);
  } catch (err) {
    console.error("Erreur sauvegarde panier transfert :", err);
  }
}

/**
 * Ajoute une ligne au panier.
 * Si le même couple (entrepôt + produit + capacité) existe déjà, cumule les quantités.
 * Si c'est un autre entrepôt, crée une ligne distincte.
 */
export function addToTransferCart(
  newItem: Omit<TransferCartItem, "itemKey">,
): TransferCartItem[] {
  const itemKey = `${newItem.warehouse}_${newItem.idProduct}_${newItem.idCapacity}`;
  const current = getTransferCart(newItem.idPOS);
  const existingIndex = current.findIndex((item) => item.itemKey === itemKey);

  let updated: TransferCartItem[];

  if (existingIndex >= 0) {
    updated = current.map((item, idx) =>
      idx === existingIndex
        ? {
            ...item,
            cartonQuantity: item.cartonQuantity + newItem.cartonQuantity,
            bottleQuantity: item.bottleQuantity + newItem.bottleQuantity,
          }
        : item,
    );
  } else {
    updated = [...current, { ...newItem, itemKey }];
  }

  saveTransferCart(newItem.idPOS, updated);
  return updated;
}

/** Supprime une ligne précise du panier */
export function removeFromTransferCart(
  idPOS: string,
  itemKey: string,
): TransferCartItem[] {
  const current = getTransferCart(idPOS);
  const updated = current.filter((item) => item.itemKey !== itemKey);
  saveTransferCart(idPOS, updated);
  return updated;
}

/** Vide complètement le panier d'un point de vente */
export function clearTransferCart(idPOS: string) {
  saveTransferCart(idPOS, []);
}
