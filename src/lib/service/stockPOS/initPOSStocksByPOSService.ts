import { PointOfSaleStockData } from "@/types/pointOfSale"; // adapte selon ton chemin

/**
 * Paramètres d'entrée pour initialiser les stocks d'un point de vente à 0.
 */
export interface InitPOSStocksByPOSPayload {
  idPOS: string;
}

/**
 * Réponse typée retournée par la route d'initialisation des stocks POS.
 */
export interface InitPOSStocksByPOSResponse {
  success: boolean;
  message: string;
  data: {
    idPOS: string;
    productsCount: number;
    initializedCount: number;
    items: PointOfSaleStockData[];
  };
}

/**
 * Initialise à 0 (`cartonQuantity: 0`, `bottleQuantity: 0`, `totalBottles: 0`)
 * tous les `POSStocks` de tous les produits pour un point de vente (`idPOS`).
 */
export async function initPOSStocksByPOS(
  payload: InitPOSStocksByPOSPayload,
): Promise<InitPOSStocksByPOSResponse> {
  try {
    // 1. Validation de l'identifiant du point de vente
    const idPOS = String(payload?.idPOS || "").trim();
    if (!idPOS) {
      throw new Error(
        "L'identifiant du point de vente (idPOS) est obligatoire.",
      );
    }

    // 2. Appel de la route API Next.js
    const response = await fetch("/api/stockPOS/init-pos-stocks", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ idPOS }),
    });

    const data = await response.json();

    // 3. Vérification du statut HTTP
    if (!response.ok) {
      throw new Error(
        data.message ||
          data.error ||
          "Erreur lors de l'initialisation des stocks du POS.",
      );
    }

    return data;
  } catch (error: any) {
    // Journalisation pour le suivi puis propagation de l'erreur
    console.error("Erreur dans initPOSStocksByPOS service :", error);
    throw error;
  }
}
