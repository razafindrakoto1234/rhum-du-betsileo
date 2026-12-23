import { auth } from "@/lib/firebase/firebase";
import { WarehouseStockData } from "@/types/warehouse";

export interface GetWarehouseCapacityStockPayload {
  idWarehouse: string;
  idProduct: string;
  idCapacity: string;
  capacityLabel?: string;
}

export interface WarehouseCapacityStockResponse {
  success: boolean;
  data: WarehouseStockData[];
  totals: {
    cartons: number;
    bottlesVrac: number;
    totalBottles: number;
  };
  error?: string;
}

export async function getWarehouseCapacityStock(
  payload: GetWarehouseCapacityStockPayload,
): Promise<WarehouseCapacityStockResponse> {
  const currentUser = auth.currentUser;

  if (!currentUser) {
    throw new Error("Vous devez être connecté pour effectuer cette action.");
  }

  const { idWarehouse, idProduct, idCapacity, capacityLabel } = payload;

  if (!idWarehouse || !idProduct || !idCapacity) {
    return {
      success: true,
      data: [],
      totals: { cartons: 0, bottlesVrac: 0, totalBottles: 0 },
    };
  }

  const token = await currentUser.getIdToken();

  const params = new URLSearchParams({
    idWarehouse,
    idProduct,
    idCapacity,
  });

  if (capacityLabel?.trim()) {
    params.append("capacity", capacityLabel.trim());
  }

  const response = await fetch(
    `/api/warehouse-stock/get-capacity-stock?${params.toString()}`,
    {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    },
  );

  const result = (await response.json()) as WarehouseCapacityStockResponse;

  if (!response.ok || !result.success) {
    throw new Error(
      result.error || "Impossible de récupérer le stock de cette capacité.",
    );
  }

  return result;
}
