import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { ProductCapacityData } from "@/types/productCapacity";
import { NextResponse } from "next/server";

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

export async function PUT(request: Request) {
  try {
    // 1. Vérification du jeton dans l'en-tête Authorization
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult; // Renvoie directement la réponse 401 ou 403
    }

    const body = await request.json();
    const { idProduct, name, description, capacities, imageURL } = body;

    if (!idProduct || typeof idProduct !== "string") {
      return NextResponse.json(
        { error: "L'identifiant du produit (idProduct) est obligatoire." },
        { status: 400 },
      );
    }

    if (
      !name ||
      typeof name !== "string" ||
      !name.trim() ||
      !Array.isArray(capacities) ||
      capacities.length === 0
    ) {
      return NextResponse.json(
        { error: "Le nom et au moins une capacité sont obligatoires." },
        { status: 400 },
      );
    }

    // 2. Vérification de l'existence du produit dans Firestore
    const productRef = adminDb.collection("products").doc(idProduct);
    const existingDoc = await productRef.get();

    if (!existingDoc.exists) {
      return NextResponse.json(
        { error: "Produit introuvable" },
        { status: 404 },
      );
    }

    // 3. Validation et formatage des capacités (3 prix + préservation d'idCapacity)
    const formattedCapacities: ProductCapacityData[] = [];

    for (let i = 0; i < capacities.length; i++) {
      const cap = capacities[i];

      if (!cap || typeof cap.capacity !== "string" || !cap.capacity.trim()) {
        return NextResponse.json(
          {
            error: `La capacité #${i + 1} doit posséder un libellé valide (ex: '1L').`,
          },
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

      // Prix de gros POS
      const wholesalePrice = parseNonNegativePrice(cap.wholesalePrice);
      if (wholesalePrice === null) {
        return NextResponse.json(
          {
            error: `Le prix de gros (wholesalePrice) de la capacité '${cap.capacity}' doit être un nombre valide positif.`,
          },
          { status: 400 },
        );
      }

      // Prix détail / unitaire POS
      const retailPrice = parseNonNegativePrice(cap.retailPrice);
      if (retailPrice === null) {
        return NextResponse.json(
          {
            error: `Le prix détail (retailPrice) de la capacité '${cap.capacity}' doit être un nombre valide positif.`,
          },
          { status: 400 },
        );
      }

      // Conserve l'idCapacity existant ou en génère un nouveau si c'est une nouvelle ligne
      const capacityId =
        cap.idCapacity &&
        typeof cap.idCapacity === "string" &&
        cap.idCapacity.trim()
          ? cap.idCapacity.trim()
          : adminDb.collection("products").doc().id;

      formattedCapacities.push({
        idCapacity: capacityId,
        capacity: cap.capacity.trim(),
        price: warehousePrice,
        wholesalePrice,
        retailPrice,
        status: cap.status || "AVAILABLE",
      });
    }

    // 4. Objet de mise à jour Firestore
    const updateData = {
      name: name.trim(),
      description: typeof description === "string" ? description.trim() : "",
      capacities: formattedCapacities,
      ...(imageURL !== undefined && { imageURL }),
      updatedAt: new Date().toISOString(),
    };

    await productRef.update(updateData);

    return NextResponse.json(
      {
        success: true,
        message: "Produit mis à jour avec succès.",
        product: { idProduct, ...updateData },
      },
      { status: 200 },
    );
  } catch (error: any) {
    console.error("Erreur lors de la mise à jour du produit :", error);
    return NextResponse.json(
      {
        error:
          error?.message || "Erreur serveur lors de la mise à jour du produit.",
      },
      { status: 500 },
    );
  }
}
