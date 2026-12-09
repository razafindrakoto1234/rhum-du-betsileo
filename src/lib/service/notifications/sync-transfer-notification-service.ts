import { auth } from "@/lib/firebase/firebase";
import { NotificationData, NotificationType } from "@/types/notifications";

export interface SyncTransferNotificationInput {
  pos: string;
  user?: string;
  title?: string;
  message?: string;
  type?: NotificationType;
}

export interface SyncTransferNotificationResponse {
  success: boolean;
  action?: "UPDATED" | "CREATED";
  data?: NotificationData;
  error?: string;
}

/**
 * Synchronise la notification d'un transfert pour un point de vente (`pos`) :
 * - si une notification existe déjà pour ce `pos`, met à jour son `type` en `"TRANSFER"`
 *   en conservant son `user` déjà présent et remet `isReadWeb: false` ;
 * - sinon, résout l'utilisateur rattaché au `pos` côté serveur et crée une notification `"TRANSFER"` avec `isReadWeb: false`.
 */
export async function syncTransferNotificationService(
  payload: SyncTransferNotificationInput,
): Promise<SyncTransferNotificationResponse> {
  if (!payload.pos?.trim()) {
    throw new Error("L'identifiant du point de vente (`pos`) est obligatoire.");
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Utilisateur non authentifié.");
  }

  const idToken = await currentUser.getIdToken();

  const response = await fetch("/api/notifications/sync-transfer", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      ...payload,
      pos: payload.pos.trim(),
      type: payload.type || "TRANSFER",
    }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data?.error ||
        "Erreur lors de la synchronisation de la notification de transfert.",
    );
  }

  return data;
}
