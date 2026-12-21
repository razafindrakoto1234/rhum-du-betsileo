import { auth } from "@/lib/firebase/firebase";
import { getBottlesPerCarton } from "@/lib/stock/bottlesPerCarton";
import type { SaleData } from "@/types/sales";
import type { SaleItemData, SaleUnitType } from "@/types/saleItems";

export interface WarehouseSaleItemInput {
  warehouseStock: string;
  quantity: number;
  unitPrice: number;
  unit?: SaleUnitType;
  capacity?: string | null;
  bottlesPerCarton?: number;
}

export interface CreateWarehouseSaleInput {
  idWarehouse: string;
  idClient: string;
  paidAmount?: number | null;
  items: WarehouseSaleItemInput[];
}

export interface CreateWarehouseSaleResponse {
  success: boolean;
  message?: string;
  data?: {
    sale: SaleData;
    items: SaleItemData[];
  };
  error?: string;
}

export async function createWarehouseSale(
  payload: CreateWarehouseSaleInput,
): Promise<CreateWarehouseSaleResponse> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Vous n'êtes pas connecté. Veuillez vous reconnecter.");
  }

  const token = await currentUser.getIdToken(true);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  const normalizedItems = payload.items.map((item) => ({
    warehouseStock: item.warehouseStock,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    unit: item.unit ?? "bottle",
    capacity: item.capacity ?? null,
    bottlesPerCarton:
      item.bottlesPerCarton && item.bottlesPerCarton > 0
        ? item.bottlesPerCarton
        : getBottlesPerCarton(item.capacity),
  }));

  const normalizedPaidAmount =
    payload.paidAmount === undefined || payload.paidAmount === null
      ? null
      : Number(payload.paidAmount);

  try {
    const response = await fetch("/api/sales/warehouse", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        idWarehouse: payload.idWarehouse,
        idClient: payload.idClient,
        paidAmount: normalizedPaidAmount,
        items: normalizedItems,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const text = await response.text();
    let data: CreateWarehouseSaleResponse = { success: false };

    try {
      data = text ? JSON.parse(text) : { success: false };
    } catch {
      throw new Error(
        `Erreur serveur (${response.status}): Réponse non valide du serveur.`,
      );
    }

    if (!response.ok || !data.success) {
      throw new Error(
        data.error || "Échec de l'enregistrement de la vente entrepôt.",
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
