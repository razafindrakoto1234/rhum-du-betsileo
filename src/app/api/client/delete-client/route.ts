import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { NextResponse } from "next/server";

const CLIENTS_COLLECTION = "Clients";

export async function DELETE(request: Request) {
  try {
    // 1. Vérification des droits administrateur
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Récupération de l'idClient depuis le body (ou query en secours)
    const body = (await request.json().catch(() => null)) as {
      idClient?: unknown;
    } | null;

    const { searchParams } = new URL(request.url);
    const idClient = String(
      body?.idClient ?? searchParams.get("idClient") ?? "",
    ).trim();

    if (!idClient) {
      return NextResponse.json(
        { success: false, error: "L'identifiant du client est obligatoire." },
        { status: 400 },
      );
    }

    // 3. Vérification de l'existence puis suppression atomique
    const clientRef = adminDb.collection(CLIENTS_COLLECTION).doc(idClient);
    const docSnap = await clientRef.get();

    if (!docSnap.exists) {
      return NextResponse.json(
        { success: false, error: "Client introuvable." },
        { status: 400 },
      );
    }

    await clientRef.delete();

    return NextResponse.json({
      success: true,
      message: "Client supprimé avec succès.",
      idClient,
    });
  } catch (error: any) {
    console.error("Erreur API /api/client/delete-client :", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error?.message || "Erreur serveur lors de la suppression du client.",
      },
      { status: 500 },
    );
  }
}
