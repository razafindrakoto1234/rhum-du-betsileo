import { auth } from "@/lib/firebase/firebase";
import type { ClientData } from "@/types/client";

export interface FetchClientsResponse {
  success: boolean;
  data: ClientData[];
  pagination?: {
    limit: number;
    hasMore: boolean;
    lastId: string | null;
  };
  stats?: {
    total: number;
  };
  error?: string;
}

export async function fetchClients(
  limit: number = 10,
  cursor: string | null = null,
  q: string = "",
): Promise<FetchClientsResponse> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Vous n'êtes pas connecté. Veuillez vous reconnecter.");
  }

  const token = await currentUser.getIdToken(true);

  const params = new URLSearchParams();
  params.set("limit", String(limit));
  if (cursor) params.set("cursor", cursor);
  if (q.trim()) params.set("q", q.trim());

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(
      `/api/client/fetch-clients?${params.toString()}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
      },
    );

    clearTimeout(timeoutId);

    const text = await response.text();
    let data: FetchClientsResponse = { success: false, data: [] };

    try {
      data = text ? JSON.parse(text) : { success: false, data: [] };
    } catch {
      throw new Error(
        `Erreur serveur (${response.status}): Réponse non valide du serveur.`,
      );
    }

    if (!response.ok || !data.success) {
      throw new Error(data.error || "Échec de la récupération des clients.");
    }

    return data;
  } catch (error: any) {
    clearTimeout(timeoutId);
    if (error?.name === "AbortError") {
      throw new Error(
        "Le serveur met trop de temps à répondre. Vérifiez votre connexion.",
      );
    }
    throw error;
  }
}
