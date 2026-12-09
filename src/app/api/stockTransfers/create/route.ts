import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { StockTransfersData } from "@/types/stockTransfers";
import { NextResponse } from "next/server";

// Durée maximale d'exécution autorisée pour la route (en secondes)
export const maxDuration = 60;

/**
 * POST /api/stockTransfers/create
 * Crée un transfert dans `stockTransfers` avec le statut initial `"PENDING"`.
 */
export async function POST(request: Request) {
  try {
    // 1. Vérification des droits administrateur via le token Bearer
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Lecture et validation des paramètres du corps de requête
    const body = await request.json();
    const pointsOfSale = String(body.pointsOfSale || "").trim();

    if (!pointsOfSale) {
      return NextResponse.json(
        {
          error: "Paramètre manquant (pointsOfSale).",
        },
        { status: 400 },
      );
    }

    // 3. Création du document dans `stockTransfers` avec status = "PENDING"
    const transferRef = adminDb.collection("stockTransfers").doc();
    const nowIso = new Date().toISOString();

    const transferData: StockTransfersData = {
      idTransfers: transferRef.id,
      status: "PENDING",
      createdAt: nowIso,
      pointsOfSale,
    };

    await transferRef.set(transferData);

    // 4. Réponse JSON normalisée
    return NextResponse.json(
      {
        success: true,
        message: "Transfert créé avec succès (statut PENDING).",
        data: transferData,
      },
      { status: 201 },
    );
  } catch (error: any) {
    console.error("Erreur API create stockTransfers:", error);

    return NextResponse.json(
      {
        error:
          error.message || "Erreur interne lors de la création du transfert.",
      },
      { status: 500 },
    );
  }
}
