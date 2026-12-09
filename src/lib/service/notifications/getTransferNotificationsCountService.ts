import { auth } from "@/lib/firebase/firebase";

// Paramètres optionnels pour filtrer le comptage
export interface GetTransferNotificationsCountInput {
  pos?: string;
}

// Réponse retournée par la route `/api/notifications/transfer-count`
export interface GetTransferNotificationsCountResponse {
  success: boolean;
  count: number;
  byType?: {
    TRANSFER: number;
    TRANSFER_COMPLETE: number;
    TRANSFER_INCOMPLETE: number;
  };
  error?: string;
}

/**
 * Récupère le nombre de notifications de transfert (`TRANSFER`,
 * `TRANSFER_COMPLETE`, `TRANSFER_INCOMPLETE`) non lues côté Web (`isReadWeb: false`).
 */
export async function getTransferNotificationsCountService(
  options: GetTransferNotificationsCountInput = {},
): Promise<GetTransferNotificationsCountResponse> {
  // 1. Vérifie qu'un utilisateur est connecté côté client
  const currentUser = auth.currentUser;
  if (!currentUser) {
    return {
      success: false,
      count: 0,
      error: "Utilisateur non authentifié.",
    };
  }

  // 2. Récupère le token ID Firebase pour l'en-tête Authorization
  const token = await currentUser.getIdToken();

  // 3. Ajoute le paramètre `pos` à l'URL si fourni
  const params = new URLSearchParams();
  if (options.pos && options.pos.trim()) {
    params.set("pos", options.pos.trim());
  }

  const endpoint = params.toString()
    ? `/api/notifications/transfer-count?${params.toString()}`
    : "/api/notifications/transfer-count";

  // 4. Configure un délai d'expiration de 15 secondes
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    // 5. Exécute la requête GET vers la route API
    const response = await fetch(endpoint, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    // 6. Parse la réponse JSON en toute sécurité
    const text = await response.text();
    let data: any = {};

    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(
        `Erreur serveur (${response.status}): Réponse non valide.`,
      );
    }

    if (!response.ok) {
      throw new Error(
        data?.error ||
          "Échec de la récupération du compteur de notifications de transfert.",
      );
    }

    // 7. Normalise et retourne le compteur
    const numericCount = Number(data?.count ?? 0);

    return {
      success: true,
      count: Number.isNaN(numericCount) ? 0 : Math.max(0, numericCount),
      byType: data?.byType,
    };
  } catch (error: any) {
    clearTimeout(timeoutId);

    // Gère proprement le dépassement de délai réseau
    if (error?.name === "AbortError") {
      throw new Error(
        "Le serveur met trop de temps à répondre lors du comptage des notifications.",
      );
    }

    throw error;
  }
}
