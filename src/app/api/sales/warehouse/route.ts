import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import {
  computeTotalBottles,
  getBottlesPerCarton,
} from "@/lib/stock/bottlesPerCarton";
import type { SaleData } from "@/types/sales";
import type { SaleItemData, SaleUnitType } from "@/types/saleItems";

const SALES_COLLECTION = "Sales";
const SALE_ITEMS_COLLECTION = "SaleItems";
const CLIENTS_COLLECTION = "Clients";
const WAREHOUSES_COLLECTION = "warehouses";
const WAREHOUSE_STOCKS_COLLECTION = "stocks";

export interface WarehouseSaleItemPayload {
  warehouseStock: string;
  quantity: number;
  unitPrice: number;
  unit?: SaleUnitType;
  capacity?: string | null;
  bottlesPerCarton?: number;
}

export interface CreateWarehouseSalePayload {
  idWarehouse: string;
  idClient: string;
  paidAmount?: number | null;
  items: WarehouseSaleItemPayload[];
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function resolveCapacityFromStock(
  data: Record<string, unknown>,
  fallbackCapacity?: string | null,
  fallbackPerCarton?: number,
): { capacity: string; perCarton: number } {
  const rawCapacity =
    (typeof data.capacity === "string" && data.capacity) ||
    (typeof data.volume === "string" && data.volume) ||
    (typeof data.format === "string" && data.format) ||
    fallbackCapacity ||
    "";

  if (rawCapacity.trim()) {
    return {
      capacity: rawCapacity.trim(),
      perCarton: getBottlesPerCarton(rawCapacity),
    };
  }

  if (typeof data.bottlesPerCarton === "number" && data.bottlesPerCarton > 0) {
    return { capacity: "", perCarton: data.bottlesPerCarton };
  }

  if (typeof fallbackPerCarton === "number" && fallbackPerCarton > 0) {
    return { capacity: "", perCarton: fallbackPerCarton };
  }

  return { capacity: "", perCarton: 1 };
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

    // Validation optionnelle / nullable de paidAmount
    let hasPaidAmount = false;
    let requestedPaidAmount: number | null = null;

    if (body.paidAmount !== undefined && body.paidAmount !== null) {
      const parsedPaid = Number(body.paidAmount);
      if (!Number.isFinite(parsedPaid) || parsedPaid < 0) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Le montant payé (paidAmount) doit être supérieur ou égal à 0.",
          },
          { status: 400 },
        );
      }
      hasPaidAmount = true;
      requestedPaidAmount = roundMoney(parsedPaid);
    }

    // 3. Agrégation des lignes et déductions par warehouseStock
    const deductions = new Map<
      string,
      {
        cartonsToDeduct: number;
        bottlesToDeduct: number;
        fallbackCapacity: string | null;
        fallbackPerCarton?: number;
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
      if (unit === "carton" && !Number.isInteger(quantity)) {
        return NextResponse.json(
          {
            success: false,
            error: "La quantité en cartons doit être un nombre entier.",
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

      const subTotal = roundMoney(quantity * unitPrice);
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
        fallbackCapacity: item?.capacity ?? null,
        fallbackPerCarton: item?.bottlesPerCarton,
      };

      if (item?.capacity) {
        current.fallbackCapacity = item.capacity;
      }
      if (
        typeof item?.bottlesPerCarton === "number" &&
        item.bottlesPerCarton > 0
      ) {
        current.fallbackPerCarton = item.bottlesPerCarton;
      }

      if (unit === "carton") {
        current.cartonsToDeduct += quantity;
      } else {
        current.bottlesToDeduct += quantity;
      }

      deductions.set(warehouseStock, current);
    }

    const totalAmount = roundMoney(
      normalizedLines.reduce((sum, line) => sum + line.subTotal, 0),
    );

    if (
      hasPaidAmount &&
      requestedPaidAmount !== null &&
      requestedPaidAmount > totalAmount
    ) {
      return NextResponse.json(
        {
          success: false,
          error: `Le montant payé (${requestedPaidAmount}) ne peut pas dépasser le total de la vente (${totalAmount}).`,
        },
        { status: 400 },
      );
    }

    const paidAmount: number | null = hasPaidAmount
      ? requestedPaidAmount
      : null;
    const remainingAmount: number | null =
      paidAmount === null
        ? null
        : roundMoney(Math.max(0, totalAmount - paidAmount));

    // 4. Transaction atomique Admin Firestore
    const txResult = await adminDb.runTransaction(async (transaction) => {
      const warehouseRef = adminDb
        .collection(WAREHOUSES_COLLECTION)
        .doc(idWarehouse);
      const warehouseSnap = await transaction.get(warehouseRef);
      if (!warehouseSnap.exists) {
        throw new Error(
          `WAREHOUSE_NOT_FOUND:Entrepôt introuvable (${idWarehouse}).`,
        );
      }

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
        bottlesPerCarton: number;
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

        const currentCarton = Math.max(0, Number(data.cartonQuantity ?? 0));
        const currentBottle = Math.max(0, Number(data.bottleQuantity ?? 0));
        const { perCarton } = resolveCapacityFromStock(
          data,
          ded.fallbackCapacity,
          ded.fallbackPerCarton,
        );

        const currentTotalBottles = computeTotalBottles(
          currentCarton,
          currentBottle,
          perCarton,
        );
        const totalBottlesToDeduct = computeTotalBottles(
          ded.cartonsToDeduct,
          ded.bottlesToDeduct,
          perCarton,
        );

        if (totalBottlesToDeduct > currentTotalBottles) {
          throw new Error(
            `INSUFFICIENT_STOCK:Stock insuffisant (${currentTotalBottles} bouteille(s) dispo, ${totalBottlesToDeduct} demandée(s) — ${perCarton} bout./carton).`,
          );
        }

        if (ded.cartonsToDeduct > currentCarton) {
          throw new Error(
            `INSUFFICIENT_STOCK:Stock cartons insuffisant (${currentCarton} carton(s) dispo, ${ded.cartonsToDeduct} demandé(s)).`,
          );
        }

        let remainingCartons = currentCarton - ded.cartonsToDeduct;
        let looseBottles = currentBottle;

        if (ded.bottlesToDeduct > looseBottles) {
          const missing = ded.bottlesToDeduct - looseBottles;
          const cartonsToOpen = Math.ceil(missing / perCarton);

          if (cartonsToOpen > remainingCartons) {
            const maxAvailableBottles = computeTotalBottles(
              remainingCartons,
              looseBottles,
              perCarton,
            );
            throw new Error(
              `INSUFFICIENT_STOCK:Stock insuffisant (${maxAvailableBottles} bouteille(s) dispo après cartons, ${ded.bottlesToDeduct} demandée(s)).`,
            );
          }

          remainingCartons -= cartonsToOpen;
          looseBottles += cartonsToOpen * perCarton;
        }

        const nextBottle = looseBottles - ded.bottlesToDeduct;
        const nextTotalBottles = computeTotalBottles(
          remainingCartons,
          nextBottle,
          perCarton,
        );

        stockUpdates.push({
          ref: stockRef,
          nextCarton: remainingCartons,
          nextBottle,
          nextTotalBottles,
          bottlesPerCarton: perCarton,
        });
      }

      // Mise à jour des stocks d'entrepôt
      for (const upd of stockUpdates) {
        transaction.update(upd.ref, {
          cartonQuantity: upd.nextCarton,
          bottleQuantity: upd.nextBottle,
          totalBottles: upd.nextTotalBottles,
          bottlesPerCarton: upd.bottlesPerCarton,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      // Création de la vente dans Sales (idPOS, paidAmount, remainingAmount nullables)
      const saleRef = adminDb.collection(SALES_COLLECTION).doc();
      const saleId = saleRef.id;

      transaction.set(saleRef, {
        idSale: saleId,
        idPOS: null,
        idClient,
        idWarehouse,
        totalAmount,
        paidAmount,
        remainingAmount,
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
        paidAmount,
        remainingAmount,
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
      "WAREHOUSE_NOT_FOUND:",
      "CLIENT_NOT_FOUND:",
      "STOCK_NOT_FOUND:",
      "STOCK_MISMATCH:",
      "INSUFFICIENT_STOCK:",
      "INVALID_PAID_AMOUNT:",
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
