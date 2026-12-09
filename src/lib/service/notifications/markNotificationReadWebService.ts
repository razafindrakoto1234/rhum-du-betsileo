import { auth } from "@/lib/firebase/firebase";

// Paramètres d'entrée du service de mise à jour de `isReadWeb`
export interface MarkNotificationReadWebInput {
  idNotification: string;
  isReadWeb?: boolean; // par défaut `true`
}

// Réponse retournée par la route `/api/notifications/read-web`
export interface MarkNotificationReadWebResponse {
  success: boolean;
  idNotification: string;
  isReadWeb: boolean;
  error?: string;
}

/**
 * Appelle `PATCH /api/notifications/read-web` pour mettre à jour `isReadWeb`
 * sur une notification côté Web (par défaut `isReadWeb: true`).
 */
export async function markNotificationReadWebService(
  input: MarkNotificationReadWebInput,
): Promise<MarkNotificationReadWebResponse> {
  // 1. Valide l'identifiant de notification
  const idNotification = String(input?.idNotification || "").trim();
  if (!idNotification) {
    throw new Error(
      "L'identifiant de la notification (`idNotification`) est obligatoire.",
    );
  }

  // 2. Vérifie l'authentification Firebase côté client
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Utilisateur non authentifié.");
  }

  // 3. Récupère le token ID Firebase pour l'authentification Bearer
  const token = await currentUser.getIdToken();
  const targetIsReadWeb =
    typeof input?.isReadWeb === "boolean" ? input.isReadWeb : true;

  // 4. Configure un timeout de 15 secondes via AbortController
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    // 5. Envoie la requête PATCH vers la route API
    const response = await fetch("/api/notifications/read-web", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        idNotification,
        isReadWeb: targetIsReadWeb,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    // 6. Parse la réponse JSON de manière sécurisée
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
          "Échec de la mise à jour du statut de lecture Web (`isReadWeb`).",
      );
    }

    // 7. Retourne le résultat normalisé
    return {
      success: true,
      idNotification,
      isReadWeb: Boolean(data?.isReadWeb ?? targetIsReadWeb),
    };
  } catch (error: any) {
    clearTimeout(timeoutId);

    // Gère proprement le dépassement de délai réseau
    if (error?.name === "AbortError") {
      throw new Error(
        "Le serveur met trop de temps à répondre lors de la mise à jour de `isReadWeb`.",
      );
    }

    throw error;
  }
}
