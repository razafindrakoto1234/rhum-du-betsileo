import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { TransferItemData } from "@/types/transfersItem";
import { NextResponse } from "next/server";

// Durée maximale d'exécution autorisée pour la route (en secondes)
export const maxDuration = 60;

// Seuil minimal de bouteilles requis dans l'entrepôt pour autoriser un transfert
const MIN_WAREHOUSE_BOTTLES = 100;

/**
 * Détermine le nombre de bouteilles par carton selon la capacité.
 */
function getBottlesPerCarton(capacityStr: string): number {
  const cap = capacityStr.toLowerCase();
  if (cap.includes("75") || cap.includes("75cl")) return 9;
  if (cap.includes("25") || cap.includes("25cl")) return 30;
  if (cap.includes("1l") || cap.includes("100cl")) return 6;
  return 1;
}

/**
 * POST /api/transfersItem/create
 * - Vérifie le stock du produit dans l'entrepôt (>= 100 bouteilles),
 * - décrémente le stock entrepôt dans une transaction Firestore
 * - et crée la ligne dans `transfersItem` sans champs de réception (`receive*`).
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
    const transfers = String(body.transfers || "").trim();
    const warehouse = String(body.warehouse || body.idWarehouse || "").trim();
    const idProduct = String(body.idProduct || "").trim();
    const idCapacity = String(body.idCapacity || "").trim();
    const posStock = String(body.posStock || "").trim();
    const cartonQuantity = Math.max(0, Number(body.cartonQuantity ?? 0));
    const bottleQuantity = Math.max(0, Number(body.bottleQuantity ?? 0));

    if (!transfers || !warehouse || !idProduct || !idCapacity || !posStock) {
      return NextResponse.json(
        {
          error:
            "Paramètres manquants (transfers, warehouse, idProduct, idCapacity, posStock).",
        },
        { status: 400 },
      );
    }

    if (cartonQuantity <= 0 && bottleQuantity <= 0) {
      return NextResponse.json(
        { error: "La quantité doit être supérieure à 0." },
        { status: 400 },
      );
    }

    // 3. Vérification du transfert parent dans `stockTransfers` et du stock dans `stocks`
    const transferSnap = await adminDb
      .collection("stockTransfers")
      .doc(transfers)
      .get();

    if (!transferSnap.exists) {
      return NextResponse.json(
        { error: "Le transfert parent est introuvable." },
        { status: 404 },
      );
    }

    const productStocksSnap = await adminDb
      .collection("stocks")
      .where("idWarehouse", "==", warehouse)
      .where("idProduct", "==", idProduct)
      .get();

    if (productStocksSnap.empty) {
      return NextResponse.json(
        { error: "Aucun stock trouvé pour ce produit dans l'entrepôt." },
        { status: 404 },
      );
    }

    // Vérification du seuil minimal de 100 bouteilles sur l'ensemble du produit dans l'entrepôt
    const totalProductBottlesInWarehouse = productStocksSnap.docs.reduce(
      (sum, doc) => sum + Number(doc.data()?.totalBottles ?? 0),
      0,
    );

    if (totalProductBottlesInWarehouse < MIN_WAREHOUSE_BOTTLES) {
      return NextResponse.json(
        {
          error: `Transfert impossible : ${totalProductBottlesInWarehouse} bouteille(s) dans l'entrepôt (minimum requis : ${MIN_WAREHOUSE_BOTTLES}).`,
        },
        { status: 400 },
      );
    }

    const targetStockDoc = productStocksSnap.docs.find(
      (doc) => String(doc.data()?.idCapacity || "") === idCapacity,
    );

    if (!targetStockDoc) {
      return NextResponse.json(
        { error: "Aucun stock trouvé pour cette capacité dans l'entrepôt." },
        { status: 404 },
      );
    }

    // Calcul du volume en bouteilles déduit du stock entrepôt
    const targetData = targetStockDoc.data() || {};
    const capacityLabel = String(
      targetData?.capacityDetails?.capacity || targetData?.capacity || "",
    );
    const bottlesPerCarton = getBottlesPerCarton(capacityLabel);
    const transferredBottles =
      cartonQuantity * bottlesPerCarton + bottleQuantity;

    // 4. Transaction atomique : décrémentation de `stocks` et création dans `transfersItem`
    const itemRef = adminDb.collection("transfersItem").doc();
    const transferItem: TransferItemData = {
      idTransferItem: itemRef.id,
      cartonQuantity,
      bottleQuantity,
      transfers,
      posStock,
      warehouse,
      idProduct,
      idCapacity,
    };

    await adminDb.runTransaction(async (tx) => {
      const freshStockSnap = await tx.get(targetStockDoc.ref);
      if (!freshStockSnap.exists) {
        throw new Error("Stock entrepôt introuvable.");
      }

      const data = freshStockSnap.data() || {};
      const currentCartons = Number(data.cartonQuantity ?? 0);
      const currentBottles = Number(data.bottleQuantity ?? 0);
      const currentTotalBottles = Number(data.totalBottles ?? 0);

      if (cartonQuantity > currentCartons) {
        throw new Error(
          `Cartons insuffisants (disponible : ${currentCartons}, demandé : ${cartonQuantity}).`,
        );
      }

      if (bottleQuantity > currentBottles) {
        throw new Error(
          `Bouteilles insuffisantes (disponible : ${currentBottles}, demandé : ${bottleQuantity}).`,
        );
      }

      const nextCartons = currentCartons - cartonQuantity;
      const nextBottles = currentBottles - bottleQuantity;
      const nextTotalBottles = Math.max(
        0,
        currentTotalBottles - transferredBottles,
      );

      tx.update(targetStockDoc.ref, {
        cartonQuantity: nextCartons,
        bottleQuantity: nextBottles,
        totalBottles: nextTotalBottles,
        updatedAt: new Date().toISOString(),
      });

      tx.set(itemRef, transferItem);
    });

    // 5. Réponse JSON normalisée
    return NextResponse.json(
      {
        success: true,
        message: "Ligne de transfert créée avec succès.",
        data: transferItem,
      },
      { status: 201 },
    );
  } catch (error: any) {
    console.error("Erreur API create transfersItem:", error);

    return NextResponse.json(
      {
        error:
          error.message ||
          "Erreur interne lors de la création de la ligne de transfert.",
      },
      { status: 500 },
    );
  }
}
