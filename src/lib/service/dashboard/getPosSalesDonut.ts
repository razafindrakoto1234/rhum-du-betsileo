import type { PosSalesDonutPayload } from "@/app/api/dashboard/pos-sales-donut/route";
import { auth } from "@/lib/firebase/firebase";

export interface PosSalesDonutResponse {
  success: boolean;
  data?: PosSalesDonutPayload;
  error?: string;
}

/**
 * Récupère la répartition du nombre de ventes par POS (sans chiffre d'affaires).
 * @param forceRefresh Passe `?refresh=1` pour ignorer le cache mémoire serveur.
 */
export async function getPosSalesDonut(
  forceRefresh = false,
): Promise<PosSalesDonutResponse> {
  // Vérifie la session Firebase Auth active côté web
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Vous n'êtes pas connecté. Veuillez vous reconnecter.");
  }

  // Jeton Bearer requis par `verifyAdminRequest`
  const token = await currentUser.getIdToken();
  const query = forceRefresh ? "?refresh=1" : "";

  const response = await fetch(`/api/dashboard/pos-sales-donut${query}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
  });

  const result = (await response.json()) as PosSalesDonutResponse & {
    message?: string;
  };

  if (!response.ok || !result.success) {
    throw new Error(
      result.message ||
        result.error ||
        "Erreur lors de la récupération des ventes par POS.",
    );
  }

  return result;
}
