import { auth } from "@/lib/firebase/firebase";
import { NotificationData, NotificationType } from "@/types/notifications";

// Types de notifications chargés par défaut pour le réapprovisionnement
export const RESTOCK_NOTIFICATION_TYPES: NotificationType[] = ["RESTOCK"];

// Notification enrichie avec les infos d'affichage côté web (utilisateur + nom du POS)
export interface EnrichedNotification extends NotificationData {
  userName?: string;
  userPhoto?: string;
  posName?: string;
}

export interface GetRequestProductNotificationsResponse {
  success: boolean;
  count: number;
  unreadCount: number;
  data: EnrichedNotification[];
}

/**
 * Appelle la route API Next.js avec le token Firebase de l'utilisateur connecté
 * pour récupérer les notifications filtrées par type (ex. RESTOCK).
 */
export async function getRequestProductNotificationsService(
  types: NotificationType[] = RESTOCK_NOTIFICATION_TYPES,
): Promise<GetRequestProductNotificationsResponse> {
  const user = auth.currentUser;
  if (!user) {
    return {
      success: false,
      count: 0,
      unreadCount: 0,
      data: [],
    };
  }

  // Récupère le jeton d'authentification pour l'en-tête Authorization
  const token = await user.getIdToken();
  const effectiveTypes = types.length > 0 ? types : RESTOCK_NOTIFICATION_TYPES;
  const queryParam = encodeURIComponent(effectiveTypes.join(","));

  const response = await fetch(
    `/api/notifications/get-request-product-notifications?types=${queryParam}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    },
  );

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(
      payload?.error || "Erreur lors de la récupération des notifications.",
    );
  }

  return payload;
}
