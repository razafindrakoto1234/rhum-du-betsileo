import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import type { SaleData } from "@/types/sales";

const SALES_COLLECTION = "Sales";
const CLIENTS_COLLECTION = "Clients";

export interface WarehouseSaleWithClient extends SaleData {
  clientName?: string | null;
  clientPhone?: string | null;
  paymentStatus?: "PAID" | "PARTIAL" | "UNPAID" | null;
}

// Formate une date Firestore / Date / ISO en chaîne lisible
function serializeTimestamp(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof (value as { toDate?: () => Date }).toDate === "function") {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return null;
}

export async function GET(request: Request) {
  try {
    // Vérification des droits administrateur
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // Récupération de l'ID d'entrepôt depuis la query string
    const { searchParams } = new URL(request.url);
    const idWarehouse = String(
      searchParams.get("warehouseId") ?? searchParams.get("idWarehouse") ?? "",
    ).trim();

    if (!idWarehouse) {
      return NextResponse.json(
        { success: false, error: "Le paramètre warehouseId est obligatoire." },
        { status: 400 },
      );
    }

    // Lecture des ventes liées à l'entrepôt
    const snapshot = await adminDb
      .collection(SALES_COLLECTION)
      .where("idWarehouse", "==", idWarehouse)
      .get();

    const rawSales: WarehouseSaleWithClient[] = snapshot.docs.map((doc) => {
      const data = doc.data() as Record<string, unknown>;
      const totalAmount = Number(data.totalAmount ?? 0);

      // Champs nullable pour rester compatible avec les ventes POS
      const paidAmount =
        data.paidAmount === null || data.paidAmount === undefined
          ? null
          : Number(data.paidAmount);
      const remainingAmount =
        data.remainingAmount === null || data.remainingAmount === undefined
          ? paidAmount === null
            ? null
            : Math.max(0, totalAmount - paidAmount)
          : Number(data.remainingAmount);

      let paymentStatus: "PAID" | "PARTIAL" | "UNPAID" | null = null;
      if (paidAmount !== null && remainingAmount !== null) {
        paymentStatus =
          remainingAmount <= 0
            ? "PAID"
            : paidAmount <= 0
              ? "UNPAID"
              : "PARTIAL";
      }

      return {
        idSale: String(data.idSale ?? doc.id),
        idPOS: (data.idPOS as string | null) ?? null,
        idClient: (data.idClient as string | null) ?? null,
        idWarehouse: String(data.idWarehouse ?? idWarehouse),
        totalAmount,
        paidAmount,
        remainingAmount,
        paymentStatus,
        createdAt: serializeTimestamp(data.createdAt),
      };
    });

    // Tri décroissant par date (en mémoire pour éviter un index composite)
    rawSales.sort((a, b) => {
      const timeA = a.createdAt ? new Date(String(a.createdAt)).getTime() : 0;
      const timeB = b.createdAt ? new Date(String(b.createdAt)).getTime() : 0;
      return timeB - timeA;
    });

    // Enrichissement avec le nom/téléphone des clients
    const clientIds = Array.from(
      new Set(
        rawSales
          .map((s) => s.idClient)
          .filter((id): id is string => Boolean(id)),
      ),
    );

    const clientsMap = new Map<string, { name: string; phone?: string }>();
    if (clientIds.length > 0) {
      const clientRefs = clientIds.map((id) =>
        adminDb.collection(CLIENTS_COLLECTION).doc(id),
      );
      const clientSnaps = await adminDb.getAll(...clientRefs);
      for (const snap of clientSnaps) {
        if (snap.exists) {
          const cData = snap.data() as Record<string, unknown>;
          clientsMap.set(snap.id, {
            name: String(cData.name ?? "Client inconnu"),
            phone: typeof cData.phone === "string" ? cData.phone : undefined,
          });
        }
      }
    }

    const sales = rawSales.map((sale) => {
      const client = sale.idClient ? clientsMap.get(sale.idClient) : undefined;
      return {
        ...sale,
        clientName: client?.name ?? null,
        clientPhone: client?.phone ?? null,
      };
    });

    return NextResponse.json({ success: true, data: sales }, { status: 200 });
  } catch (error: any) {
    console.error("Erreur GET /api/sales/get-sales-warehouse :", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error?.message || "Erreur serveur lors du chargement des ventes.",
      },
      { status: 500 },
    );
  }
}
