import { auth } from "@/lib/firebase/firebase";

export interface PointsOfSaleCountData {
  total: number;
  status: string;
}

/**
 * Récupère le nombre total de points de vente depuis l'API admin sécurisée.
 * @param status Filtre optionnel (ex: "ACTIVE"). Si omis, compte tous les POS.
 */
export async function getPointsOfSaleCount(
  status?: string,
): Promise<{ success: boolean; data?: PointsOfSaleCountData; error?: string }> {
  // 1. Vérification que l'utilisateur est connecté
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Vous n'êtes pas connecté. Veuillez vous reconnecter.");
  }

  // 2. Récupération d'un token Firebase frais pour l'authentification serveur
  const token = await currentUser.getIdToken(true);

  // 3. Construction de l'URL avec filtre optionnel
  const query = status?.trim()
    ? `?status=${encodeURIComponent(status.trim())}`
    : "";

  try {
    // 4. Appel de la route API protégée par verifyAdminRequest
    const response = await fetch(`/api/dashboard/pos-count${query}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });

    const result = await response.json();

    // 5. Gestion explicite des erreurs HTTP / métier
    if (!response.ok || !result.success) {
      throw new Error(
        result.message ||
          result.error ||
          "Erreur lors du comptage des points de vente.",
      );
    }

    return result;
  } catch (error: any) {
    console.error("Erreur service getPointsOfSaleCount :", error);
    throw error;
  }
}
