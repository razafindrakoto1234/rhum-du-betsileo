import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { NotificationData, NotificationType } from "@/types/notifications";
import { NextResponse } from "next/server";

export const maxDuration = 60;

// Type par défaut filtré si aucun paramètre `types` ou `type` n'est passé
const DEFAULT_TYPES: NotificationType[] = ["RESTOCK"];

/**
 * Convertit un Timestamp Firestore, un objet { seconds } ou une date en millisecondes
 * pour permettre le tri chronologique décroissant.
 */
function toMillis(value: unknown): number {
  if (!value) return 0;
  const v = value as {
    toMillis?: () => number;
    seconds?: number;
    _seconds?: number;
  };
  if (typeof v.toMillis === "function") return v.toMillis();
  if (typeof v.seconds === "number") return v.seconds * 1000;
  if (typeof v._seconds === "number") return v._seconds * 1000;
  const parsed = new Date(String(value)).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export async function GET(request: Request) {
  try {
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const { searchParams } = new URL(request.url);
    const rawTypes = (
      searchParams.get("types") ||
      searchParams.get("type") ||
      ""
    ).trim();

    // Retire TRANSFER de cette route dédiée aux demandes de réapprovisionnement
    const targetTypes = (
      rawTypes
        ? rawTypes
            .split(",")
            .map((t) => t.trim().toUpperCase())
            .filter(Boolean)
        : DEFAULT_TYPES
    ).filter((t) => t !== "TRANSFER");

    const effectiveTypes = targetTypes.length > 0 ? targetTypes : DEFAULT_TYPES;

    const [notifSnap, usersSnap, posSnap] = await Promise.all([
      adminDb.collection("notifications").get(),
      adminDb.collection("users").get(),
      adminDb.collection("pointsOfSale").get(),
    ]);

    const usersMap = new Map<string, { name: string; photo: string }>();
    usersSnap.docs.forEach((d) => {
      const u = d.data();
      const entry = {
        name: String(
          u.name || u.fullName || u.displayName || u.mail || "Utilisateur",
        ).trim(),
        photo: String(
          u.photoURL || u.photoUrl || u.photo || u.avatar || "",
        ).trim(),
      };
      usersMap.set(d.id, entry);
      if (u.uid) usersMap.set(String(u.uid).trim(), entry);
      if (u.idUser) usersMap.set(String(u.idUser).trim(), entry);
    });

    const posNameById = new Map<string, string>();
    posSnap.docs.forEach((d) => {
      const p = d.data();
      const idPOS = String(p.idPOS || d.id).trim();
      const name = String(p.name || p.posName || p.title || "").trim();
      posNameById.set(d.id, name);
      if (idPOS !== d.id) {
        posNameById.set(idPOS, name);
      }
    });

    const data = notifSnap.docs
      .map((doc) => {
        const d = doc.data();
        const uid = String(d.user || d.userId || "").trim();
        const pos = String(
          d.pos ||
            d.posId ||
            d.idPOS ||
            d.pointsOfSale ||
            d.pointOfSaleId ||
            "",
        ).trim();
        const posName = String(
          d.posName || d.pointOfSaleName || posNameById.get(pos) || "",
        ).trim();

        const userInfo = usersMap.get(uid) || {
          name: posName || "Utilisateur",
          photo: "",
        };

        const statusOrType = String(d.type || d.status || "INFO")
          .trim()
          .toUpperCase();

        return {
          idNotification: String(d.idNotification || doc.id),
          title: String(d.title || ""),
          message: String(d.message || ""),
          type: statusOrType as NotificationType | string,
          isRead: Boolean(d.isRead),
          createdAt: d.createdAt ?? null,
          user: uid,
          pos,
          userName: userInfo.name,
          userPhoto: userInfo.photo,
          posName,
        } as NotificationData & {
          userName: string;
          userPhoto: string;
          posName: string;
        };
      })
      .filter((item) =>
        effectiveTypes.includes(String(item.type).toUpperCase()),
      )
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

    const unreadCount = data.filter((item) => !item.isRead).length;

    return NextResponse.json({
      success: true,
      count: data.length,
      unreadCount,
      data,
    });
  } catch (error: any) {
    console.error(
      "Erreur API GET /api/notifications/get-request-product-notifications:",
      error,
    );
    return NextResponse.json(
      { error: error.message || "Erreur interne serveur." },
      { status: 500 },
    );
  }
}
