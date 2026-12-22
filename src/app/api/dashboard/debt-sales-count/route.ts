import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { NextResponse } from "next/server";

// Empêche le cache statique pour toujours lire l'état réel des ventes
export const dynamic = "force-dynamic";

/**
 * GET /api/dashboard/debt-sales-count
 * Compte les ventes dans `Sales` dont `remainingAmount` est différent de 0.
 * Fonctionne pour les ventes POS et entrepôt (pas de filtre `idPOS`).
 */
export async function GET(request: Request) {
  try {
    // 1. Vérification des droits administrateur côté serveur
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Lecture de la collection Sales (adapte "Sales" si besoin)
    const snapshot = await adminDb.collection("Sales").get();

    let total = 0;

    for (const doc of snapshot.docs) {
      const data = doc.data() as Record<string, unknown>;
      const rawRemaining = data.remainingAmount;

      // On ignore les documents sans `remainingAmount` ou non numériques
      if (rawRemaining === undefined || rawRemaining === null) continue;

      const remainingAmount = Number(rawRemaining);
      if (Number.isFinite(remainingAmount) && remainingAmount !== 0) {
        total += 1;
      }
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          total,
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
    console.error("Erreur API debt-sales-count :", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error?.message ||
          "Erreur serveur lors du comptage des ventes avec reste à payer.",
      },
      { status: 500 },
    );
  }
}
