import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { ClientData } from "@/types/client";
import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";

const CLIENTS_COLLECTION = "Clients";

function normalizeNullableString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export interface UpdateClientPayload {
  idClient: string;
  name: string;
  phone?: string | null;
  address?: string | null;
  email?: string | null;
}

export async function PUT(request: Request) {
  try {
    // 1. Vérification des droits administrateur
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Extraction et validation du payload
    const body = (await request
      .json()
      .catch(() => null)) as Partial<UpdateClientPayload> | null;

    if (!body) {
      return NextResponse.json(
        { success: false, error: "Corps de requête JSON invalide." },
        { status: 400 },
      );
    }

    const idClient = String(body.idClient ?? "").trim();
    const name = String(body.name ?? "").trim();

    if (!idClient) {
      return NextResponse.json(
        { success: false, error: "L'identifiant du client est obligatoire." },
        { status: 400 },
      );
    }

    if (!name) {
      return NextResponse.json(
        { success: false, error: "Le nom du client est obligatoire." },
        { status: 400 },
      );
    }

    const phone = normalizeNullableString(body.phone);
    const address = normalizeNullableString(body.address);
    const email = normalizeNullableString(body.email);

    // 3. Vérification de l'existence du document dans Firestore
    const clientRef = adminDb.collection(CLIENTS_COLLECTION).doc(idClient);
    const existingSnap = await clientRef.get();

    if (!existingSnap.exists) {
      return NextResponse.json(
        { success: false, error: "Client introuvable." },
        { status: 404 },
      );
    }

    // 4. Mise à jour atomique des champs modifiables
    await clientRef.update({
      name,
      phone,
      address,
      email,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const existingData = existingSnap.data() as Record<string, unknown>;
    const updatedClient: ClientData = {
      idClient,
      name,
      phone,
      address,
      email,
      createdAt: existingData.createdAt ?? null,
    };

    return NextResponse.json({
      success: true,
      message: "Client mis à jour avec succès.",
      data: updatedClient,
    });
  } catch (error: any) {
    console.error("Erreur API /api/client/update-client :", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error?.message || "Erreur serveur lors de la mise à jour du client.",
      },
      { status: 500 },
    );
  }
}
