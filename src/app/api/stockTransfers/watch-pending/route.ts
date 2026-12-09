import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import {
  StockTransfersData,
  StockTransferStatus,
} from "@/types/stockTransfers";
import { NextResponse } from "next/server";

// Durée maximale d'exécution autorisée pour la route (en secondes)
export const maxDuration = 60;

const VALID_STATUSES: StockTransferStatus[] = [
  "PENDING",
  "DELIVERED",
  "COMPLETED",
  "INCOMPLETED",
];

function normalizeStatus(
  rawStatus: unknown,
  fallback: string,
): StockTransferStatus {
  const candidate = String(rawStatus || fallback)
    .trim()
    .toUpperCase() as StockTransferStatus;
  return VALID_STATUSES.includes(candidate) ? candidate : "PENDING";
}

/**
 * GET /api/stockTransfers/watch-pending?status=PENDING
 * Retourne la liste des transferts de stock correspondant au statut demandé.
 */
export async function GET(request: Request) {
  try {
    // 1. Vérification des droits administrateur via le token Bearer
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Lecture et validation du paramètre `status` (défaut : "PENDING")
    const { searchParams } = new URL(request.url);
    const rawParam = (searchParams.get("status") || "PENDING")
      .trim()
      .toUpperCase();

    if (
      !rawParam ||
      !VALID_STATUSES.includes(rawParam as StockTransferStatus)
    ) {
      return NextResponse.json(
        { error: "Le statut est obligatoire ou invalide." },
        { status: 400 },
      );
    }

    const targetStatus = rawParam as StockTransferStatus;

    // 3. Requête Firestore côté serveur sur la collection `stockTransfers`
    const snapshot = await adminDb
      .collection("stockTransfers")
      .where("status", "==", targetStatus)
      .get();

    // 4. Formatage des documents vers le type `StockTransfersData`
    const transfers: StockTransfersData[] = snapshot.docs.map((doc) => {
      const d = doc.data();
      return {
        idTransfers: String(d.idTransfers || doc.id),
        status: normalizeStatus(d.status, targetStatus),
        createdAt: d.createdAt ?? null,
        pointsOfSale: String(d.pointsOfSale || ""),
      };
    });

    // 5. Réponse JSON normalisée
    return NextResponse.json({
      success: true,
      hasPending: transfers.length > 0,
      count: transfers.length,
      data: transfers,
    });
  } catch (error: any) {
    console.error("Erreur API watch-pending stockTransfers:", error);

    return NextResponse.json(
      {
        error:
          error.message ||
          "Erreur interne lors de la récupération des transferts en attente.",
      },
      { status: 500 },
    );
  }
}
