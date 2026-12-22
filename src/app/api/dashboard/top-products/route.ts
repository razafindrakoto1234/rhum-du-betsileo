import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const CACHE_TTL_MS = 30_000;
const IN_QUERY_CHUNK_SIZE = 30;

export interface TopProductItem {
  productId: string;
  capacityKey: string;
  capacities: string[];
  name: string;
  capacity: string;
  shortLabel: string;
  totalQuantity: number;
  sharePercent: number;
}

export interface ProductSalesStat {
  productId: string;
  totalQuantity: number;
  salesCount: number;
  sharePercent: number;
  byCapacityKey: Record<string, number>;
}

type DocRecord = Record<string, unknown>;

type CatalogPayload = {
  products: TopProductItem[];
  totalQuantityAllProducts: number;
  totalProducts: number;
};

let cachedCatalog: CatalogPayload | null = null;
let catalogExpiresAt = 0;

function toFiniteNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.replace(/\s+/g, "").replace(",", "."));
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function readString(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function pickString(obj: DocRecord, keys: string[]): string {
  for (const key of keys) {
    const val = readString(obj[key]);
    if (val) return val;
  }
  return "";
}

function normalizeCapacityLabel(raw: string): string {
  const clean = raw.trim();
  if (!clean) return "";
  if (
    /^(bottle|bottles|bouteille|bouteilles|carton|cartons|box|pack|unit|units)$/i.test(
      clean,
    )
  ) {
    return "";
  }
  return clean.toUpperCase().replace(",", ".");
}

function normalizeCapKey(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (!clean) return "default";
  const match = /^cap[_-]?(\d+)$/.exec(clean);
  if (match) return `cap-${Number(match[1])}`;
  return clean;
}

function extractCapacities(data: DocRecord): string[] {
  const raw = data.capacities;
  const values: string[] = [];

  const pushEntry = (entry: unknown) => {
    if (typeof entry === "string") {
      const cap = normalizeCapacityLabel(entry);
      if (cap) values.push(cap);
      return;
    }
    if (entry && typeof entry === "object") {
      const cap = normalizeCapacityLabel(
        pickString(entry as DocRecord, [
          "capacity",
          "label",
          "name",
          "value",
          "volume",
          "contenance",
        ]),
      );
      if (cap) values.push(cap);
    }
  };

  if (Array.isArray(raw)) {
    for (const entry of raw) pushEntry(entry);
  } else if (raw && typeof raw === "object") {
    for (const entry of Object.values(raw as DocRecord)) pushEntry(entry);
  }

  const seen = new Map<string, string>();
  for (const cap of values) {
    const key = cap.toLowerCase();
    if (!seen.has(key)) seen.set(key, cap);
  }
  return Array.from(seen.values());
}

function parseStockIdProduct(stockId: string): {
  productId: string;
  capacityKey: string;
} | null {
  const trimmed = stockId.trim();
  const capMatch = /_(cap[_-]?\d+)$/i.exec(trimmed);
  if (!capMatch) return null;

  const withoutCap = trimmed.slice(0, capMatch.index);
  const firstUnderscore = withoutCap.indexOf("_");
  if (firstUnderscore === -1) return null;

  const productId = withoutCap.slice(firstUnderscore + 1).trim();
  if (!productId) return null;

  return {
    productId,
    capacityKey: normalizeCapKey(capMatch[1]),
  };
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export async function GET(request: Request) {
  try {
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) return authResult;

    const { searchParams } = new URL(request.url);
    const forceRefresh = searchParams.get("refresh") === "1";
    const now = Date.now();

    if (!forceRefresh && cachedCatalog && catalogExpiresAt > now) {
      return NextResponse.json(
        { success: true, data: cachedCatalog },
        { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    let snap = await adminDb
      .collection("products")
      .select("idProduct", "productId", "name", "title", "label", "capacities")
      .get();

    if (snap.empty) {
      snap = await adminDb
        .collection("Products")
        .select(
          "idProduct",
          "productId",
          "name",
          "title",
          "label",
          "capacities",
        )
        .get();
    }

    const byKey = new Map<string, TopProductItem>();

    for (const doc of snap.docs) {
      const data = (doc.data() ?? {}) as DocRecord;
      const name =
        pickString(data, ["name", "title", "label", "designation"]) ||
        "Produit";
      const capacities = extractCapacities(data);
      const productId =
        pickString(data, ["idProduct", "productId"]) || doc.id.trim();

      const dedupKey =
        name !== "Produit"
          ? `name:${name.toLowerCase()}`
          : `id:${doc.id.toLowerCase()}`;

      const existing = byKey.get(dedupKey);
      if (existing) {
        const merged = new Map<string, string>();
        for (const c of existing.capacities) merged.set(c.toLowerCase(), c);
        for (const c of capacities) merged.set(c.toLowerCase(), c);
        existing.capacities = Array.from(merged.values());
        existing.capacity = existing.capacities.join(" · ");
        existing.shortLabel = existing.capacity
          ? `${existing.name} (${existing.capacity})`
          : existing.name;
      } else {
        const capacity = capacities.join(" · ");
        byKey.set(dedupKey, {
          productId,
          capacityKey: "catalog",
          capacities,
          name,
          capacity,
          shortLabel: capacity ? `${name} (${capacity})` : name,
          totalQuantity: 0,
          sharePercent: 0,
        });
      }
    }

    const products = Array.from(byKey.values()).sort((a, b) =>
      a.name.localeCompare(b.name, "fr", { sensitivity: "base" }),
    );

    const payload: CatalogPayload = {
      products,
      totalQuantityAllProducts: 0,
      totalProducts: products.length,
    };

    if (products.length > 0) {
      cachedCatalog = payload;
      catalogExpiresAt = now + CACHE_TTL_MS;
    }

    return NextResponse.json(
      { success: true, data: payload },
      { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Erreur serveur lors de la récupération des produits.";
    console.error("Erreur API top-products (GET) :", error);
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) return authResult;

    const body = (await request.json().catch(() => ({}))) as {
      productIds?: unknown;
    };

    const productIds = Array.isArray(body.productIds)
      ? Array.from(
          new Set(body.productIds.map((id) => readString(id)).filter(Boolean)),
        )
      : [];

    if (productIds.length === 0) {
      return NextResponse.json(
        {
          success: true,
          data: { stats: {}, totalQuantityAllProducts: 0 },
        },
        { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    const productIdSet = new Set(productIds);
    const stockToProduct = new Map<
      string,
      { productId: string; capacityKey: string }
    >();

    // 1. Trouver les documents POSStocks et stocks correspondant aux productIds demandés
    const idChunks = chunkArray(productIds, IN_QUERY_CHUNK_SIZE);

    const registerStockSnap = (snap: FirebaseFirestore.QuerySnapshot) => {
      for (const doc of snap.docs) {
        const data = (doc.data() ?? {}) as DocRecord;
        const parsed = parseStockIdProduct(doc.id);
        const pid =
          pickString(data, ["idProduct", "productId", "idProduit"]) ||
          parsed?.productId ||
          "";
        if (!pid || !productIdSet.has(pid)) continue;

        const capKey = normalizeCapKey(
          pickString(data, ["idCapacity", "capacityId"]) ||
            parsed?.capacityKey ||
            "default",
        );
        stockToProduct.set(doc.id.trim(), {
          productId: pid,
          capacityKey: capKey,
        });
      }
    };

    await Promise.all(
      idChunks.flatMap((chunk) => [
        adminDb
          .collection("POSStocks")
          .where("idProduct", "in", chunk)
          .select("idProduct", "idCapacity")
          .get()
          .then(registerStockSnap),
        adminDb
          .collection("stocks")
          .where("idProduct", "in", chunk)
          .select("idProduct", "idCapacity")
          .get()
          .then(registerStockSnap),
      ]),
    );

    // 2. Récupérer les SaleItems ciblés par posStock / stock (sans toucher à Sales)
    const stockIds = Array.from(stockToProduct.keys());
    const saleItemDocs = new Map<string, DocRecord>();

    const collectSaleItems = async (
      field: "posStock" | "stock",
      ids: string[],
    ) => {
      for (const chunk of chunkArray(ids, IN_QUERY_CHUNK_SIZE)) {
        const snap = await adminDb
          .collection("SaleItems")
          .where(field, "in", chunk)
          .select(
            "quantity",
            "qty",
            "quantite",
            "posStock",
            "stock",
            "idProduct",
            "idCapacity",
          )
          .get();
        for (const doc of snap.docs) {
          saleItemDocs.set(doc.id, (doc.data() ?? {}) as DocRecord);
        }
      }
    };

    await Promise.all([
      stockIds.length > 0
        ? collectSaleItems("posStock", stockIds)
        : Promise.resolve(),
      stockIds.length > 0
        ? collectSaleItems("stock", stockIds)
        : Promise.resolve(),
    ]);

    // 3. Agréger les statistiques par productId
    const statsMap: Record<string, ProductSalesStat> = {};
    for (const pid of productIds) {
      statsMap[pid] = {
        productId: pid,
        totalQuantity: 0,
        salesCount: 0,
        sharePercent: 0,
        byCapacityKey: {},
      };
    }

    let grandTotal = 0;

    for (const data of saleItemDocs.values()) {
      const qty = toFiniteNumber(data.quantity ?? data.qty ?? data.quantite);
      if (qty <= 0) continue;

      const posStockRef = pickString(data, ["posStock", "idPOSStock"]);
      const stockRef = pickString(data, ["stock", "idStock"]);
      const stockMatch =
        (posStockRef ? stockToProduct.get(posStockRef) : undefined) ||
        (stockRef ? stockToProduct.get(stockRef) : undefined) ||
        (posStockRef ? parseStockIdProduct(posStockRef) : null) ||
        (stockRef ? parseStockIdProduct(stockRef) : null);

      const directPid = pickString(data, ["idProduct", "productId"]);
      const pid =
        stockMatch?.productId ||
        (directPid && productIdSet.has(directPid) ? directPid : "");

      if (!pid || !statsMap[pid]) continue;

      const capKey = normalizeCapKey(
        pickString(data, ["idCapacity"]) ||
          stockMatch?.capacityKey ||
          "default",
      );

      statsMap[pid].totalQuantity += qty;
      statsMap[pid].salesCount += 1;
      statsMap[pid].byCapacityKey[capKey] =
        (statsMap[pid].byCapacityKey[capKey] ?? 0) + qty;
      grandTotal += qty;
    }

    for (const pid of productIds) {
      const entry = statsMap[pid];
      entry.sharePercent =
        grandTotal > 0
          ? Number(((entry.totalQuantity / grandTotal) * 100).toFixed(1))
          : 0;
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          stats: statsMap,
          totalQuantityAllProducts: grandTotal,
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Erreur serveur lors du calcul des statistiques de vente.";
    console.error("Erreur API top-products (POST) :", error);
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    );
  }
}
