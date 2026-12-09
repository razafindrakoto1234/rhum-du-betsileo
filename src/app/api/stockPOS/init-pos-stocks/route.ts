import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { NextResponse } from "next/server";
import { PointOfSaleStockData } from "@/types/pointOfSale"; // adapte le chemin selon ton projet
import { ProductData } from "@/types/product";
import { ProductCapacityData } from "@/types/productCapacity";

/**
 * Résout l'identifiant de capacité (`idCapacity` ou repli `cap-{index}`).
 */
function resolveCapacityId(cap: ProductCapacityData, index: number): string {
  const explicitId = String(cap?.idCapacity || "").trim();
  return explicitId || `cap-${index}`;
}

/**
 * POST /api/stockPOS/init-pos-stocks
 * Récupère tous les produits et initialise chaque stock à 0
 * (`cartonQuantity: 0`, `bottleQuantity: 0`, `totalBottles: 0`)
 * pour un point de vente (`idPOS`) donné dans `POSStocks`.
 */
export async function POST(req: Request) {
  try {
    // 1. Récupération et validation de `idPOS`
    const body = await req.json();
    const idPOS = String(body?.idPOS || "").trim();

    if (!idPOS) {
      return NextResponse.json(
        { success: false, message: "Paramètre obligatoire manquant : idPOS." },
        { status: 400 },
      );
    }

    // 2. Récupération de tous les produits dans Firestore
    const productsSnap = await adminDb.collection("products").get();
    const nowIso = new Date().toISOString();

    // Préparation d'un batch Firestore (limite max : 500 opérations par batch)
    let batch = adminDb.batch();
    let opsInBatch = 0;
    let initializedCount = 0;
    const initializedItems: PointOfSaleStockData[] = [];

    // 3. Pour chaque produit et chaque capacité, initialisation du stock à 0
    for (const prodDoc of productsSnap.docs) {
      const rawProduct = prodDoc.data() || {};
      const product: ProductData = {
        ...(rawProduct as ProductData),
        idProduct: String(rawProduct.idProduct || prodDoc.id).trim(),
        name: String(rawProduct.name || ""),
        capacities: Array.isArray(rawProduct.capacities)
          ? rawProduct.capacities
          : [],
      };

      if (!product.idProduct) continue;

      const capacities: ProductCapacityData[] =
        product.capacities.length > 0
          ? product.capacities
          : [
              {
                idCapacity: "cap-0",
                capacity: "default",
                price: 0,
                status: "AVAILABLE",
              },
            ];

      for (let i = 0; i < capacities.length; i++) {
        const cap = capacities[i];
        const idCapacity = resolveCapacityId(cap, i);
        const idPOSStock = `${idPOS}_${product.idProduct}_${idCapacity}`;
        const stockRef = adminDb.collection("POSStocks").doc(idPOSStock);

        // Stock initialisé strictement à 0
        const posStockData: PointOfSaleStockData = {
          idPOSStock,
          idPOS,
          idProduct: product.idProduct,
          idCapacity,
          cartonQuantity: 0,
          bottleQuantity: 0,
          totalBottles: 0,
          capacityDetails: cap,
          productDetails: product,
          updatedAt: nowIso,
        };

        batch.set(stockRef, posStockData, { merge: true });
        opsInBatch++;
        initializedCount++;
        initializedItems.push(posStockData);

        if (opsInBatch >= 450) {
          await batch.commit();
          batch = adminDb.batch();
          opsInBatch = 0;
        }
      }
    }

    // Validation du dernier lot d'écritures
    if (opsInBatch > 0) {
      await batch.commit();
    }

    return NextResponse.json({
      success: true,
      message: `Initialisation des stocks à 0 réussie (${initializedCount} entrées).`,
      data: {
        idPOS,
        productsCount: productsSnap.size,
        initializedCount,
        items: initializedItems,
      },
    });
  } catch (error: any) {
    console.error("Erreur API init-pos-stocks :", error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Erreur serveur lors de l'initialisation.",
      },
      { status: 500 },
    );
  }
}
