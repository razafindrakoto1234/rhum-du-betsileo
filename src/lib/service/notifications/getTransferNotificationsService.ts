import { auth } from "@/lib/firebase/firebase";
import { NotificationType } from "@/types/notifications";
import { EnrichedNotification } from "./getRequestProductNotificationsService";

// Par défaut, récupère les transferts complets et incomplets (ainsi que les transferts en cours)
export const DEFAULT_TRANSFER_STATUS_TYPES: NotificationType[] = [
  "TRANSFER_COMPLETE",
  "TRANSFER_INCOMPLETE",
  "TRANSFER",
];

export type WebTransferNotification = EnrichedNotification & {
  isReadWeb?: boolean;
};

export interface GetTransferNotificationsResponse {
  success: boolean;
  count: number;
  unreadCount: number;
  data: WebTransferNotification[];
}

/**
 * Vérifie qu'une notification n'est pas marquée comme lue côté Web (`isReadWeb !== true`).
 */
function hasUnreadWebFlag(item: WebTransferNotification): boolean {
  return item?.isReadWeb !== true;
}

/**
 * Appelle la route API Next.js avec le token Firebase de l'utilisateur connecté
 * pour récupérer les notifications de transfert non lues côté Web (`isReadWeb: false`).
 */
export async function getTransferNotificationsService(
  types: NotificationType[] = DEFAULT_TRANSFER_STATUS_TYPES,
): Promise<GetTransferNotificationsResponse> {
  // 1. Vérifie qu'un administrateur est connecté côté client
  const user = auth.currentUser;
  if (!user) {
    return {
      success: false,
      count: 0,
      unreadCount: 0,
      data: [],
    };
  }

  // 2. Récupère le token ID Firebase et construit les paramètres de requête
  const token = await user.getIdToken();
  const effectiveTypes =
    types.length > 0 ? types : DEFAULT_TRANSFER_STATUS_TYPES;
  const queryParam = encodeURIComponent(effectiveTypes.join(","));

  // 3. Interroge la route API sans cache pour obtenir l'état à jour
  const response = await fetch(
    `/api/notifications/get-transfer-notifications?types=${queryParam}`,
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
      payload?.error ||
        "Erreur lors de la récupération des notifications de transfert.",
    );
  }

  // 4. Garantit le filtrage sur les notifications non lues côté Web (`isReadWeb !== true`)
  const rawList: WebTransferNotification[] = Array.isArray(payload?.data)
    ? payload.data
    : [];
  const filteredData = rawList.filter(hasUnreadWebFlag);
  const unreadCount = filteredData.filter((n) => !n.isReadWeb).length;

  return {
    success: Boolean(payload?.success ?? true),
    count: filteredData.length,
    unreadCount,
    data: filteredData,
  };
}

/**
 * Raccourci pour récupérer uniquement les notifications `TRANSFER_COMPLETE`
 * et `TRANSFER_INCOMPLETE` non lues côté Web (`isReadWeb: false`).
 */
export async function getCompletedAndIncompleteTransferNotificationsService(): Promise<GetTransferNotificationsResponse> {
  return getTransferNotificationsService([
    "TRANSFER_COMPLETE",
    "TRANSFER_INCOMPLETE",
  ]);
}
