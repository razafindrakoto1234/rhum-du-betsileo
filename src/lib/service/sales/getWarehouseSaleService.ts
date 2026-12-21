import { auth } from "@/lib/firebase/firebase";
import { SaleData } from "@/types/sales";

export interface WarehouseSaleRecord extends SaleData {
  clientName?: string | null;
  clientPhone?: string | null;
  paymentStatus?: "PAID" | "PARTIAL" | "UNPAID" | null;
}

export interface SalesPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface GetWarehouseSalesParams {
  warehouseId: string;
  page?: number;
  limit?: number;
}

export interface GetWarehouseSalesResponse {
  success: boolean;
  data?: WarehouseSaleRecord[];
  pagination?: SalesPaginationMeta;
  error?: string;
}

/**
 * Récupère les ventes paginées d'un entrepôt depuis la route dédiée.
 */
export async function getWarehouseSales(
  params: string | GetWarehouseSalesParams,
): Promise<GetWarehouseSalesResponse> {
  const normalized =
    typeof params === "string"
      ? { warehouseId: params, page: 1, limit: 10 }
      : params;

  const trimmedId = String(normalized.warehouseId ?? "").trim();
  if (!trimmedId) {
    throw new Error("Identifiant d'entrepôt manquant.");
  }

  const page = Math.max(1, Number(normalized.page ?? 1) || 1);
  const limit = Math.max(1, Number(normalized.limit ?? 10) || 10);

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Vous n'êtes pas connecté. Veuillez vous reconnecter.");
  }

  const token = await currentUser.getIdToken(true);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const query = new URLSearchParams({
      warehouseId: trimmedId,
      page: String(page),
      limit: String(limit),
    });

    const response = await fetch(
      `/api/sales/get-sales-warehouse?${query.toString()}`,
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
