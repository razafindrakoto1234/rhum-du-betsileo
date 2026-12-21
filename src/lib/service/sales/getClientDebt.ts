import { auth } from "@/lib/firebase/firebase";

export interface ClientDebtSummary {
  idClient: string;
  previousRemaining: number;
  unpaidSalesCount: number;
}

export interface GetClientDebtResponse {
  success: boolean;
  data?: ClientDebtSummary;
  error?: string;
}

/**
 * Récupère le cumul des restes à payer d'un client (toutes ventes confondues).
 */
export async function getClientDebt(
  clientId: string,
): Promise<GetClientDebtResponse> {
  const trimmedId = String(clientId ?? "").trim();
  if (!trimmedId) {
    throw new Error("Identifiant client manquant.");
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
      `/api/sales/client-debt?clientId=${encodeURIComponent(trimmedId)}`,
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
    let data: GetClientDebtResponse = { success: false };

    try {
      data = text
        ? (JSON.parse(text) as GetClientDebtResponse)
        : { success: false };
    } catch {
      throw new Error(
        `Erreur serveur (${response.status}): Réponse non valide du serveur.`,
      );
    }

    if (!response.ok || !data.success) {
      throw new Error(data.error || "Échec du chargement de la dette client.");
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
