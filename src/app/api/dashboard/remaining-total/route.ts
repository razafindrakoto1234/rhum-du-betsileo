import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { NextResponse } from "next/server";

// Empêche le cache statique pour toujours refléter le total réel des restes à payer
export const dynamic = "force-dynamic";

const SALES_COLLECTION = "Sales";

/**
 * GET /api/dashboard/remaining-total
 * Calcule la somme globale des `remainingAmount` (> 0) sur toutes les ventes
 * (POS et entrepôt confondus, `idPOS` peut être null).
 */
export async function GET(request: Request) {
  try {
    // 1. Vérification des droits administrateur côté serveur
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Lecture des ventes côté Admin SDK (évite d'exposer la collection au client)
    const snapshot = await adminDb.collection(SALES_COLLECTION).get();

    let totalRemaining = 0;
    let salesWithDebtCount = 0;

    for (const doc of snapshot.docs) {
      const data = doc.data() as Record<string, unknown>;
      const rawRemaining = data.remainingAmount;

      // Validation stricte du type numérique pour éviter NaN / chaînes / null
      if (typeof rawRemaining === "number" && Number.isFinite(rawRemaining)) {
        if (rawRemaining > 0) {
          totalRemaining += rawRemaining;
          salesWithDebtCount += 1;
        }
      } else if (rawRemaining !== undefined && rawRemaining !== null) {
        const parsed = Number(rawRemaining);
        if (Number.isFinite(parsed) && parsed > 0) {
          totalRemaining += parsed;
          salesWithDebtCount += 1;
        }
      }
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          totalRemaining,
          salesWithDebtCount,
          currency: "Ar",
        },
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      },
    );
  } catch (error: any) {
    console.error("Erreur API remaining-total :", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error?.message ||
          "Erreur serveur lors du calcul du total des restes.",
      },
      { status: 500 },
    );
  }
}
