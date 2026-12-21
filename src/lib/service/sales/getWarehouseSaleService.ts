import { auth } from "@/lib/firebase/firebase";
import { SaleData } from "@/types/sales";

export interface WarehouseSaleRecord extends SaleData {
  clientName?: string | null;
  clientPhone?: string | null;
  paymentStatus?: "PAID" | "PARTIAL" | "UNPAID" | null;
}

export interface GetWarehouseSalesResponse {
  success: boolean;
  data?: WarehouseSaleRecord[];
  error?: string;
}

/**
 * Récupère les ventes d'un entrepôt depuis la route dédiée.
 */
export async function getWarehouseSales(
  warehouseId: string,
): Promise<GetWarehouseSalesResponse> {
  const trimmedId = String(warehouseId ?? "").trim();
  if (!trimmedId) {
    throw new Error("Identifiant d'entrepôt manquant.");
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Vous n'êtes pas connecté. Veuillez vous reconnecter.");
  }

  const token = await currentUser.getIdToken(true);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(
      `/api/sales/get-sales-warehouse?warehouseId=${encodeURIComponent(trimmedId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
      },
    );

    clearTimeout(timeoutId);

    const text = await response.text();
    let data: GetWarehouseSalesResponse = { success: false };

    try {
      data = text
        ? (JSON.parse(text) as GetWarehouseSalesResponse)
        : { success: false };
    } catch {
      throw new Error(
        `Erreur serveur (${response.status}): Réponse non valide du serveur.`,
      );
    }

    if (!response.ok || !data.success) {
      throw new Error(
        data.error || "Échec du chargement des ventes de l'entrepôt.",
      );
    }

    return data;
  } catch (error: any) {
    clearTimeout(timeoutId);
    if (error?.name === "AbortError") {
      throw new Error(
        "Le serveur met trop de temps à répondre. Vérifiez votre connexion.",
      );
    }
    throw error;
  }
}
