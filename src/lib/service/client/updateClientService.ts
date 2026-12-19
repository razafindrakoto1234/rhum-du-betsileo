import { auth } from "@/lib/firebase/firebase";
import type { ClientData } from "@/types/client";

export interface UpdateClientInput {
  idClient: string;
  name: string;
  phone?: string | null;
  address?: string | null;
  email?: string | null;
}

export interface UpdateClientResponse {
  success: boolean;
  message?: string;
  data?: ClientData;
  error?: string;
}

export async function updateClient(
  clientData: UpdateClientInput,
): Promise<UpdateClientResponse> {
  const cleanId = String(clientData.idClient ?? "").trim();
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
    const response = await fetch("/api/client/update-client", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        idClient: cleanId,
        name: clientData.name.trim(),
        phone: clientData.phone ?? null,
        address: clientData.address ?? null,
        email: clientData.email ?? null,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const text = await response.text();
    let data: UpdateClientResponse = { success: false };

    try {
      data = text ? JSON.parse(text) : { success: false };
    } catch {
      throw new Error(
        `Erreur serveur (${response.status}): Réponse non valide du serveur.`,
      );
    }

    if (!response.ok || !data.success) {
      throw new Error(data.error || "Échec de la mise à jour du client.");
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
