import { auth } from "@/lib/firebase/firebase";

export interface DebtSalesCountData {
  total: number;
}

/**
 * Récupère le nombre de ventes dont `remainingAmount !== 0`
 * depuis la route admin sécurisée.
 */
export async function getDebtSalesCount(): Promise<{
  success: boolean;
  data?: DebtSalesCountData;
  error?: string;
}> {
  // 1. Vérifie la session admin côté client
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Vous n'êtes pas connecté. Veuillez vous reconnecter.");
  }

  // 2. Récupère un token Firebase frais pour l'authentification Bearer
  const token = await currentUser.getIdToken(true);

  try {
    // 3. Appel de la route API protégée par verifyAdminRequest
    const response = await fetch("/api/dashboard/debt-sales-count", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });

    const result = await response.json();

    // 4. Gestion explicite des erreurs HTTP / métier
    if (!response.ok || !result.success) {
      throw new Error(
        result.message ||
          result.error ||
          "Erreur lors du comptage des ventes avec dette.",
      );
    }

    return result;
  } catch (error: any) {
    console.error("Erreur service getDebtSalesCount :", error);
    throw error;
  }
}
