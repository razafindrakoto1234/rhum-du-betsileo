import type { SalesByMonthPayload } from "@/app/api/dashboard/sales-by-month/route";
import { auth } from "@/lib/firebase/firebase";

export interface SalesByMonthResponse {
  success: boolean;
  data?: SalesByMonthPayload;
  error?: string;
}

/**
 * Récupère les ventes agrégées par mois pour une année donnée,
 * ainsi que la liste des années réellement présentes dans `Sales`.
 */
export async function getSalesByMonth(options?: {
  year?: number | null;
  forceRefresh?: boolean;
}): Promise<SalesByMonthResponse> {
  // Vérifie la session Firebase Auth active côté web
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Vous n'êtes pas connecté. Veuillez vous reconnecter.");
  }

  const token = await currentUser.getIdToken();
  const params = new URLSearchParams();

  if (options?.year) params.set("year", String(options.year));
  if (options?.forceRefresh) params.set("refresh", "1");

  const query = params.toString() ? `?${params.toString()}` : "";

  const response = await fetch(`/api/dashboard/sales-by-month${query}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
  });

  const result = (await response.json()) as SalesByMonthResponse & {
    message?: string;
  };

  if (!response.ok || !result.success) {
    throw new Error(
      result.message ||
        result.error ||
        "Erreur lors de la récupération des ventes par mois.",
    );
  }

  return result;
}
