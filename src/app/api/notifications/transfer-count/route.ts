import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";

export const maxDuration = 60;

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

    // 3. Sans filtre POS : 3 agrégations .count().get() en parallèle
    if (!posFilter) {
      const baseRef = adminDb.collection("notifications");

      const [transferSnap, completeSnap, incompleteSnap] = await Promise.all(
        TRANSFER_COUNT_TYPES.map((type) =>
          baseRef
            .where("isReadWeb", "==", false)
            .where("type", "==", type)
            .count()
            .get(),
        ),
      );

      const byType = {
        TRANSFER: transferSnap.data().count,
        TRANSFER_COMPLETE: completeSnap.data().count,
        TRANSFER_INCOMPLETE: incompleteSnap.data().count,
      };

      return NextResponse.json(
        {
          success: true,
          count:
            byType.TRANSFER +
            byType.TRANSFER_COMPLETE +
            byType.TRANSFER_INCOMPLETE,
          byType,
        },
        {
          headers: {
            "Cache-Control": "private, max-age=5",
          },
        },
      );
    }

    // 4. Avec filtre POS : projection légère via .select()
    const snap = await adminDb
      .collection("notifications")
      .where("isReadWeb", "==", false)
      .where("type", "in", [...TRANSFER_COUNT_TYPES])
      .select("type", "pos", "idPOS")
      .get();

    const byType: Record<string, number> = {
      TRANSFER: 0,
      TRANSFER_COMPLETE: 0,
      TRANSFER_INCOMPLETE: 0,
    };

    let count = 0;

    for (const docSnap of snap.docs) {
      const data = docSnap.data() || {};
      const docPos = String(data.pos || data.idPOS || "").trim();
      if (docPos !== posFilter) continue;

      const notifType = String(data.type || "").toUpperCase();
      if (notifType in byType) {
        byType[notifType] += 1;
      }
      count += 1;
    }

    return NextResponse.json(
      {
        success: true,
        count,
        byType,
      },
      {
        headers: {
          "Cache-Control": "private, max-age=5",
        },
      },
    );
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
