import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { ClientData, CreateClientInput } from "@/types/client";
import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";

const CLIENTS_COLLECTION = "Clients";

function normalizeNullableString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function POST(request: Request) {
  try {
    // 1. Vérification des droits administrateur
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Lecture et validation du payload
    const body = (await request
      .json()
      .catch(() => null)) as Partial<CreateClientInput> | null;

    if (!body) {
      return NextResponse.json(
        { success: false, error: "Corps de requête JSON invalide." },
        { status: 400 },
      );
    }

    const name = String(body.name ?? "").trim();
    if (!name) {
      return NextResponse.json(
        { success: false, error: "Le nom du client est obligatoire." },
        { status: 400 },
      );
    }

    const phone = normalizeNullableString(body.phone);
    const address = normalizeNullableString(body.address);
    const email = normalizeNullableString(body.email);

    // 3. Création du document dans Firestore (collection Clients)
    const clientRef = adminDb.collection(CLIENTS_COLLECTION).doc();
    const idClient = clientRef.id;

    await clientRef.set({
      idClient,
      name,
      phone,
      address,
      email,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const clientData: ClientData = {
      idClient,
      name,
      phone,
      address,
      email,
    };

    return NextResponse.json(
      {
        success: true,
        message: "Client créé avec succès.",
        data: clientData,
      },
      { status: 201 },
    );
  } catch (error: any) {
    console.error("Erreur API /api/client/create-client :", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error?.message || "Erreur serveur lors de la création du client.",
      },
      { status: 500 },
    );
  }
}
