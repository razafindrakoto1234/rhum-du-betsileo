import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { NotificationData, NotificationType } from "@/types/notifications";
import { NextResponse } from "next/server";

// Durée maximale d'exécution autorisée pour la route (en secondes)
export const maxDuration = 60;

// Types ciblés pour les notifications de transfert (complètes, incomplètes ou en cours)
export const TRANSFER_STATUS_NOTIFICATION_TYPES: string[] = [
  "TRANSFER_COMPLETE",
  "TRANSFER_INCOMPLETE",
  "TRANSFER",
];

/**
 * Convertit un Timestamp Firestore, un objet { seconds } / { _seconds }
 * ou une date/chaîne en millisecondes pour le tri chronologique décroissant.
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

/**
 * Détermine si une notification doit être retournée côté Web.
 * On conserve les documents dont `isReadWeb` vaut `false` (et par sécurité
 * ceux où `isReadWeb` n'est pas encore défini `!== true`).
 */
function isUnreadOnWeb(data: Record<string, any> | undefined): boolean {
  if (!data) return false;
  return data.isReadWeb !== true;
}

export async function GET(request: Request) {
  try {
    // 1. Vérifie l'authentification administrateur sur la requête entrante
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Récupère les types demandés via ?types=... (ou ?type=...) si précisés
    const { searchParams } = new URL(request.url);
    const rawTypes = (
      searchParams.get("types") ||
      searchParams.get("type") ||
      ""
    ).trim();

    const requestedTypes = rawTypes
      ? rawTypes
          .split(",")
          .map((t) => t.trim().toUpperCase())
          .filter((t) => TRANSFER_STATUS_NOTIFICATION_TYPES.includes(t))
      : TRANSFER_STATUS_NOTIFICATION_TYPES;

    const targetTypes =
      requestedTypes.length > 0
        ? requestedTypes
        : TRANSFER_STATUS_NOTIFICATION_TYPES;

    // 3. Charge en parallèle les notifications, utilisateurs et points de vente
    const [notifSnap, usersSnap, posSnap] = await Promise.all([
      adminDb
        .collection("notifications")
        .where("type", "in", targetTypes)
        .get(),
      adminDb.collection("users").get(),
      adminDb.collection("pointsOfSale").get(),
    ]);

    // 4. Indexe les utilisateurs par ID document, `uid` et `idUser`
    const usersMap = new Map<string, { name: string; photo: string }>();
    usersSnap.docs.forEach((d) => {
      const u = d.data();
      const entry = {
        name: String(
          u.name ||
            u.fullName ||
            u.displayName ||
            u.mail ||
            u.email ||
            "Utilisateur",
        ).trim(),
        photo: String(
          u.photoURL || u.photoUrl || u.photo || u.avatar || "",
        ).trim(),
      };
      usersMap.set(d.id, entry);
      if (u.uid) usersMap.set(String(u.uid).trim(), entry);
      if (u.idUser) usersMap.set(String(u.idUser).trim(), entry);
    });

    // 5. Indexe les noms des points de vente par ID document et par `idPOS`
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

    // 6. Filtre sur `isReadWeb` non lu, enrichit les données et trie par date décroissante
    const data = notifSnap.docs
      .filter((doc) => isUnreadOnWeb(doc.data()))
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

        const rawType = String(d.type || "TRANSFER_COMPLETE")
          .trim()
          .toUpperCase();
        const notifType = (
          TRANSFER_STATUS_NOTIFICATION_TYPES.includes(rawType)
            ? rawType
            : "TRANSFER_COMPLETE"
        ) as NotificationType;

        // Priorité à `updatedAt` si présent, sinon `createdAt`
        const effectiveDate = d.updatedAt ?? d.createdAt ?? null;
        const isReadWeb = Boolean(d.isReadWeb);

        return {
          idNotification: String(d.idNotification || doc.id),
          title: String(d.title || "Transfert de stock"),
          message: String(d.message || ""),
          type: notifType,
          isRead: Boolean(d.isRead),
          isReadWeb,
          createdAt: effectiveDate,
          user: uid,
          pos,
          userName: userInfo.name,
          userPhoto: userInfo.photo,
          posName,
        } as NotificationData & {
          isReadWeb: boolean;
          userName: string;
          userPhoto: string;
          posName: string;
        };
      })
      .filter((item) => targetTypes.includes(String(item.type).toUpperCase()))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

    // 7. Calcule le nombre de notifications non lues côté Web
    const unreadCount = data.filter((item) => !item.isReadWeb).length;

    return NextResponse.json({
      success: true,
      count: data.length,
      unreadCount,
      data,
    });
  } catch (error: any) {
    console.error(
      "Erreur API GET /api/notifications/get-transfer-notifications:",
      error,
    );
    return NextResponse.json(
      { error: error.message || "Erreur interne serveur." },
      { status: 500 },
    );
  }
}
