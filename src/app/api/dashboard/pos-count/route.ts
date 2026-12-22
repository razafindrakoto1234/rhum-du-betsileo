import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { NextResponse } from "next/server";

// Empêche la mise en cache statique pour toujours refléter l'état réel de la BDD
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    // 1. Vérification des droits administrateur
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Lecture des filtres optionnels depuis l'URL (ex: ?status=ACTIVE)
    const { searchParams } = new URL(request.url);
    const statusParams = searchParams.get("status")?.trim();

    // 3. Construction de la requête Firestore Admin
    let posQuery: FirebaseFirestore.Query = adminDb.collection("pointsOfSale");

    if (statusParams) {
      posQuery = posQuery.where("status", "==", statusParams);
    }

    // 4. Comptage côté serveur (évite de télécharger tous les documents)
    const countSnapshot = await posQuery.count().get();
    const total = countSnapshot.data().count;

    return NextResponse.json(
      {
        success: true,
        data: {
          total,
          status: statusParams || "ALL",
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
    console.error("Erreur API pos-count :", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error.message ||
          "Erreur serveur lors du comptage des points de vente.",
      },
      { status: 500 },
    );
  }
}
