import { auth } from "@/lib/firebase/firebase";

export interface GetTransferNotificationsCountInput {
  pos?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface GetTransferNotificationsCountResponse {
  success: boolean;
  count: number;
  timedOut?: boolean;
  aborted?: boolean;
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
  const currentUser = auth.currentUser;
  if (!currentUser) {
    return {
      success: false,
      count: 0,
      error: "Utilisateur non authentifié.",
    };
  }

  const token = await currentUser.getIdToken();

  const params = new URLSearchParams();
  if (options.pos && options.pos.trim()) {
    params.set("pos", options.pos.trim());
  }

  const endpoint = params.toString()
    ? `/api/notifications/transfer-count?${params.toString()}`
    : "/api/notifications/transfer-count";

  const timeoutMs = options.timeoutMs ?? 15000;
  const controller = new AbortController();
  let timedOut = false;

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort();
  };

  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort();
    } else {
      options.signal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  try {
    const response = await fetch(endpoint, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });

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

    const numericCount = Number(data?.count ?? 0);

    return {
      success: true,
      count: Number.isNaN(numericCount) ? 0 : Math.max(0, numericCount),
      byType: data?.byType,
    };
  } catch (error: any) {
    if (error?.name === "AbortError") {
      if (timedOut) {
        return {
          success: false,
          count: 0,
          timedOut: true,
          error:
            "Le serveur met trop de temps à répondre lors du comptage des notifications.",
        };
      }
      return {
        success: false,
        count: 0,
        aborted: true,
        error: "Requête annulée.",
      };
    }

    throw error;
  } finally {
    clearTimeout(timeoutId);
    options.signal?.removeEventListener("abort", onExternalAbort);
  }
}
