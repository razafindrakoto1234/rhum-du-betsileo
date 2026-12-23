import { auth } from "@/lib/firebase/firebase";
import { ProductData } from "@/types/product";

export interface PaginatedProductsResponse {
  success: boolean;
  data: ProductData[];
  pagination: {
    hasMore: boolean;
    lastId: string | null;
  };
  stats?: {
    total: number;
    available: number;
    outOfStock: number;
    discontinued: number;
  };
  error?: string;
}

export async function getProducts(
  limit?: number,
  lastId?: string | null,
): Promise<PaginatedProductsResponse> {
  const currentUser = auth.currentUser;

  if (!currentUser) {
    throw new Error("Vous devez être connecté pour effectuer cette action.");
  }

  const token = await currentUser.getIdToken();

  const params = new URLSearchParams();
  if (limit) params.append("limit", limit.toString());
  if (lastId) params.append("lastId", lastId);

  const queryString = params.toString();
  const url = `/api/product/get-products${queryString ? `?${queryString}` : ""}`;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
  });

  const result = (await response.json()) as PaginatedProductsResponse;

  if (!response.ok || !result.success) {
    throw new Error(
      result.error || "Impossible de récupérer la liste des produits.",
    );
  }

  // Normalise côté client pour garantir que `wholesalePrice` et `retailPrice` sont toujours présents
  const normalizedData: ProductData[] = (result.data || []).map((product) => ({
    ...product,
    capacities: (product.capacities || []).map((cap) => {
      const warehousePrice = Number(cap.price) || 0;
      return {
        ...cap,
        price: warehousePrice,
        wholesalePrice:
          typeof cap.wholesalePrice === "number" &&
          Number.isFinite(cap.wholesalePrice)
            ? cap.wholesalePrice
            : warehousePrice,
        retailPrice:
          typeof cap.retailPrice === "number" &&
          Number.isFinite(cap.retailPrice)
            ? cap.retailPrice
            : warehousePrice,
      };
    }),
  }));

  return {
    ...result,
    data: normalizedData,
  };
}
