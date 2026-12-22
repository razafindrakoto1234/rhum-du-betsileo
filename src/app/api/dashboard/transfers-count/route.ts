import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { NextResponse } from "next/server";

// Empêche la mise en cache statique afin de refléter l'état réel des transferts
export const dynamic = "force-dynamic";

// Liste blanche des statuts autorisés pour éviter les requêtes arbitraires
const ALLOWED_STATUSES = new Set([
  "PENDING",
  "IN_TRANSIT",
  "COMPLETED",
  "CANCELLED",
  "ALL",
]);

export async function GET(request: Request) {
  try {
    // 1. Vérification des droits administrateur côté serveur
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Lecture et validation du paramètre de statut (PENDING par défaut)
    const { searchParams } = new URL(request.url);
    const rawStatus =
      searchParams.get("status")?.trim().toUpperCase() || "PENDING";

    if (!ALLOWED_STATUSES.has(rawStatus)) {
      return NextResponse.json(
        {
          success: false,
          error: "Statut de transfert invalide.",
        },
        { status: 400 },
      );
    }

    // 3. Construction de la requête Firestore Admin sur la collection de transferts
    // Note : adapte "stockTransfers" si ta collection s'appelle autrement (ex: "transfers")
    let transfersQuery: FirebaseFirestore.Query =
      adminDb.collection("stockTransfers");

    if (rawStatus !== "ALL") {
      transfersQuery = transfersQuery.where("status", "==", rawStatus);
    }

    // 4. Comptage côté serveur (évite de télécharger tous les documents)
    const countSnapshot = await transfersQuery.count().get();
    const total = countSnapshot.data().count;

    return NextResponse.json(
      {
        success: true,
        data: {
          total,
          status: rawStatus,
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
    console.error("Erreur API transfers-count :", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error?.message || "Erreur serveur lors du comptage des transferts.",
      },
      { status: 500 },
    );
  }
}
