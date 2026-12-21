import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";

const SALES_COLLECTION = "Sales";

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export async function GET(request: Request) {
  try {
    // Vérification des droits administrateur (authResult)
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const { searchParams } = new URL(request.url);
    const idClient = String(searchParams.get("clientId") ?? "").trim();

    if (!idClient) {
      return NextResponse.json(
        { success: false, error: "Le paramètre clientId est obligatoire." },
        { status: 400 },
      );
    }

    // Récupère toutes les ventes associées au client (tous dépôts / POS confondus)
    const snapshot = await adminDb
      .collection(SALES_COLLECTION)
      .where("idClient", "==", idClient)
      .get();

    let previousRemaining = 0;
    let unpaidSalesCount = 0;

    for (const doc of snapshot.docs) {
      const data = doc.data() as Record<string, unknown>;
      const totalAmount = roundMoney(Number(data.totalAmount ?? 0));

      // Compatibilité legacy : si paidAmount est null, pas de dette ouverte connue
      if (data.paidAmount === null || data.paidAmount === undefined) {
        continue;
      }

      const paidAmount = roundMoney(Number(data.paidAmount));
      const remaining =
        data.remainingAmount === null || data.remainingAmount === undefined
          ? roundMoney(Math.max(0, totalAmount - paidAmount))
          : roundMoney(Number(data.remainingAmount));

      if (remaining > 0) {
        previousRemaining = roundMoney(previousRemaining + remaining);
        unpaidSalesCount += 1;
      }
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          idClient,
          previousRemaining,
          unpaidSalesCount,
        },
      },
      { status: 200 },
    );
  } catch (error: any) {
    console.error("Erreur GET /api/sales/client-debt :", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error?.message || "Erreur serveur lors du calcul du reste client.",
      },
      { status: 500 },
    );
  }
}
