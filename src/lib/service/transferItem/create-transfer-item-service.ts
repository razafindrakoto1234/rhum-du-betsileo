import { auth } from "@/lib/firebase/firebase";
import { TransferItemData } from "@/types/transfersItem";

// Données envoyées au service pour créer la ligne de transfert et mettre à jour le stock entrepôt
export interface CreateTransferItemPayload {
  transfers: string;
  posStock: string;
  cartonQuantity: number;
  bottleQuantity: number;
  warehouse: string;
  idProduct: string;
  idCapacity: string;
}

// Structure de réponse retournée par l'API de création d'une ligne de transfert
export interface CreateTransferItemResponse {
  success: boolean;
  message?: string;
  data: TransferItemData;
}

/**
 * Appelle la route API pour créer une ligne de transfert (`transfersItem`)
 * avec `idProduct` et `idCapacity`.
 */
export async function createTransferItemService(
  payload: CreateTransferItemPayload,
): Promise<CreateTransferItemResponse> {
  // 1. Vérification de l'authentification utilisateur côté client
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Vous n'êtes pas connecté. Veuillez vous reconnecter.");
  }

  // 2. Récupère le token ID Firebase à jour pour l'authentification Bearer
  const token = await currentUser.getIdToken(true);

  // 3. Configure un timeout de 15s via AbortController pour éviter les requêtes bloquées
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  // Normalise le payload pour garantir la présence de `idProduct` et `idCapacity`
  const requestBody = {
    transfers: String(payload.transfers || "").trim(),
    posStock: String(payload.posStock || "").trim(),
    warehouse: String(payload.warehouse || "").trim(),
    idProduct: String(payload.idProduct || "").trim(),
    idCapacity: String(payload.idCapacity || "").trim(),
    cartonQuantity: Math.max(0, Number(payload.cartonQuantity ?? 0)),
    bottleQuantity: Math.max(0, Number(payload.bottleQuantity ?? 0)),
  };

  try {
    // 4. Appel vers la route App Router Next.js
    const response = await fetch("/api/transfersItem/create", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    // 5. Lecture et parsing sécurisé de la réponse JSON
    const text = await response.text();
    let data: any = {};

    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(
        `Erreur serveur (${response.status}): Réponse non valide du serveur.`,
      );
    }

    // 6. Gestion des erreurs HTTP renvoyées par l'API
    if (!response.ok) {
      throw new Error(
        data.error || "Échec de la création de la ligne de transfert.",
      );
    }

    return data;
  } catch (error: any) {
    clearTimeout(timeoutId);

    // Message explicite si la requête a dépassé le délai imparti
    if (error.name === "AbortError") {
      throw new Error(
        "Le serveur met trop de temps à répondre. Vérifiez votre connexion.",
      );
    }
    throw error;
  }
}
