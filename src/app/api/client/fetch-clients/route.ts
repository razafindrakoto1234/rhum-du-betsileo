import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { ClientData } from "@/types/client";
import { NextResponse } from "next/server";

const CLIENTS_COLLECTION = "Clients";
const DEFAULT_LIMIT = 10;

export async function GET(request: Request) {
  try {
    // 1. Vérification des droits administrateur
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Lecture des paramètres (pagination à 10 par défaut + recherche optionnelle)
    const { searchParams } = new URL(request.url);
    const rawLimit = Number(searchParams.get("limit") ?? DEFAULT_LIMIT);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), 100)
      : DEFAULT_LIMIT;
    const cursor = searchParams.get("cursor")?.trim() || null;
    const q = searchParams.get("q")?.trim().toLowerCase() || "";

    // 3. Requête Firestore triée du plus récent au plus ancien
    let query: FirebaseFirestore.Query = adminDb
      .collection(CLIENTS_COLLECTION)
      .orderBy("createdAt", "desc");

    // Comptage total pour l'affichage dans l'en-tête
    const countSnapshot = await adminDb
      .collection(CLIENTS_COLLECTION)
      .count()
      .get();

    const total = countSnapshot.data().count;

    // Mode recherche : filtre sur la collection puis renvoie les résultats correspondants
    if (q) {
      const snapshot = await query.get();
      const filtered: ClientData[] = snapshot.docs
        .map((docSnap) => {
          const data = docSnap.data() as Record<string, unknown>;
          return {
            idClient: String(data.idClient ?? docSnap.id),
            name: String(data.name ?? ""),
            phone: (data.phone as string | null | undefined) ?? null,
            address: (data.address as string | null | undefined) ?? null,
            email: (data.email as string | null | undefined) ?? null,
            createdAt: data.createdAt ?? null,
            updatedAt: data.updatedAt ?? null,
          };
        })
        .filter((c) => {
          const haystack = [c.name, c.phone, c.email, c.address]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          return haystack.includes(q);
        });

      return NextResponse.json({
        success: true,
        data: filtered,
        pagination: {
          limit,
          hasMore: false,
          lastId: null,
        },
        stats: {
          total,
        },
      });
    }

    // Mode pagination classique (10 clients par page avec curseur startAfter)
    if (cursor) {
      const cursorDoc = await adminDb
        .collection(CLIENTS_COLLECTION)
        .doc(cursor)
        .get();

      if (cursorDoc.exists) {
        query = query.startAfter(cursorDoc);
      }
    }

    // On récupère limit + 1 pour détecter s'il existe une page suivante
    const snapshot = await query.limit(limit + 1).get();
    const hasMore = snapshot.docs.length > limit;
    const docsToReturn = hasMore
      ? snapshot.docs.slice(0, limit)
      : snapshot.docs;

    const clients: ClientData[] = docsToReturn.map((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      return {
        idClient: String(data.idClient ?? docSnap.id),
        name: String(data.name ?? ""),
        phone: (data.phone as string | null | undefined) ?? null,
        address: (data.address as string | null | undefined) ?? null,
        email: (data.email as string | null | undefined) ?? null,
        createdAt: data.createdAt ?? null,
        updatedAt: data.updatedAt ?? null,
      };
    });

    const lastId =
      docsToReturn.length > 0 ? docsToReturn[docsToReturn.length - 1].id : null;

    return NextResponse.json({
      success: true,
      data: clients,
      paginations: {
        limit,
        hasMore,
        lastId,
      },
      stats: {
        total,
      },
    });
  } catch (error: any) {
    console.error("Erreur API /api/client/fetch-clients :", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error?.message ||
          "Erreur serveur lors de la récupération des clients.",
      },
      { status: 500 },
    );
  }
}
