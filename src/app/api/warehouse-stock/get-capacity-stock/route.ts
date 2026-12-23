import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { WarehouseStockData } from "@/types/warehouse";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  try {
    // 1. Vérification des droits administrateur
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Extraction des paramètres obligatoires
    const { searchParams } = new URL(request.url);
    const idWarehouse = (searchParams.get("idWarehouse") || "").trim();
    const idProduct = (searchParams.get("idProduct") || "").trim();
    const idCapacity = (searchParams.get("idCapacity") || "").trim();
    const capacityLabel = (searchParams.get("capacity") || "").trim();

    if (!idWarehouse || !idProduct || !idCapacity) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Les paramètres idWarehouse, idProduct et idCapacity sont obligatoires.",
        },
        { status: 400 },
      );
    }

    // 3. Requête principale stricte sur Entrepôt + Produit + idCapacity
    const primarySnap = await adminDb
      .collection("stocks")
      .where("idWarehouse", "==", idWarehouse)
      .where("idProduct", "==", idProduct)
      .where("idCapacity", "==", idCapacity)
      .get();

    let docs = primarySnap.docs;

    // Repli ciblé si aucun document n'a idCapacity (données legacy)
    if (docs.length === 0 && capacityLabel) {
      const fallbackSnap = await adminDb
        .collection("stocks")
        .where("idWarehouse", "==", idWarehouse)
        .where("idProduct", "==", idProduct)
        .where("capacity", "==", capacityLabel)
        .get();

      docs = fallbackSnap.docs;
    }

    // 4. Formatage des documents et calcul des totaux de cette capacité uniquement
    const stocks: WarehouseStockData[] = docs.map((doc) => {
      const raw = doc.data() as Partial<WarehouseStockData>;
      return {
        ...(raw as Omit<WarehouseStockData, "idStock">),
        idStock: raw.idStock || doc.id,
      };
    });

    const totalCartons = stocks.reduce(
      (sum, item: any) => sum + Number(item.cartonQuantity ?? 0),
      0,
    );
    const totalBottlesVrac = stocks.reduce(
      (sum, item: any) => sum + Number(item.bottleQuantity ?? 0),
      0,
    );
    const totalBottles = stocks.reduce(
      (sum, item: any) => sum + Number(item.totalBottles ?? 0),
      0,
    );

    return NextResponse.json({
      success: true,
      data: stocks,
      totals: {
        cartons: totalCartons,
        bottlesVrac: totalBottlesVrac,
        totalBottles,
      },
    });
  } catch (error: any) {
    console.error("Erreur API get-capacity-stock :", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error?.message ||
          "Erreur serveur lors de la récupération du stock par capacité.",
      },
      { status: 500 },
    );
  }
}
