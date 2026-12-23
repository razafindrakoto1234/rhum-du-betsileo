import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { NextResponse } from "next/server";

// Force l'exécution dynamique à chaque requête (pas de mise en cache statique Next.js)
export const dynamic = "force-dynamic";

// Durée de vie du cache mémoire pour le catalogue produits (30 secondes)
const CACHE_TTL_MS = 30_000;
// Limite Firestore pour les requêtes utilisant l'opérateur "in"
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

// Cache mémoire léger côté serveur pour éviter de relire tout le catalogue en boucle
let cachedCatalog: CatalogPayload | null = null;
let catalogExpiresAt = 0;

/**
 * Convertit une valeur quelconque en nombre fini valide (0 en cas d'échec).
 */
function toFiniteNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.replace(/\s+/g, "").replace(",", "."));
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

/**
 * Convertit une valeur en chaîne nettoyée (ou chaîne vide).
 */
function readString(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

/**
 * Retourne la première valeur chaîne non vide trouvée parmi une liste de clés candidates.
 * Permet de tolérer les variations de nommage entre documents Firestore.
 */
function pickString(obj: DocRecord, keys: string[]): string {
  for (const key of keys) {
    const val = readString(obj[key]);
    if (val) return val;
  }
  return "";
}

/**
 * Normalise un libellé de capacité (ex: "75cl" -> "75CL")
 * et ignore les mots génériques d'emballage.
 */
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

/**
 * Normalise une clé technique de capacité (ex: "cap_1" -> "cap-1").
 */
function normalizeCapKey(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (!clean) return "default";
  const match = /^cap[_-]?(\d+)$/.exec(clean);
  if (match) return `cap-${Number(match[1])}`;
  return clean;
}

/**
 * Extrait et déduplique la liste des capacités d'un document produit,
 * qu'elles soient stockées sous forme de tableau ou d'objet.
 */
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

  // Déduplication insensible à la casse
  const seen = new Map<string, string>();
  for (const cap of values) {
    const key = cap.toLowerCase();
    if (!seen.has(key)) seen.set(key, cap);
  }
  return Array.from(seen.values());
}

/**
 * Tente d'extraire `productId` et `capacityKey` depuis un ID de stock composite
 * (ex: "posId_productId_cap-0"). Sert de secours si les champs ne sont pas présents.
 */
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

/**
 * Découpe un tableau en sous-tableaux de taille fixe (utile pour les filtres Firestore `in`).
 */
function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * GET /api/dashboard/top-products
 * Retourne le catalogue de base des produits (avec leurs capacités fusionnées)
 * pour initialiser le graphique avant le calcul des volumes vendus.
 */
