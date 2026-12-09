import { auth } from "@/lib/firebase/firebase";
import {
  StockTransfersData,
  StockTransferStatus,
} from "@/types/stockTransfers";

// Structure de réponse retournée par l'API de vérification des transferts en attente
export interface WatchPendingStockTransfersResponse {
  success: boolean;
  hasPending: boolean;
  count: number;
  data: StockTransfersData[];
}

/**
 * Interroge la route API pour récupérer les transferts de stock (`stockTransfers`)
 * ayant un statut donné (par défaut `"PENDING"`).
 */
export async function watchPendingStockTransfersService(
  status: StockTransferStatus = "PENDING",
): Promise<WatchPendingStockTransfersResponse> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Vous n'êtes pas connecté. Veuillez vous reconnecter.");
  }

  // 2. Récupère le token ID Firebase à jour pour l'authentification Bearer
  const token = await currentUser.getIdToken(true);

  // 3. Configure un timeout de 15s via AbortController pour éviter les requêtes bloquées
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const queryStatus = encodeURIComponent(String(status || "PENDING").trim());

    // 4. Appel vers la route App Router Next.js
    const response = await fetch(
      `/api/stockTransfers/watch-pending?status=${queryStatus}`,
      {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
      },
    );
    clearTimeout(timeoutId);

    // 5. Lecture et parsing sécurisé de la réponse JSON
    const text = await response.text();
    let data: any = {};

    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(
        `Erreur serveur (${response.status}): Réponse non valide du serveur.`,
      );
    }

    // 6. Gestion des erreurs HTTP renvoyées par l'API
    if (!response.ok) {
      throw new Error(
        data.error || "Échec de la vérification des transferts en attente.",
      );
    }

    return data;
  } catch (error: any) {
    clearTimeout(timeoutId);

    // Message explicite si la requête a dépassé le délai imparti
    if (error.name === "AbortError") {
      throw new Error(
        "Le serveur met trop de temps à répondre. Vérifiez votre connexion.",
      );
    }
    throw error;
  }
}
