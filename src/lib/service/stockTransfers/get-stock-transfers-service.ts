import { auth } from "@/lib/firebase/firebase";

export interface TransferItemDetail {
  idTransferItem: string;
  transfers: string;
  posStock: string;
  cartonQuantity: number;
  bottleQuantity: number;
  receiveCarton?: number;
  receiveBottle?: number;
  warehouse: string;
  warehouseName?: string;
  idProduct: string;
  productName?: string;
  idCapacity: string;
  capacityLabel?: string;
  createdAt?: any;
}

export interface StockTransferWithItems {
  idTransfers: string;
  pointsOfSale: string;
  posName?: string;
  status: string;
  createdAt?: any;
  updatedAt?: any;
  items: TransferItemDetail[];
  itemsCount: number;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface GetStockTransfersParams {
  page?: number;
  limit?: number; // par défaut 10
  search?: string;
  pos?: string;
}

export interface GetStockTransfersResponse {
  success: boolean;
  data: StockTransferWithItems[];
  pagination: PaginationMeta;
  error?: string;
}

/**
 * Récupère la liste paginée des transferts (`stockTransfers`) avec leurs lignes (`transfersItem`)
 * depuis `GET /api/stockTransfers/list` (10 éléments par page par défaut).
 */
export async function getStockTransfersService(
  params: GetStockTransfersParams = {},
): Promise<GetStockTransfersResponse> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Utilisateur non authentifié.");
  }

  const idToken = await currentUser.getIdToken();

  const page = params.page ?? 1;
  const limit = params.limit ?? 10;

  const queryParams = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });

  if (params.search?.trim()) {
    queryParams.set("search", params.search.trim());
  }

  if (params.pos?.trim()) {
    queryParams.set("pos", params.pos.trim());
  }

  const response = await fetch(
    `/api/stockTransfers/list?${queryParams.toString()}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      cache: "no-store",
    },
  );

  const data = await response.json();

  if (!response.ok || !data?.success) {
    throw new Error(
      data?.error || "Erreur lors de la récupération des transferts.",
    );
  }

  return data;
}
