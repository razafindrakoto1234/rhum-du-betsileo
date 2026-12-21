import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";

const SALES_COLLECTION = "Sales";

// Arrondit à 2 décimales pour éviter les erreurs flottantes monétaires
function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export async function POST(request: Request) {
  try {
    // Vérification des droits administrateur (authResult uniquement)
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // Lecture et validation minimale du payload
    const body = (await request.json().catch(() => null)) as {
      idSale?: string;
      amount?: number;
    } | null;

    const idSale = String(body?.idSale ?? "").trim();
    const amount = Number(body?.amount);

    if (!idSale) {
      return NextResponse.json(
        {
          success: false,
          error: "L'identifiant de vente (idSale) est obligatoire.",
        },
        { status: 400 },
      );
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Le montant du paiement doit être supérieur à 0.",
        },
        { status: 400 },
      );
    }

    const paymentAmount = roundMoney(amount);

    // Transaction atomique : ajoute le paiement actuel à paidAmount et réduit remainingAmount
    const updatedSale = await adminDb.runTransaction(async (transaction) => {
      const saleRef = adminDb.collection(SALES_COLLECTION).doc(idSale);
      const snap = await transaction.get(saleRef);

      if (!snap.exists) {
        throw new Error("SALE_NOT_FOUND:Vente introuvable.");
      }

      const data = snap.data() as Record<string, unknown>;
      const totalAmount = roundMoney(Number(data.totalAmount ?? 0));

      // Compatibilité legacy : si paidAmount est null, on le considère égal au total
      const previousPaid =
        data.paidAmount === null || data.paidAmount === undefined
          ? totalAmount
          : roundMoney(Number(data.paidAmount));

      const previousRemaining =
        data.remainingAmount === null || data.remainingAmount === undefined
          ? roundMoney(Math.max(0, totalAmount - previousPaid))
          : roundMoney(Number(data.remainingAmount));

      if (previousRemaining <= 0) {
        throw new Error(
          "ALREADY_PAID:Cette vente est déjà entièrement soldée.",
        );
      }

      if (paymentAmount > previousRemaining) {
        throw new Error(
          `EXCEEDS_REMAINING:Le paiement (${paymentAmount}) dépasse le reste à payer (${previousRemaining}).`,
        );
      }

      // Cumul incrémental : on ajoute le paiement actuel au déjà-payé
      const nextPaid = roundMoney(
        Math.min(totalAmount, previousPaid + paymentAmount),
      );
      const nextRemaining = roundMoney(
        Math.max(0, previousRemaining - paymentAmount),
      );
      const paymentStatus = nextRemaining <= 0 ? "PAID" : "PARTIAL";

      transaction.update(saleRef, {
        paidAmount: nextPaid,
        remainingAmount: nextRemaining,
        paymentStatus,
        updatedAt: FieldValue.serverTimestamp(),
      });

      return {
        idSale,
        totalAmount,
        previousPaid,
        addedAmount: paymentAmount,
        paidAmount: nextPaid,
        remainingAmount: nextRemaining,
        paymentStatus,
      };
    });

    return NextResponse.json(
      {
        success: true,
        message: "Paiement ajouté avec succès.",
        data: updatedSale,
      },
      { status: 200 },
    );
  } catch (error: any) {
    console.error("Erreur POST /api/sales/pay :", error);

    const raw = String(error?.message || "");
    const knownPrefixes = [
      "SALE_NOT_FOUND:",
      "ALREADY_PAID:",
      "EXCEEDS_REMAINING:",
    ];
    const prefix = knownPrefixes.find((p) => raw.startsWith(p));

    if (prefix) {
      return NextResponse.json(
        { success: false, error: raw.slice(prefix.length) },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { success: false, error: error?.message || "Erreur serveur." },
      { status: 500 },
    );
  }
}
