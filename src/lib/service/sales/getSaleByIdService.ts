import { auth } from "@/lib/firebase/firebase";

export interface SaleItemDetail {
  id: string;
  productName: string;
  capacity: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface SaleByIdRecord {
  idSale: string;
  idWarehouse: string;
  idClient: string;
  clientName?: string | null;
  clientPhone?: string | null;
  createdAt: Date | string | null;
  totalAmount: number;
  paidAmount: number | null;
  remainingAmount: number | null;
  paymentStatus: "PAID" | "PARTIAL" | "UNPAID" | "LEGACY";
  items?: SaleItemDetail[];
}

export interface GetSaleByIdResponse {
  success: boolean;
  data?: SaleByIdRecord;
  error?: string;
}

// Récupère une vente et ses produits vendus via GET /api/sales/[idSale]
export async function getSaleById(
  idSale: string,
): Promise<GetSaleByIdResponse> {
  const saleId = String(idSale ?? "").trim();
  if (!saleId) {
    throw new Error("L'identifiant de vente (idSale) est obligatoire.");
  }

  // Vérification de la session utilisateur et récupération du token ID Firebase
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Vous n'êtes pas connecté. Veuillez vous reconnecter.");
  }

  const token = await currentUser.getIdToken(true);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(`/api/sales/${encodeURIComponent(saleId)}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const text = await response.text();
    let data: GetSaleByIdResponse = { success: false };

    // Protection contre les réponses non-JSON en cas d'erreur proxy ou serveur
    try {
      data = text
        ? (JSON.parse(text) as GetSaleByIdResponse)
        : { success: false };
    } catch {
      throw new Error(
        `Erreur serveur (${response.status}): Réponse non valide du serveur.`,
      );
    }

    if (!response.ok || !data.success || !data.data) {
      throw new Error(data.error || "Impossible de récupérer la vente.");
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
