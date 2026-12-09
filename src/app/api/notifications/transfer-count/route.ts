import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";

// Durée maximale d'exécution autorisée pour la route (en secondes)
export const maxDuration = 60;

// Types de notifications de transfert à comptabiliser côté Web
const TRANSFER_COUNT_TYPES = [
  "TRANSFER",
  "TRANSFER_COMPLETE",
  "TRANSFER_INCOMPLETE",
] as const;

/**
 * GET /api/notifications/transfer-count
 * Compte les notifications de transfert (`TRANSFER`, `TRANSFER_COMPLETE`, `TRANSFER_INCOMPLETE`)
 * non lues côté Web (`isReadWeb == false`).
 */
export async function GET(request: Request) {
  try {
    // 1. Vérifie que la requête provient d'un administrateur authentifié
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Récupère le filtre optionnel par point de vente (?pos=...)
    const { searchParams } = new URL(request.url);
    const posFilter = String(searchParams.get("pos") || "").trim();

    // 3. Interroge Firestore sur `isReadWeb == false` et les types de transfert ciblés
    // Firestore accepte jusqu'à 10 valeurs dans l'opérateur `in` (3 valeurs ici).
    const snap = await adminDb
      .collection("notifications")
      .where("isReadWeb", "==", false)
      .where("type", "in", [...TRANSFER_COUNT_TYPES])
      .get();

    // 4. Applique le filtre optionnel sur `pos` si renseigné
    const matchingDocs = snap.docs.filter((docSnap) => {
      if (!posFilter) return true;
      const data = docSnap.data() || {};
      const docPos = String(data.pos || data.idPOS || "").trim();
      return docPos === posFilter;
    });

    // 5. Calcule le détail par type de notification de transfert
    const byType: Record<string, number> = {
      TRANSFER: 0,
      TRANSFER_COMPLETE: 0,
      TRANSFER_INCOMPLETE: 0,
    };

    for (const docSnap of matchingDocs) {
      const notifType = String(docSnap.data()?.type || "").toUpperCase();
      if (notifType in byType) {
        byType[notifType] += 1;
      }
    }

    // 6. Retourne le total et le détail par type
    return NextResponse.json({
      success: true,
      count: matchingDocs.length,
      byType,
    });
  } catch (error: any) {
    console.error("Erreur API GET /api/notifications/transfer-count:", error);
    return NextResponse.json(
      {
        error:
          error?.message ||
          "Erreur interne lors du comptage des notifications de transfert.",
      },
      { status: 500 },
    );
  }
}
