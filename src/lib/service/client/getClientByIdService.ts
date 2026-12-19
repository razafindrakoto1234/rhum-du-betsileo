import { auth } from "@/lib/firebase/firebase";
import type { ClientData } from "@/types/client";

export interface GetClientByIdResponse {
  success: boolean;
  data?: ClientData;
  error?: string;
}

export async function getClientById(
  idClient: string,
): Promise<GetClientByIdResponse> {
  const cleanId = String(idClient ?? "").trim();
  if (!cleanId) {
    throw new Error("L'identifiant du client est obligatoire.");
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Vous n'êtes pas connecté. Veuillez vous reconnecter.");
  }

  const token = await currentUser.getIdToken(true);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(
      `/api/client/get-client-by-id?idClient=${encodeURIComponent(cleanId)}`,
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
    let data: GetClientByIdResponse = { success: false };

    try {
      data = text ? JSON.parse(text) : { success: false };
    } catch {
      throw new Error(
        `Erreur serveur (${response.status}): Réponse non valide du serveur.`,
      );
    }

    if (!response.ok || !data.success) {
      throw new Error(data.error || "Impossible de récupérer le client.");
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
