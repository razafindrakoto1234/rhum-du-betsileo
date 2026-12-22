import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { NextResponse } from "next/server";

// Force l'exécution dynamique pour refléter l'état Firestore
export const dynamic = "force-dynamic";

// Cache mémoire court (30 s) pour limiter les lectures de `Sales`
const CACHE_TTL_MS = 30_000;

export interface MonthSalesPoint {
  month: number; // 1 à 12
  label: string; // Jan, Fév, ...
  salesCount: number;
}

export interface SalesByMonthPayload {
  availableYears: number[];
  selectedYear: number | null;
  months: MonthSalesPoint[];
  totalSalesInYear: number;
}

type DocRecord = Record<string, unknown>;

const MONTH_LABELS = [
  "Jan",
  "Fév",
  "Mar",
  "Avr",
  "Mai",
  "Juin",
  "Juil",
  "Août",
  "Sep",
  "Oct",
  "Nov",
  "Déc",
];

let cacheEntry: {
  expiresAt: number;
  records: Array<{ year: number; month: number }>;
} | null = null;

// Convertit un champ Firestore `createdAt` en { year, month } (1..12)
function extractYearMonth(
  value: unknown,
): { year: number; month: number } | null {
  if (!value) return null;

  let date: Date | null = null;

  if (value instanceof Date) {
    date = value;
  } else if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.toDate === "function") {
      date = (record.toDate as () => Date)();
    } else {
      const seconds =
        typeof record.seconds === "number"
          ? record.seconds
          : typeof record._seconds === "number"
            ? record._seconds
            : null;
      if (seconds !== null) {
        date = new Date(seconds * 1000);
      }
    }
  } else if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      date = parsed;
    }
  }

  if (!date || Number.isNaN(date.getTime())) return null;

  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;

  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  return { year, month };
}

function buildPayload(
  records: Array<{ year: number; month: number }>,
  requestedYear?: number | null,
): SalesByMonthPayload {
  // Uniquement les années réellement présentes dans `Sales`, triées décroissantes
  const availableYears = Array.from(new Set(records.map((r) => r.year))).sort(
    (a, b) => b - a,
  );

  if (availableYears.length === 0) {
    return {
      availableYears: [],
      selectedYear: null,
      months: MONTH_LABELS.map((label, idx) => ({
        month: idx + 1,
        label,
        salesCount: 0,
      })),
      totalSalesInYear: 0,
    };
  }

  const selectedYear =
    requestedYear && availableYears.includes(requestedYear)
      ? requestedYear
      : availableYears[0];

  const countsByMonth = new Array<number>(12).fill(0);
  let totalSalesInYear = 0;

  for (const r of records) {
    if (r.year === selectedYear) {
      countsByMonth[r.month - 1] += 1;
      totalSalesInYear += 1;
    }
  }

  const months: MonthSalesPoint[] = MONTH_LABELS.map((label, idx) => ({
    month: idx + 1,
    label,
    salesCount: countsByMonth[idx],
  }));

  return {
    availableYears,
    selectedYear,
    months,
    totalSalesInYear,
  };
}

export async function GET(request: Request) {
  try {
    // Vérifie l'authentification administrateur
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) return authResult;

    const { searchParams } = new URL(request.url);
    const forceRefresh = searchParams.get("refresh") === "1";
    const yearParam = searchParams.get("year");
    const requestedYear =
      yearParam && /^\d{4}$/.test(yearParam) ? Number(yearParam) : null;

    const now = Date.now();

    // Charge et met en cache uniquement (year, month) extraits de `createdAt`
    let records: Array<{ year: number; month: number }>;

    if (!forceRefresh && cacheEntry && cacheEntry.expiresAt > now) {
      records = cacheEntry.records;
    } else {
      const snap = await adminDb.collection("Sales").select("createdAt").get();

      records = [];
      for (const doc of snap.docs) {
        const data = (doc.data() ?? {}) as DocRecord;
        const ym = extractYearMonth(data.createdAt);
        if (ym) records.push(ym);
      }

      cacheEntry = { expiresAt: now + CACHE_TTL_MS, records };
    }

    const payload = buildPayload(records, requestedYear);

    return NextResponse.json(
      { success: true, data: payload },
      { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Erreur serveur lors du calcul des ventes par mois.";
    console.error("Erreur API sales-by-month :", error);
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    );
  }
}
