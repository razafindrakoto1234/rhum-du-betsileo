import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { PointOfSaleStockData } from "@/types/pointOfSale";
import { NextResponse } from "next/server";

// Force l'exécution dynamique pour éviter toute mise en cache Next.js
export const dynamic = "force-dynamic";

/**
 * Normalise un document Firestore vers `PointOfSaleStockData`
 * afin de garantir des champs cohérents côté web.
 */
function normalizePOSStockDoc(
  docId: string,
  raw: Record<string, any>,
  fallbackIdPOS: string,
): PointOfSaleStockData {
  const cartonQuantity = Number(raw.cartonQuantity) || 0;
  const bottleQuantity = Number(raw.bottleQuantity) || 0;
  const totalBottles =
    typeof raw.totalBottles === "number"
      ? raw.totalBottles
      : Number(raw.totalBottles) || 0;

  return {
    ...(raw as PointOfSaleStockData),
    idPOSStock: String(raw.idPOSStock || docId).trim(),
    idPOS: String(raw.idPOS || fallbackIdPOS).trim(),
    idProduct: String(raw.idProduct || "").trim(),
    idCapacity: String(raw.idCapacity || "").trim(),
    cartonQuantity,
    bottleQuantity,
    totalBottles,
  };
}

/**
 * GET /api/stockPOS/get-stockPOS?idPOS=...
 * Récupère tous les stocks de la collection `POSStocks` associés à `idPOS`.
 */
export async function GET(req: Request) {
  try {
    // 1. Extraction et validation du paramètre `idPOS`
    const { searchParams } = new URL(req.url);
    const idPOS = String(searchParams.get("idPOS") || "").trim();

    if (!idPOS) {
      return NextResponse.json(
        {
          success: false,
          message: "Le paramètre idPOS est obligatoire.",
        },
        { status: 400 },
      );
    }

    // 2. Requête principale sur le champ `idPOS`
    const byFieldSnap = await adminDb
      .collection("POSStocks")
      .where("idPOS", "==", idPOS)
      .get();

    // 3. Requête de secours par préfixe d'ID (`${idPOS}_`) au cas où un document aurait `idPOS` vide
    const prefix = `${idPOS}_`;
    const byPrefixSnap = await adminDb
      .collection("POSStocks")
      .where("__name__", ">=", prefix)
      .where("__name__", "<", `${prefix}\uf8ff`)
      .get();

    // 4. Fusion sans doublon par identifiant de document
    const stockMap = new Map<string, PointOfSaleStockData>();

    for (const docSnap of byFieldSnap.docs) {
      stockMap.set(
        docSnap.id,
        normalizePOSStockDoc(docSnap.id, docSnap.data() || {}, idPOS),
      );
    }

    for (const docSnap of byPrefixSnap.docs) {
      if (!stockMap.has(docSnap.id)) {
        stockMap.set(
          docSnap.id,
          normalizePOSStockDoc(docSnap.id, docSnap.data() || {}, idPOS),
        );
      }
    }

    const POSStocks = Array.from(stockMap.values());

    return NextResponse.json({
      success: true,
      POSStocks,
    });
  } catch (error: any) {
    console.error("Erreur API GET /api/stockPOS/get-stockPOS :", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error.message ||
          "Erreur serveur lors de la récupération du stock du point de vente.",
      },
      { status: 500 },
    );
  }
}