export async function GET(request: Request) {
  try {
    // 1. Vérification des privilèges administrateur
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) return authResult;

    // 2. Retour immédiat depuis le cache mémoire si valide et non forcé
    const { searchParams } = new URL(request.url);
    const forceRefresh = searchParams.get("refresh") === "1";
    const now = Date.now();

    if (!forceRefresh && cachedCatalog && catalogExpiresAt > now) {
      return NextResponse.json(
        { success: true, data: cachedCatalog },
        { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    // 3. Lecture allégée de la collection `products` (avec repli sur `Products`)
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

    // 4. Construction et déduplication des entrées produits par nom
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
        // Fusionne les capacités si un doublon de nom existe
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

    // 5. Tri alphabétique des produits
    const products = Array.from(byKey.values()).sort((a, b) =>
      a.name.localeCompare(b.name, "fr", { sensitivity: "base" }),
    );

    const payload: CatalogPayload = {
      products,
      totalQuantityAllProducts: 0,
      totalProducts: products.length,
    };

    // 6. Mise en cache uniquement si des produits ont été trouvés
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

/**
 * POST /api/dashboard/top-products
 * Calcule les volumes vendus et parts de vente pour une liste de `productIds`,
 * en couvrant à la fois les ventes POS et les ventes effectuées depuis l'entrepôt.
 */
export async function POST(request: Request) {
  try {
    // 1. Vérification des privilèges administrateur
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) return authResult;

    // 2. Extraction et déduplication des identifiants produits reçus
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
    // Table de correspondance : ID de document de stock -> { productId, capacityKey }
    const stockToProduct = new Map<
      string,
      { productId: string; capacityKey: string }
    >();

    // 3. Recherche des documents de stock (POS et Entrepôt) associés aux produits demandés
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

        const stockEntry = { productId: pid, capacityKey: capKey };
        // Enregistre l'ID du document Firestore
        stockToProduct.set(doc.id.trim(), stockEntry);

        // Enregistre aussi l'ID interne s'il diffère de doc.id
        const internalId = pickString(data, [
          "idStock",
          "idPOSStock",
          "idWarehouseStock",
        ]);
        if (internalId) {
          stockToProduct.set(internalId, stockEntry);
        }
      }
    };

    // Exécute une requête sur une collection de stocks sans faire échouer toute la route si elle n'existe pas
    const safeQueryStocks = async (
      collectionName: string,
      field: "idProduct" | "productId",
      chunk: string[],
    ) => {
      try {
        const snap = await adminDb
          .collection(collectionName)
          .where(field, "in", chunk)
          .select(
            "idProduct",
            "productId",
            "idCapacity",
            "capacityId",
            "idStock",
            "idPOSStock",
            "idWarehouseStock",
          )
          .get();
        registerStockSnap(snap);
      } catch {
        // Collection absente ou champ non indexé : ignoré silencieusement
      }
    };

    await Promise.all(
      idChunks.flatMap((chunk) => [
        safeQueryStocks("POSStocks", "idProduct", chunk),
        safeQueryStocks("stocks", "idProduct", chunk),
        safeQueryStocks("warehouseStocks", "idProduct", chunk),
        safeQueryStocks("POSStocks", "productId", chunk),
        safeQueryStocks("stocks", "productId", chunk),
        safeQueryStocks("warehouseStocks", "productId", chunk),
      ]),
    );

    // 4. Collecte des `SaleItems` via les références de stock ET via `idProduct`/`productId` direct
    // Utilise une Map indexée par doc.id pour éviter de compter deux fois la même ligne de vente
    const stockIds = Array.from(stockToProduct.keys());
    const saleItemDocs = new Map<string, DocRecord>();

    const collectSaleItemsByRef = async (
      field: "posStock" | "stock" | "idWarehouseStock" | "warehouseStock",
      ids: string[],
    ) => {
      for (const chunk of chunkArray(ids, IN_QUERY_CHUNK_SIZE)) {
        try {
          const snap = await adminDb
            .collection("SaleItems")
            .where(field, "in", chunk)
            .select(
              "quantity",
              "qty",
              "quantite",
              "posStock",
              "stock",
              "idWarehouseStock",
              "warehouseStock",
              "idProduct",
              "productId",
              "idCapacity",
            )
            .get();
          for (const doc of snap.docs) {
            saleItemDocs.set(doc.id, (doc.data() ?? {}) as DocRecord);
          }
        } catch {
          // Champ absent dans certains documents
        }
      }
    };

    // Repli direct par produit pour capturer les ventes entrepôt sans champ `posStock`/`stock`
    const collectSaleItemsByProduct = async (
      field: "idProduct" | "productId",
      ids: string[],
    ) => {
      for (const chunk of chunkArray(ids, IN_QUERY_CHUNK_SIZE)) {
        try {
          const snap = await adminDb
            .collection("SaleItems")
            .where(field, "in", chunk)
            .select(
              "quantity",
              "qty",
              "quantite",
              "posStock",
              "stock",
              "idWarehouseStock",
              "warehouseStock",
              "idProduct",
              "productId",
              "idCapacity",
            )
            .get();
          for (const doc of snap.docs) {
            if (!saleItemDocs.has(doc.id)) {
              saleItemDocs.set(doc.id, (doc.data() ?? {}) as DocRecord);
            }
          }
        } catch {
          // Champ absent dans certains documents
        }
      }
    };

    await Promise.all([
      ...(stockIds.length > 0
        ? [
            collectSaleItemsByRef("posStock", stockIds),
            collectSaleItemsByRef("stock", stockIds),
            collectSaleItemsByRef("idWarehouseStock", stockIds),
            collectSaleItemsByRef("warehouseStock", stockIds),
          ]
        : []),
      collectSaleItemsByProduct("idProduct", productIds),
      collectSaleItemsByProduct("productId", productIds),
    ]);

    // 5. Initialisation de la map des statistiques pour chaque produit demandé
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

    // 6. Agrégation des quantités vendues par produit et par capacité
    let grandTotal = 0;

    for (const data of saleItemDocs.values()) {
      const qty = toFiniteNumber(data.quantity ?? data.qty ?? data.quantite);
      if (qty <= 0) continue;

      // Résolution du produit via la référence stock (POS ou entrepôt) ou directement via idProduct
      const stockRef = pickString(data, [
        "posStock",
        "idPOSStock",
        "stock",
        "idStock",
        "idWarehouseStock",
        "warehouseStock",
      ]);

      const stockMatch =
        (stockRef ? stockToProduct.get(stockRef) : undefined) ||
        (stockRef ? parseStockIdProduct(stockRef) : null);

      const directPid = pickString(data, ["idProduct", "productId"]);
      const pid =
        stockMatch?.productId && productIdSet.has(stockMatch.productId)
          ? stockMatch.productId
          : directPid && productIdSet.has(directPid)
            ? directPid
            : "";

      if (!pid || !statsMap[pid]) continue;

      // Clé de capacité associée à la ligne de vente
      const capKey = normalizeCapKey(
        pickString(data, ["idCapacity", "capacityId"]) ||
          stockMatch?.capacityKey ||
          "default",
      );

      statsMap[pid].totalQuantity += qty;
      statsMap[pid].salesCount += 1;
      statsMap[pid].byCapacityKey[capKey] =
        (statsMap[pid].byCapacityKey[capKey] ?? 0) + qty;
      grandTotal += qty;
    }

    // 7. Calcul du pourcentage de part de marché de chaque produit sur le volume total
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
