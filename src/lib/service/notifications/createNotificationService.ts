import { auth } from "@/lib/firebase/firebase";
import { NotificationData } from "@/types/notifications";

// Données attendues pour créer une notification dans la collection `notifications`
export interface CreateNotificationInput {
  user: string;
  title: string;
  message: string;
  type: string;
  isRead?: boolean;
  isReadWeb?: boolean;
  skipDuplicateUnread?: boolean;
}

// Réponse retournée par la route `/api/notifications/create`
export interface CreateNotificationResponse {
  success: boolean;
  skipped?: boolean;
  message: string;
  data?: NotificationData;
}

/**
 * Appelle la route API Next.js pour créer un document dans `notifications` avec `isReadWeb: false`.
 */
export async function createNotificationService(
  input: CreateNotificationInput,
): Promise<CreateNotificationResponse> {
  // 1. Vérifie que l'utilisateur est connecté côté client
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Vous n'êtes pas connecté. Veuillez vous reconnecter.");
  }

  // 2. Récupère le token ID Firebase à jour pour l'authentification Bearer
  const token = await currentUser.getIdToken(true);

  // 3. Configure un timeout de 15s via AbortController
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    // 4. Requête POST vers la route dédiée à la création de notification
    const response = await fetch("/api/notifications/create", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        user: input.user,
        title: input.title,
        message: input.message,
        type: input.type,
        isRead: input.isRead ?? false,
        isReadWeb: input.isReadWeb ?? false,
        skipDuplicateUnread: input.skipDuplicateUnread ?? true,
      }),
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

    // 6. Vérification du statut HTTP
    if (!response.ok) {
      throw new Error(data.error || "Échec de la création de la notification.");
    }

    return data;
  } catch (error: any) {
    clearTimeout(timeoutId);

    // Gestion explicite du dépassement de délai
    if (error.name === "AbortError") {
      throw new Error(
        "Le serveur met trop de temps à répondre. Vérifiez votre connexion.",
      );
    }
    throw error;
  }
}
