import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";

const SALES_COLLECTION = "Sales";
const SALE_ITEMS_COLLECTION = "SaleItems";
const CLIENTS_COLLECTION = "Clients";
const STOCKS_COLLECTION = "stocks";
const POS_STOCKS_COLLECTION = "POSStocks";
const PRODUCTS_COLLECTION = "products";

// Arrondit un montant à 2 décimales pour éviter les dérives flottantes
function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

// Convertit un Timestamp Firestore / Date / string en ISO string sérialisable
function serializeDate(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (typeof value === "object") {
    const obj = value as {
      toDate?: () => Date;
      seconds?: number;
      _seconds?: number;
    };
    if (typeof obj.toDate === "function") {
      const d = obj.toDate();
      return Number.isNaN(d.getTime()) ? null : d.toISOString();
    }
    const sec = obj.seconds ?? obj._seconds;
    if (typeof sec === "number") {
      return new Date(sec * 1000).toISOString();
    }
  }
  return null;
}

// Extrait idProduct et idCapacity depuis un ID composite "<warehouse>_<product>_<capacity>" en repli
function parseCompositeStockId(stockId: string): {
  idProduct: string;
  idCapacity: string;
} {
  const parts = stockId.split("_");
  if (parts.length >= 3) {
    const idCapacity = parts.pop() || "";
    const idProduct = parts.pop() || "";
    return { idProduct, idCapacity };
  }
  return { idProduct: "", idCapacity: "" };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ idSale: string }> },
) {
  try {
    // Vérification des droits administrateur (authResult)
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const { idSale } = await context.params;
    const saleId = String(idSale ?? "").trim();

    if (!saleId) {
      return NextResponse.json(
        {
          success: false,
          error: "L'identifiant de vente (idSale) est obligatoire.",
        },
        { status: 400 },
      );
    }

    // Récupère la vente ciblée dans Firestore
    const doc = await adminDb.collection(SALES_COLLECTION).doc(saleId).get();

    if (!doc.exists) {
      return NextResponse.json(
        { success: false, error: "Vente introuvable." },
        { status: 404 },
      );
    }

    const data = doc.data() as Record<string, unknown>;
    const idClient = String(data.idClient ?? "").trim();

    // Récupère le nom et le téléphone du client si disponible
    let clientName: string | null = null;
    let clientPhone: string | null = null;
    if (idClient) {
      const clientSnap = await adminDb
        .collection(CLIENTS_COLLECTION)
        .doc(idClient)
        .get();
      if (clientSnap.exists) {
        const clientData = clientSnap.data() as Record<string, unknown>;
        clientName =
          String(
            clientData.name ?? clientData.nom ?? clientData.fullName ?? "",
          ).trim() || null;
        clientPhone =
          String(clientData.phone ?? clientData.telephone ?? "").trim() || null;
      }
    }

    const totalAmount = roundMoney(Number(data.totalAmount ?? 0));

    // Compatibilité legacy : si paidAmount est null, le suivi partiel n'est pas actif
    const paidAmount =
      data.paidAmount === null || data.paidAmount === undefined
        ? null
        : roundMoney(Number(data.paidAmount));

    const remainingAmount =
      data.remainingAmount === null || data.remainingAmount === undefined
        ? paidAmount === null
          ? null
          : roundMoney(Math.max(0, totalAmount - paidAmount))
        : roundMoney(Number(data.remainingAmount));

    const paymentStatus =
      paidAmount === null
        ? "LEGACY"
        : remainingAmount !== null && remainingAmount <= 0
          ? "PAID"
          : paidAmount > 0
            ? "PARTIAL"
            : "UNPAID";

    // Récupère les lignes de vente via le champ "sale" (et repli "idSale" si besoin)
    let itemsSnap = await adminDb
      .collection(SALE_ITEMS_COLLECTION)
      .where("sale", "==", saleId)
      .get();

    if (itemsSnap.empty) {
      itemsSnap = await adminDb
        .collection(SALE_ITEMS_COLLECTION)
        .where("idSale", "==", saleId)
        .get();
    }

    // Caches pour limiter les lectures Firestore
    const stockCache = new Map<string, Record<string, unknown> | null>();
    const productCache = new Map<string, Record<string, unknown> | null>();

    const items = await Promise.all(
      itemsSnap.docs.map(async (itemDoc) => {
        const raw = itemDoc.data() as Record<string, unknown>;
        const stockRefId = String(
          raw.warehouseStock ?? raw.stock ?? raw.idStock ?? raw.posStock ?? "",
        ).trim();

        let stockData: Record<string, unknown> | null = null;
        if (stockRefId) {
          if (!stockCache.has(stockRefId)) {
            // Priorité à "stocks" pour les ventes entrepôt, puis repli sur "POSStocks"
            let snap = await adminDb
              .collection(STOCKS_COLLECTION)
              .doc(stockRefId)
              .get();
            if (!snap.exists) {
              snap = await adminDb
                .collection(POS_STOCKS_COLLECTION)
                .doc(stockRefId)
                .get();
            }
            stockCache.set(
              stockRefId,
              snap.exists ? (snap.data() as Record<string, unknown>) : null,
            );
          }
          stockData = stockCache.get(stockRefId) ?? null;
        }

        const parsedStock = stockRefId
          ? parseCompositeStockId(stockRefId)
          : { idProduct: "", idCapacity: "" };

        // Récupère l'identifiant produit depuis stocks, puis depuis l'ID composite en repli
        const idProduct = String(
          stockData?.idProduct ??
            stockData?.productId ??
            stockData?.product ??
            stockData?.idProduit ??
            raw.idProduct ??
            parsedStock.idProduct ??
            "",
        ).trim();

        let productData: Record<string, unknown> | null = null;
        if (idProduct) {
          if (!productCache.has(idProduct)) {
            const prodSnap = await adminDb
              .collection(PRODUCTS_COLLECTION)
              .doc(idProduct)
              .get();
            productCache.set(
              idProduct,
              prodSnap.exists
                ? (prodSnap.data() as Record<string, unknown>)
                : null,
            );
          }
          productData = productCache.get(idProduct) ?? null;
        }

        // Résolution du nom produit et de la capacité
        const productName = String(
          productData?.name ??
            productData?.nom ??
            stockData?.productName ??
            stockData?.name ??
            raw.productName ??
            "",
        ).trim();

        const idCapacity = String(
          stockData?.idCapacity ??
            stockData?.capacityId ??
            raw.idCapacity ??
            parsedStock.idCapacity ??
            "",
        ).trim();

        let capacity = String(stockData?.capacity ?? raw.capacity ?? "").trim();

        if (!capacity && idCapacity && Array.isArray(productData?.capacities)) {
          const match = (
            productData.capacities as Record<string, unknown>[]
          ).find((c) => String(c?.idCapacity ?? c?.id ?? "") === idCapacity);
          if (match?.capacity) {
            capacity = String(match.capacity);
          }
        }

        const quantity = Number(raw.quantity ?? 0);
        const unitPrice = roundMoney(Number(raw.unitPrice ?? 0));
        const totalPrice = roundMoney(
          Number(raw.subTotal ?? raw.totalPrice ?? quantity * unitPrice),
        );

        return {
          id: itemDoc.id,
          productName: productName || idProduct || "Produit",
          capacity: capacity || "—",
          unit: String(raw.unit ?? "bottle"),
          quantity,
          unitPrice,
          totalPrice,
        };
      }),
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          idSale: doc.id,
          idWarehouse: String(data.idWarehouse ?? ""),
          idClient,
          clientName,
          clientPhone,
          createdAt: serializeDate(data.createdAt),
          totalAmount,
          paidAmount,
          remainingAmount,
          paymentStatus,
          items,
        },
      },
      { status: 200 },
    );
  } catch (error: any) {
    console.error("Erreur GET /api/sales/[idSale] :", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error?.message ||
          "Erreur serveur lors de la récupération de la vente.",
      },
      { status: 500 },
    );
  }
}
