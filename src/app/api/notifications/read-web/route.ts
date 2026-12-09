import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { NextResponse } from "next/server";

// Durée maximale d'exécution autorisée pour la route (en secondes)
export const maxDuration = 60;

interface UpdateReadWebBody {
  idNotification: string;
  isReadWeb?: boolean; // par défaut `true`
}

/**
 * PATCH /api/notifications/read-web
 * Met à jour le champ `isReadWeb` d'une notification dans `notifications/{idNotification}`
 * sans modifier `isRead` utilisé côté mobile.
 */
export async function PATCH(request: Request) {
  try {
    // 1. Vérifie que la requête provient d'un administrateur authentifié
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Extrait et valide les paramètres du corps de la requête
    const body: UpdateReadWebBody = await request.json();
    const idNotification = String(body?.idNotification || "").trim();
    const nextIsReadWeb =
      typeof body?.isReadWeb === "boolean" ? body.isReadWeb : true;

    if (!idNotification) {
      return NextResponse.json(
        {
          error:
            "L'identifiant de la notification (`idNotification`) est obligatoire.",
        },
        { status: 400 },
      );
    }

    // 3. Vérifie l'existence du document dans Firestore
    const notifRef = adminDb.collection("notifications").doc(idNotification);
    const notifSnap = await notifRef.get();

    if (!notifSnap.exists) {
      return NextResponse.json(
        { error: "Notification introuvable." },
        { status: 404 },
      );
    }

    // 4. Met à jour uniquement `isReadWeb`
    await notifRef.update({
      isReadWeb: nextIsReadWeb,
    });

    // 5. Retourne la réponse normalisée
    return NextResponse.json({
      success: true,
      idNotification,
      isReadWeb: nextIsReadWeb,
    });
  } catch (error: any) {
    console.error("Erreur API PATCH /api/notifications/read-web:", error);
    return NextResponse.json(
      {
        error:
          error?.message ||
          "Erreur interne lors de la mise à jour de `isReadWeb`.",
      },
      { status: 500 },
    );
  }
}
