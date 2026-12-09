import { auth } from "@/lib/firebase/firebase";
import { syncTransferNotificationService } from "@/lib/service/notifications/sync-transfer-notification-service";

export interface CreateStockTransferInput {
  pointsOfSale: string;
  posName?: string;
  itemsCount?: number;
}

export interface CreatedStockTransferData {
  idTransfers: string;
  pointsOfSale: string;
  status?: string;
  [key: string]: unknown;
}

export interface CreateStockTransferResponse {
  success: boolean;
  data?: CreatedStockTransferData;
  error?: string;
}

/**
 * Crée un nouvel en-tête de transfert de stock (statut `PENDING`) pour un point de vente,
 * puis synchronise la notification associée à ce point de vente (`RESTOCK` -> `TRANSFER`
 * ou création d'une notification `TRANSFER`).
 */
export async function createStockTransferService(
  payload: CreateStockTransferInput,
): Promise<CreateStockTransferResponse> {
  const posId = (payload.pointsOfSale || "").trim();
  if (!posId) {
    throw new Error(
      "L'identifiant du point de vente (`pointsOfSale`) est obligatoire.",
    );
  }

  // Récupère l'utilisateur connecté et son jeton Firebase Auth pour l'appel API protégé
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Utilisateur non authentifié.");
  }

  const idToken = await currentUser.getIdToken();

  // 1. Appel à la route de création du transfert de stock (en statut PENDING)
  const response = await fetch("/api/stockTransfers/create", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      pointsOfSale: posId,
    }),
  });

  const data: CreateStockTransferResponse = await response.json();

  if (!response.ok || !data?.success) {
    throw new Error(
      data?.error || "Erreur lors de la création du transfert de stock.",
    );
  }

  // 2. Synchronisation de la notification pour le point de vente destinataire
  // (si une notification existe déjà pour ce `pos`, son `user` est conservé et son `type` passe à "TRANSFER" ;
  // sinon, le service/route résout le `user` du POS et crée une notification "TRANSFER")
  try {
    const labelCount =
      typeof payload.itemsCount === "number" && payload.itemsCount > 0
        ? ` (${payload.itemsCount} ligne(s))`
        : "";
    const targetPosLabel = payload.posName?.trim()
      ? payload.posName.trim()
      : `le point de vente ${posId}`;

    await syncTransferNotificationService({
      pos: posId,
      title: "Transfert de stock",
      message: `Un transfert de stock${labelCount} a été initié pour ${targetPosLabel}.`,
      type: "TRANSFER",
    });
  } catch (notifError) {
    // Log non bloquant : le transfert `PENDING` est déjà créé
    console.error(
      "Erreur lors de la synchronisation de la notification de transfert :",
      notifError,
    );
  }

  return data;
}
