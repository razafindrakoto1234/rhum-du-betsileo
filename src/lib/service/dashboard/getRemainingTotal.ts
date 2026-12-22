import { auth } from "@/lib/firebase/firebase";

export interface RemainingTotalData {
  totalRemaining: number;
  salesWithDebtCount: number;
  currency: string;
}

/**
 * Récupère le total global des montants restants (`remainingAmount > 0`)
 * depuis la route API admin sécurisée.
 */
export async function getRemainingTotal(): Promise<{
  success: boolean;
  data?: RemainingTotalData;
  error?: string;
}> {
  // 1. Vérifie qu'un utilisateur est connecté côté client
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Vous n'êtes pas connecté. Veuillez vous reconnecter.");
  }

  // 2. Récupère un jeton Firebase frais pour l'authentification Bearer
  const token = await currentUser.getIdToken(true);

  try {
    // 3. Appel vers la route protégée par verifyAdminRequest
    const response = await fetch("/api/dashboard/remaining-total", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });

    const result = await response.json();

    // 4. Gestion explicite des erreurs HTTP ou métier
    if (!response.ok || !result.success) {
      throw new Error(
        result.message ||
          result.error ||
          "Erreur lors de la récupération du total des restes.",
      );
    }

    return result;
  } catch (error: any) {
    console.error("Erreur service getRemainingTotal :", error);
    throw error;
  }
}
