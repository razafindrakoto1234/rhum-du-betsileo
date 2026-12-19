import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import type { ClientData } from "@/types/client";

const CLIENTS_COLLECTION = "Clients";

export async function GET(request: Request) {
  try {
    // 1. Vérification des droits administrateur
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Récupération de l'ID client depuis l'URL (?idClient=...)
    const { searchParams } = new URL(request.url);
    const idClient = String(searchParams.get("idClient") ?? "").trim();

    if (!idClient) {
      return NextResponse.json(
        { success: false, error: "L'identifiant du client est obligatoire." },
        { status: 400 },
      );
    }

    // 3. Lecture directe du document dans Firestore
    const docSnap = await adminDb
      .collection(CLIENTS_COLLECTION)
      .doc(idClient)
      .get();

    if (!docSnap.exists) {
      return NextResponse.json(
        { success: false, error: "Client introuvable." },
        { status: 404 },
      );
    }

    const data = docSnap.data() as Record<string, unknown>;
    const client: ClientData = {
      idClient: String(data.idClient ?? docSnap.id),
      name: String(data.name ?? ""),
      phone: (data.phone as string | null | undefined) ?? null,
      address: (data.address as string | null | undefined) ?? null,
      email: (data.email as string | null | undefined) ?? null,
      createdAt: data.createdAt ?? null,
      updatedAt: data.updatedAt ?? null,
    };

    return NextResponse.json({
      success: true,
      data: client,
    });
  } catch (error: any) {
    console.error("Erreur API /api/client/get-client-by-id :", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error?.message || "Erreur serveur lors de la récupération du client.",
      },
      { status: 500 },
    );
  }
}
