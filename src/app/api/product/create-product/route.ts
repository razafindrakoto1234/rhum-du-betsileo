import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { ProductCapacityData } from "@/types/productCapacity";
import { NextResponse } from "next/server";

export const maxDuration = 60;

// Helper pour valider et convertir un prix en nombre fini >= 0
function parseNonNegativePrice(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.replace(/\s+/g, "").replace(",", "."));
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

export async function POST(request: Request) {
  try {
    // 1. Vérification des droits administrateur
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Extraction des données
    const { name, description, imageURL, capacities } = await request.json();

    // Validations de base du produit parent
    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json(
        { error: "Le nom du produit est obligatoire." },
        { status: 400 },
      );
    }

    if (!Array.isArray(capacities) || capacities.length === 0) {
      return NextResponse.json(
        { error: "Au moins une capacité doit être ajoutée au produit." },
        { status: 400 },
      );
    }

    // 3. Validation et formatage du tableau de capacités (3 prix centralisés)
    const formattedCapacities: ProductCapacityData[] = [];

    for (let i = 0; i < capacities.length; i++) {
      const cap = capacities[i];

      if (!cap || typeof cap.capacity !== "string" || !cap.capacity.trim()) {
        return NextResponse.json(
          { error: `La capacité #${i + 1} doit avoir un libellé (ex: '1L').` },
          { status: 400 },
        );
      }

      // Prix entrepôt (référence)
      const warehousePrice = parseNonNegativePrice(cap.price);
      if (warehousePrice === null) {
        return NextResponse.json(
          {
            error: `Le prix entrepôt (price) de la capacité '${cap.capacity}' doit être un nombre valide positif.`,
          },
          { status: 400 },
        );
      }

      // Prix de gros POS (commun à tous les POS)
      const wholesalePrice = parseNonNegativePrice(cap.wholesalePrice);
      if (wholesalePrice === null) {
        return NextResponse.json(
          {
            error: `Le prix de gros (wholesalePrice) de la capacité '${cap.capacity}' doit être un nombre valide positif.`,
          },
          { status: 400 },
        );
      }

      // Prix détail / unitaire POS (commun à tous les POS)
      const retailPrice = parseNonNegativePrice(cap.retailPrice);
      if (retailPrice === null) {
        return NextResponse.json(
          {
            error: `Le prix détail (retailPrice) de la capacité '${cap.capacity}' doit être un nombre valide positif.`,
          },
          { status: 400 },
        );
      }

      // Génération d'un ID unique pour chaque capacité si non fourni
      const capacityId =
        cap.idCapacity || adminDb.collection("products").doc().id;

      formattedCapacities.push({
        idCapacity: capacityId,
        capacity: cap.capacity.trim(),
        price: warehousePrice,
        wholesalePrice,
        retailPrice,
        status: cap.status || "AVAILABLE",
      });
    }

    // 4. Génération du document produit dans Firestore
    const productRef = adminDb.collection("products").doc();
    const nowIso = new Date().toISOString();

    const productData = {
      idProduct: productRef.id,
      name: name.trim(),
      description: typeof description === "string" ? description.trim() : "",
      imageURL: typeof imageURL === "string" ? imageURL.trim() : "",
      capacities: formattedCapacities,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    // 5. Sauvegarde dans Firestore
    await productRef.set(productData);

    return NextResponse.json({
      success: true,
      message: "Produit et ses capacités créés avec succès.",
      data: productData,
    });
  } catch (error: any) {
    console.error("Erreur API create-product:", error);

    return NextResponse.json(
      {
        error:
          error?.message || "Erreur interne lors de la création du produit.",
      },
      { status: 500 },
    );
  }
}
