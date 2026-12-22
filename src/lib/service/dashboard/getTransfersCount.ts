import { auth } from "@/lib/firebase/firebase";

export type TransferStatusFilter =
  | "PENDING"
  | "IN_TRANSIT"
  | "COMPLETED"
  | "CANCELLED"
  | "ALL";

export interface TransfersCountData {
  total: number;
  status: TransferStatusFilter;
}

/**
 * Récupère le nombre de transferts depuis l'API admin sécurisée.
 * Par défaut, compte les transferts au statut `PENDING`.
 */
export async function getTransfersCount(
  status: TransferStatusFilter = "PENDING",
): Promise<{ success: boolean; data?: TransfersCountData; error?: string }> {
  // 1. Vérifie qu'un administrateur est bien connecté côté client
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Vous n'êtes pas connecté. Veuillez vous reconnecter.");
  }

  // 2. Récupère un jeton Firebase frais pour l'authentification Bearer
  const token = await currentUser.getIdToken(true);

  // 3. Prépare la requête avec le statut encodé
  const query = `?status=${encodeURIComponent(status)}`;

  try {
    // 4. Appelle la route API protégée par verifyAdminRequest
    const response = await fetch(`/api/dashboard/transfers-count${query}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });

    const result = await response.json();

    // 5. Gestion explicite des erreurs HTTP ou métier
    if (!response.ok || !result.success) {
      throw new Error(
        result.message ||
          result.error ||
          "Erreur lors du comptage des transferts.",
      );
    }

    return result;
  } catch (error: any) {
    console.error("Erreur service getTransfersCount :", error);
    throw error;
  }
}
