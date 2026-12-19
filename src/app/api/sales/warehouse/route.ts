import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import type { SaleData } from "@/types/sales";
import type { SaleItemData, SaleUnitType } from "@/types/saleItems";

const SALES_COLLECTION = "Sales";
const SALE_ITEMS_COLLECTION = "SaleItems";
const CLIENTS_COLLECTION = "Clients";
const WAREHOUSE_STOCKS_COLLECTION = "WarehouseStocks";

export interface WarehouseSaleItemPayload {
  warehouseStock: string;
  quantity: number;
  unitPrice: number;
  unit?: SaleUnitType;
  bottlesPerCarton?: number;
}

export interface CreateWarehouseSalePayload {
  idWarehouse: string;
  idClient: string;
  items: WarehouseSaleItemPayload[];
}

export async function POST(request: Request) {
  try {
    // 1. Vérification des droits administrateur
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Extraction et validation de base du payload
    const body = (await request
      .json()
      .catch(() => null)) as Partial<CreateWarehouseSalePayload> | null;

    if (!body) {
      return NextResponse.json(
        { success: false, error: "Corps de requête JSON invalide." },
        { status: 400 },
      );
    }

    const idWarehouse = String(body.idWarehouse ?? "").trim();
    const idClient = String(body.idClient ?? "").trim();
    const items = Array.isArray(body.items) ? body.items : [];

    if (!idWarehouse) {
      return NextResponse.json(
        { success: false, error: "L'entrepôt (idWarehouse) est obligatoire." },
        { status: 400 },
      );
    }
    if (!idClient) {
      return NextResponse.json(
        { success: false, error: "Le client (idClient) est obligatoire." },
        { status: 400 },
      );
    }
    if (items.length === 0) {
      return NextResponse.json(
        { success: false, error: "Le panier est vide." },
        { status: 400 },
      );
    }

    // 3. Agrégation des lignes et déductions par warehouseStock
    const deductions = new Map<
      string,
      {
        cartonsToDeduct: number;
        bottlesToDeduct: number;
        totalBottlesToDeduct: number;
        bottlesPerCarton: number;
      }
    >();

    const normalizedLines: {
      warehouseStock: string;
      quantity: number;
      unitPrice: number;
      unit: SaleUnitType;
      subTotal: number;
    }[] = [];

    for (const item of items) {
      const warehouseStock = String(item?.warehouseStock ?? "").trim();
      const quantity = Number(item?.quantity);
      const unitPrice = Number(item?.unitPrice);
      const unit: SaleUnitType = item?.unit === "carton" ? "carton" : "bottle";
      const perCarton =
        Number(item?.bottlesPerCarton) > 0
          ? Number(item?.bottlesPerCarton)
          : 12;

      if (!warehouseStock) {
        return NextResponse.json(
          {
            success: false,
            error: "Chaque article doit référencer un warehouseStock.",
          },
          { status: 400 },
        );
      }
      if (!Number.isFinite(quantity) || quantity <= 0) {
        return NextResponse.json(
          {
            success: false,
            error: "La quantité d'un article doit être supérieure à 0.",
          },
          { status: 400 },
        );
      }
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        return NextResponse.json(
          {
            success: false,
            error: "Le prix unitaire d'un article est invalide.",
          },
          { status: 400 },
        );
      }

      const subTotal = quantity * unitPrice;
      normalizedLines.push({
        warehouseStock,
        quantity,
        unitPrice,
        unit,
        subTotal,
      });

      const current = deductions.get(warehouseStock) ?? {
        cartonsToDeduct: 0,
        bottlesToDeduct: 0,
        totalBottlesToDeduct: 0,
        bottlesPerCarton: perCarton,
      };

      current.bottlesPerCarton = perCarton;
      if (unit === "carton") {
        current.cartonsToDeduct += quantity;
        current.totalBottlesToDeduct += quantity * perCarton;
      } else {
        current.bottlesToDeduct += quantity;
        current.totalBottlesToDeduct += quantity;
      }
      deductions.set(warehouseStock, current);
    }

    const totalAmount = normalizedLines.reduce(
      (sum, line) => sum + line.subTotal,
      0,
    );

    // 4. Transaction atomique Admin Firestore
    const txResult = await adminDb.runTransaction(async (transaction) => {
      const clientRef = adminDb.collection(CLIENTS_COLLECTION).doc(idClient);
      const clientSnap = await transaction.get(clientRef);
      if (!clientSnap.exists) {
        throw new Error(`CLIENT_NOT_FOUND:Client introuvable (${idClient}).`);
      }

      const stockUpdates: {
        ref: FirebaseFirestore.DocumentReference;
        nextCarton: number;
        nextBottle: number;
        nextTotalBottles: number;
      }[] = [];

      for (const [stockId, ded] of deductions.entries()) {
        const stockRef = adminDb
          .collection(WAREHOUSE_STOCKS_COLLECTION)
          .doc(stockId);
        const stockSnap = await transaction.get(stockRef);

        if (!stockSnap.exists) {
          throw new Error(
            `STOCK_NOT_FOUND:Stock entrepôt introuvable (${stockId}).`,
          );
        }

        const data = stockSnap.data() as Record<string, unknown>;
        const stockWarehouseId = String(data.idWarehouse ?? "").trim();
        if (stockWarehouseId && stockWarehouseId !== idWarehouse) {
          throw new Error(
            `STOCK_MISMATCH:Le stock ${stockId} n'appartient pas à l'entrepôt ${idWarehouse}.`,
          );
        }

        const currentCarton = Number(data.cartonQuantity ?? 0);
        const currentBottle = Number(data.bottleQuantity ?? 0);
        const perCarton = ded.bottlesPerCarton;
        const currentTotal =
          data.totalBottles !== undefined && data.totalBottles !== null
            ? Number(data.totalBottles)
            : currentCarton * perCarton + currentBottle;

        if (ded.cartonsToDeduct > currentCarton) {
          throw new Error(
            `INSUFFICIENT_STOCK:Stock cartons insuffisant (${currentCarton} dispo, ${ded.cartonsToDeduct} demandé).`,
          );
        }

        let remainingCartons = currentCarton - ded.cartonsToDeduct;
        let looseBottles = currentBottle;

        if (ded.bottlesToDeduct > looseBottles) {
          const missing = ded.bottlesToDeduct - looseBottles;
          const cartonsToOpen = Math.ceil(missing / perCarton);

          if (cartonsToOpen > remainingCartons) {
            const maxBottles = remainingCartons * perCarton + looseBottles;
            throw new Error(
              `INSUFFICIENT_STOCK:Stock insuffisant (${maxBottles} bouteille(s) dispo, ${ded.bottlesToDeduct} demandée(s)).`,
            );
          }

          remainingCartons -= cartonsToOpen;
          looseBottles += cartonsToOpen * perCarton;
        }

        stockUpdates.push({
          ref: stockRef,
          nextCarton: remainingCartons,
          nextBottle: looseBottles - ded.bottlesToDeduct,
          nextTotalBottles: Math.max(
            0,
            currentTotal - ded.totalBottlesToDeduct,
          ),
        });
      }

      // Mise à jour des stocks d'entrepôt
      for (const upd of stockUpdates) {
        transaction.update(upd.ref, {
          cartonQuantity: upd.nextCarton,
          bottleQuantity: upd.nextBottle,
          totalBottles: upd.nextTotalBottles,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      // Création de la vente dans Sales (idPOS nullable -> null)
      const saleRef = adminDb.collection(SALES_COLLECTION).doc();
      const saleId = saleRef.id;

      transaction.set(saleRef, {
        idSale: saleId,
        idPOS: null,
        idClient,
        idWarehouse,
        totalAmount,
        createdAt: FieldValue.serverTimestamp(),
      });

      // Création des lignes dans SaleItems (posStock nullable -> null)
      const createdItems: SaleItemData[] = normalizedLines.map((line) => {
        const itemRef = adminDb.collection(SALE_ITEMS_COLLECTION).doc();
        const idSaleItem = itemRef.id;

        transaction.set(itemRef, {
          idSaleItem,
          sale: saleId,
          posStock: null,
          warehouseStock: line.warehouseStock,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          unit: line.unit,
          subTotal: line.subTotal,
          createdAt: FieldValue.serverTimestamp(),
        });

        return {
          idSaleItem,
          sale: saleId,
          posStock: null,
          warehouseStock: line.warehouseStock,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          unit: line.unit,
          subTotal: line.subTotal,
        };
      });

      const sale: SaleData = {
        idSale: saleId,
        idPOS: null,
        idClient,
        idWarehouse,
        totalAmount,
      };

      return { sale, items: createdItems };
    });

    return NextResponse.json(
      {
        success: true,
        message: "Vente entrepôt enregistrée avec succès.",
        data: txResult,
      },
      { status: 201 },
    );
  } catch (error: any) {
    console.error("Erreur API /api/sales/warehouse :", error);

    const rawMessage = String(error?.message || "");
    const knownPrefixes = [
      "CLIENT_NOT_FOUND:",
      "STOCK_NOT_FOUND:",
      "STOCK_MISMATCH:",
      "INSUFFICIENT_STOCK:",
    ];
    const matchedPrefix = knownPrefixes.find((p) => rawMessage.startsWith(p));

    if (matchedPrefix) {
      return NextResponse.json(
        { success: false, error: rawMessage.slice(matchedPrefix.length) },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { success: false, error: error?.message || "Erreur serveur." },
      { status: 500 },
    );
  }
}
