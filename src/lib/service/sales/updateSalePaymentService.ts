import { auth } from "@/lib/firebase/firebase";

export interface UpdateSalePaymentPayload {
  idSale: string;
  amount: number;
}

export interface UpdatedSalePaymentData {
  idSale: string;
  totalAmount: number;
  previousPaid: number;
  addedAmount: number;
  paidAmount: number;
  remainingAmount: number;
  paymentStatus: "PAID" | "PARTIAL";
}

export interface UpdateSalePaymentResponse {
  success: boolean;
  message?: string;
  data?: UpdatedSalePaymentData;
  error?: string;
}

/**
 * Ajoute un paiement complémentaire à une vente existante (cumul sur paidAmount,
 * réduction de remainingAmount) via la route protégée POST /api/sales/pay.
 */
export async function updateSalePayment(
  payload: UpdateSalePaymentPayload,
): Promise<UpdateSalePaymentResponse> {
  const idSale = String(payload?.idSale ?? "").trim();
  const amount = Number(payload?.amount);

  if (!idSale) {
    throw new Error("Identifiant de vente manquant.");
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Le montant du paiement doit être supérieur à 0.");
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Vous n'êtes pas connecté. Veuillez vous reconnecter.");
  }

  const token = await currentUser.getIdToken(true);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch("/api/sales/pay", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ idSale, amount }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const text = await response.text();
    let data: UpdateSalePaymentResponse = { success: false };

    try {
      data = text
        ? (JSON.parse(text) as UpdateSalePaymentResponse)
        : { success: false };
    } catch {
      throw new Error(
        `Erreur serveur (${response.status}): Réponse non valide du serveur.`,
      );
    }

    if (!response.ok || !data.success) {
      throw new Error(data.error || "Échec de la mise à jour du paiement.");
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
