import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { NextResponse } from "next/server";

// Force l'exécution dynamique pour refléter l'état Firestore
export const dynamic = "force-dynamic";

// TTL du cache mémoire (30 s) et limite Firestore pour l'opérateur `in`
const CACHE_TTL_MS = 30_000;
const IN_QUERY_CHUNK_SIZE = 30;

export interface PosSaleDonutSlice {
  posId: string;
  label: string;
  salesCount: number;
  sharePercent: number;
}

export interface PosSalesDonutPayload {
  slices: PosSaleDonutSlice[];
  totalSalesCount: number;
}

type DocRecord = Record<string, unknown>;

// Cache mémoire côté serveur pour limiter les lectures Firestore
let cacheEntry: { expiresAt: number; payload: PosSalesDonutPayload } | null =
  null;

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

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export async function GET(request: Request) {
  try {
    // Vérifie l'authentification administrateur
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) return authResult;

    const { searchParams } = new URL(request.url);
    const forceRefresh = searchParams.get("refresh") === "1";
    const now = Date.now();

    // Retour depuis le cache si valide
    if (!forceRefresh && cacheEntry && cacheEntry.expiresAt > now) {
      return NextResponse.json(
        { success: true, data: cacheEntry.payload },
        { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    // 1. Récupération des points de vente (uniquement les champs de libellé)
    const posSnap = await adminDb
      .collection("pointsOfSale")
      .select("name", "title", "label", "posName")
      .get();

    const posLabels = new Map<string, string>();
    for (const doc of posSnap.docs) {
      const data = (doc.data() ?? {}) as DocRecord;
      posLabels.set(
        doc.id,
        pickString(data, ["name", "posName", "title", "label"]) || doc.id,
      );
    }

    const posIds = Array.from(posLabels.keys());
    if (posIds.length === 0) {
      const emptyPayload: PosSalesDonutPayload = {
        slices: [],
        totalSalesCount: 0,
      };
      return NextResponse.json(
        { success: true, data: emptyPayload },
        { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    // 2. Initialisation des compteurs de ventes par POS (sans montant)
    const countsByPos = new Map<string, number>();
    for (const posId of posIds) {
      countsByPos.set(posId, 0);
    }

    // 3. Lecture des ventes de `Sales` rattachées à ces `idPOS` par lots de 30
    const saleDocs = new Map<string, DocRecord>();
    for (const chunk of chunkArray(posIds, IN_QUERY_CHUNK_SIZE)) {
      const snap = await adminDb
        .collection("Sales")
        .where("idPOS", "in", chunk)
        .select("idPOS")
        .get();
      for (const doc of snap.docs) {
        saleDocs.set(doc.id, (doc.data() ?? {}) as DocRecord);
      }
    }

    // 4. Agrégation du nombre de ventes par POS
    let totalSalesCount = 0;

    for (const data of saleDocs.values()) {
      const idPOS = pickString(data, ["idPOS", "posId"]);
      if (!countsByPos.has(idPOS)) continue;

      countsByPos.set(idPOS, (countsByPos.get(idPOS) ?? 0) + 1);
      totalSalesCount += 1;
    }

    // 5. Construction des parts triées par nombre de ventes décroissant
    const slices: PosSaleDonutSlice[] = posIds
      .map((posId) => {
        const salesCount = countsByPos.get(posId) ?? 0;
        return {
          posId,
          label: posLabels.get(posId) || posId,
          salesCount,
          sharePercent:
            totalSalesCount > 0
              ? Number(((salesCount / totalSalesCount) * 100).toFixed(1))
              : 0,
        };
      })
      .sort((a, b) => b.salesCount - a.salesCount);

    const payload: PosSalesDonutPayload = {
      slices,
      totalSalesCount,
    };

    cacheEntry = { expiresAt: now + CACHE_TTL_MS, payload };

    return NextResponse.json(
      { success: true, data: payload },
      { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Erreur serveur lors du calcul des ventes par POS.";
    console.error("Erreur API pos-sales-donut :", error);
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    );
  }
}
