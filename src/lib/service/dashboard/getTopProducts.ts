import { auth } from "@/lib/firebase/firebase";

export interface TopProductItem {
  productId: string;
  capacityKey: string;
  capacities: string[];
  name: string;
  capacity: string;
  shortLabel: string;
  totalQuantity: number;
  sharePercent: number;
}

export interface ProductSalesStat {
  productId: string;
  totalQuantity: number;
  salesCount: number;
  sharePercent: number;
  byCapacityKey: Record<string, number>;
}

export interface TopProductsData {
  products: TopProductItem[];
  totalQuantityAllProducts: number;
  totalProducts: number;
}

export async function getTopProducts(forceRefresh = false): Promise<{
  success: boolean;
  data?: TopProductsData;
  error?: string;
}> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Vous n'êtes pas connecté. Veuillez vous reconnecter.");
  }

  const token = await currentUser.getIdToken();
  const query = forceRefresh ? "?refresh=1" : "";

  const response = await fetch(`/api/dashboard/top-products${query}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });

  const result = await response.json();
  if (!response.ok || !result.success) {
    throw new Error(
      result.message ||
        result.error ||
        "Erreur lors de la récupération des produits.",
    );
  }

  return result;
}

export async function getTopProductsSalesStats(productIds: string[]): Promise<{
  stats: Record<string, ProductSalesStat>;
  totalQuantityAllProducts: number;
}> {
  if (productIds.length === 0) {
    return { stats: {}, totalQuantityAllProducts: 0 };
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Vous n'êtes pas connecté. Veuillez vous reconnecter.");
  }

  const token = await currentUser.getIdToken();
  const response = await fetch("/api/dashboard/top-products", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ productIds }),
    cache: "no-store",
  });

  const result = await response.json();
  if (!response.ok || !result.success) {
    throw new Error(
      result.message ||
        result.error ||
        "Erreur lors du calcul des statistiques de vente.",
    );
  }

  return result.data;
}
