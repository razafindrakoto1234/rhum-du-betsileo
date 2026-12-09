import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";

export const maxDuration = 60;

const DEFAULT_PAGE_SIZE = 10;

/**
 * Convertit une date Firestore (Timestamp, Date, string ou number) en millisecondes
 * pour le tri chronologique du plus récent au plus ancien.
 */
function toMillis(value: any): number {
  if (!value) return 0;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.seconds === "number") return value.seconds * 1000;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

/**
 * Extrait un identifiant propre depuis une valeur (string, objet ou DocumentReference).
 */
function extractId(val: any): string {
  if (!val) return "";
  if (typeof val === "string") return val.trim();
  if (typeof val === "object") {
    if (typeof val.id === "string") return val.id.trim();
    if (typeof val.idProduct === "string") return val.idProduct.trim();
    if (typeof val.idCapacity === "string") return val.idCapacity.trim();
  }
  return String(val).trim();
}

/**
 * GET /api/stockTransfers/list?page=1&limit=10&search=&pos=
 * Récupère les transferts (`stockTransfers`) paginés (10 par défaut)
 * avec leurs lignes (`transfersItem`) et les libellés résolus (POS, entrepôt, produit, capacité).
 */
export async function GET(request: Request) {
  try {
    // Vérification de l'authentification admin côté serveur
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const { searchParams } = new URL(request.url);
    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    const limit = Math.min(
      50,
      Math.max(1, Number(searchParams.get("limit")) || DEFAULT_PAGE_SIZE),
    );
    const search = (searchParams.get("search") || "").trim().toLowerCase();
    const posFilter = (searchParams.get("pos") || "").trim();

    // 1. Récupère les transferts (`stockTransfers`)
    const transfersQuery = posFilter
      ? adminDb
          .collection("stockTransfers")
          .where("pointsOfSale", "==", posFilter)
      : adminDb.collection("stockTransfers");

    const transfersSnap = await transfersQuery.get();

    // 2. Charge les référentiels utiles (POS, entrepôts, produits, et éventuellement capacités globales)
    const [posSnap, warehousesSnap, productsSnap] = await Promise.all([
      adminDb.collection("pointsOfSale").get(),
      adminDb.collection("warehouses").get(),
      adminDb.collection("products").get(),
    ]);

    const globalCapacityMap = new Map<string, string>();
    try {
      const capCollectionSnap = await adminDb.collection("capacities").get();
      capCollectionSnap.forEach((doc) => {
        const d = doc.data() || {};
        const label = String(
          d.capacity || d.label || d.name || d.volume || doc.id,
        );
        globalCapacityMap.set(doc.id, label);
        if (d.idCapacity) globalCapacityMap.set(String(d.idCapacity), label);
        if (d.id) globalCapacityMap.set(String(d.id), label);
      });
    } catch {
      // Ignore si la collection `capacities` n'existe pas
    }

    const posMap = new Map<string, string>();
    posSnap.forEach((doc) => {
      const d = doc.data() || {};
      const name = String(d.name || doc.id);
      posMap.set(doc.id, name);
      if (d.idPOS) posMap.set(String(d.idPOS), name);
      if (d.id) posMap.set(String(d.id), name);
    });

    const warehouseMap = new Map<string, string>();
    warehousesSnap.forEach((doc) => {
      const d = doc.data() || {};
      const name = String(d.name || doc.id);
      warehouseMap.set(doc.id, name);
      if (d.idWarehouse) warehouseMap.set(String(d.idWarehouse), name);
      if (d.id) warehouseMap.set(String(d.id), name);
    });

    const productMap = new Map<
      string,
      { name: string; capacities: Map<string, string> }
    >();

    productsSnap.forEach((doc) => {
      const d = doc.data() || {};
      const prodName = String(
        d.name || d.productName || d.title || d.idProduct || doc.id,
      );
      const capMap = new Map<string, string>();

      const rawCapacities = Array.isArray(d.capacities)
        ? d.capacities
        : Array.isArray(d.capacityList)
          ? d.capacityList
          : [];

      for (const cap of rawCapacities) {
        if (!cap) continue;
        if (typeof cap === "string") {
          capMap.set(cap, cap);
        } else {
          const capId = extractId(cap.idCapacity || cap.id);
          const capLabel = String(
            cap.capacity || cap.label || cap.name || cap.volume || capId,
          );
          if (capId) capMap.set(capId, capLabel);
          if (cap.capacity) capMap.set(String(cap.capacity), capLabel);
        }
      }

      const productEntry = { name: prodName, capacities: capMap };

      productMap.set(doc.id, productEntry);
      if (d.idProduct) productMap.set(String(d.idProduct), productEntry);
      if (d.id) productMap.set(String(d.id), productEntry);
    });

    // 3. Récupère toutes les lignes (`transfersItem`) et les regroupe par transfert
    const itemsSnap = await adminDb.collection("transfersItem").get();
    const itemsByTransfer = new Map<string, any[]>();

    itemsSnap.forEach((doc) => {
      const d = doc.data() || {};
      const transferId = extractId(
        d.transfers || d.idTransfers || d.transferId,
      );
      if (!transferId) return;

      const rawProductId = extractId(d.idProduct || d.product || d.productId);
      const rawCapacityId = extractId(
        d.idCapacity || d.capacity || d.capacityId,
      );
      const rawWarehouseId = extractId(
        d.warehouse || d.idWarehouse || d.warehouseId,
      );

      const prodInfo = productMap.get(rawProductId);

      const productName =
        prodInfo?.name || String(d.productName || "") || rawProductId || "—";

      const capacityLabel =
        (rawCapacityId && prodInfo?.capacities.get(rawCapacityId)) ||
        (rawCapacityId && globalCapacityMap.get(rawCapacityId)) ||
        String(d.capacityLabel || "") ||
        rawCapacityId ||
        "—";

      const warehouseName =
        warehouseMap.get(rawWarehouseId) ||
        String(d.warehouseName || "") ||
        rawWarehouseId ||
        "—";

      const enrichedItem = {
        idTransferItem: String(d.idTransferItem || doc.id),
        transfers: transferId,
        posStock: String(d.posStock || ""),
        cartonQuantity: Number(d.cartonQuantity ?? 0),
        bottleQuantity: Number(d.bottleQuantity ?? 0),
        receiveCarton: Number(d.receiveCarton ?? 0),
        receiveBottle: Number(d.receiveBottle ?? 0),
        warehouse: rawWarehouseId,
        warehouseName,
        idProduct: rawProductId,
        productName,
        idCapacity: rawCapacityId,
        capacityLabel,
        createdAt: d.createdAt ?? null,
      };

      const currentList = itemsByTransfer.get(transferId) || [];
      currentList.push(enrichedItem);
      itemsByTransfer.set(transferId, currentList);
    });

    // 4. Construit la liste enrichie des transferts
    let allTransfers = transfersSnap.docs.map((doc) => {
      const d = doc.data() || {};
      const idTransfers = String(d.idTransfers || doc.id);
      const posId = extractId(d.pointsOfSale || d.pos || d.posId);
      const items = itemsByTransfer.get(idTransfers) || [];

      return {
        idTransfers,
        pointsOfSale: posId,
        posName: posMap.get(posId) || posId || "—",
        status: String(d.status || "PENDING"),
        createdAt: d.createdAt ?? null,
        updatedAt: d.updatedAt ?? null,
        items,
        itemsCount: items.length,
      };
    });

    allTransfers.sort(
      (a, b) =>
        toMillis(b.updatedAt || b.createdAt) -
        toMillis(a.updatedAt || a.createdAt),
    );

    if (search) {
      allTransfers = allTransfers.filter((t) => {
        const matchesHeader =
          t.idTransfers.toLowerCase().includes(search) ||
          t.posName.toLowerCase().includes(search) ||
          t.pointsOfSale.toLowerCase().includes(search) ||
          t.status.toLowerCase().includes(search);

        const matchesItems = t.items.some(
          (item: any) =>
            String(item.productName || "")
              .toLowerCase()
              .includes(search) ||
            String(item.warehouseName || "")
              .toLowerCase()
              .includes(search) ||
            String(item.capacityLabel || "")
              .toLowerCase()
              .includes(search),
        );

        return matchesHeader || matchesItems;
      });
    }

    const totalItems = allTransfers.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / limit));
    const safePage = Math.min(page, totalPages);
    const startIndex = (safePage - 1) * limit;
    const paginatedTransfers = allTransfers.slice(
      startIndex,
      startIndex + limit,
    );

    return NextResponse.json({
      success: true,
      data: paginatedTransfers,
      pagination: {
        page: safePage,
        limit,
        totalItems,
        totalPages,
        hasNextPage: safePage < totalPages,
        hasPrevPage: safePage > 1,
      },
    });
  } catch (error: any) {
    console.error("Erreur API GET /api/stockTransfers/list :", error);
    return NextResponse.json(
      {
        error:
          error?.message ||
          "Erreur interne lors de la récupération des transferts.",
      },
      { status: 500 },
    );
  }
}
