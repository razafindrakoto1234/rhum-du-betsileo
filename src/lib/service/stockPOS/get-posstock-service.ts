import { PointOfSaleStockData } from "@/types/pointOfSale";

/**
 * Réponse typée retournée par la route `/api/stockPOS/get-stockPOS`.
 */
export interface GetPOSStockResponse {
  success: boolean;
  POSStocks: PointOfSaleStockData[];
  message?: string;
  error?: string;
}

/**
 * Récupère tous les stocks d'un point de vente (`idPOS`) depuis l'API Next.js
 * en désactivant le cache navigateur et serveur.
 */
export async function getPosStocks(
  idPOS: string,
): Promise<GetPOSStockResponse> {
  // 1. Nettoyage et validation obligatoire de `idPOS`
  const cleanIdPOS = String(idPOS || "").trim();
  if (!cleanIdPOS) {
    throw new Error("Le paramètre idPOS est obligatoire.");
  }

  try {
    // 2. Appel GET avec anti-cache (`cache: "no-store"` + timestamp `t`)
    const response = await fetch(
      `/api/stockPOS/get-stockPOS?idPOS=${encodeURIComponent(cleanIdPOS)}&t=${Date.now()}`,
      {
        method: "GET",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-cache",
        },
      },
    );

    const data = await response.json();

    // 3. Vérification de la réponse HTTP
    if (!response.ok) {
      throw new Error(
        data.message ||
          data.error ||
          "Erreur lors de la récupération du POS stock",
      );
    }

    return data;
  } catch (error: any) {
    // Journalisation pour le débogage puis remontée de l'erreur
    console.error("Erreur dans getPosStocks service :", error);
    throw error;
  }
}
