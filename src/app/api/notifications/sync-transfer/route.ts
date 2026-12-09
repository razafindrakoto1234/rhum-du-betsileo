import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { NotificationData, NotificationType } from "@/types/notifications";

export const maxDuration = 60;

interface SyncTransferNotificationBody {
  pos: string;
  user?: string; // optionnel : uniquement utilisé en secours si aucune notif n'existe et que le POS n'a pas de user direct
  title?: string;
  message?: string;
  type?: NotificationType; // par défaut "TRANSFER"
}

/**
 * Résout l'ID utilisateur lié au point de vente (`pos`) uniquement lorsqu'aucune
 * notification existante n'a été trouvée pour ce point de vente.
 */
async function resolveUserForPOS(
  posId: string,
  fallbackUser?: string,
): Promise<string> {
  if (fallbackUser && fallbackUser.trim()) {
    return fallbackUser.trim();
  }

  // 1. Vérifie si le document `pointsOfSale/{posId}` porte directement un champ user/idUser/userId
  const posSnap = await adminDb.collection("pointsOfSale").doc(posId).get();
  if (posSnap.exists) {
    const posData = posSnap.data() || {};
    const directUser =
      posData.user || posData.idUser || posData.userId || posData.ownerId;
    if (typeof directUser === "string" && directUser.trim()) {
      return directUser.trim();
    }
  }

  // 2. Sinon, cherche dans `users` un utilisateur rattaché à ce `pos`
  const candidateFields = ["pos", "idPOS", "posId", "pointsOfSale"];
  for (const field of candidateFields) {
    const userSnap = await adminDb
      .collection("users")
      .where(field, "==", posId)
      .limit(1)
      .get();

    if (!userSnap.empty) {
      const uDoc = userSnap.docs[0];
      const uData = uDoc.data() || {};
      return String(uData.idUser || uData.uid || uDoc.id);
    }
  }

  return "";
}

/**
 * POST /api/notifications/sync-transfer
 * - Cherche d'abord une notification existante pour `pos` (priorité à `type === "RESTOCK"`).
 * - Si trouvée : garde son `user` déjà présent dans le document, passe `type` à `"TRANSFER"` et remet `isReadWeb: false`.
 * - Sinon : cherche le `user` du point de vente et crée une nouvelle notification en `type: "TRANSFER"` avec `isReadWeb: false`.
 */
export async function POST(request: Request) {
  try {
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const body: SyncTransferNotificationBody = await request.json();
    const pos = (body.pos || "").trim();
    const targetType: NotificationType = body.type || "TRANSFER";

    if (!pos) {
      return NextResponse.json(
        { error: "L'identifiant du point de vente (`pos`) est obligatoire." },
        { status: 400 },
      );
    }

    const notificationsRef = adminDb.collection("notifications");

    // Recherche des notifications existantes liées à ce point de vente
    const posNotifSnap = await notificationsRef.where("pos", "==", pos).get();

    const resolvedTitle = body.title?.trim() || "Transfert de stock";
    const resolvedMessage =
      body.message?.trim() ||
      `Un transfert de stock a été initié pour ce point de vente.`;

    if (!posNotifSnap.empty) {
      // Priorise une notification en "RESTOCK", sinon prend la première notification du POS
      const restockDoc = posNotifSnap.docs.find(
        (d) => String(d.data()?.type || "").toUpperCase() === "RESTOCK",
      );
      const targetDoc = restockDoc || posNotifSnap.docs[0];
      const existingData = targetDoc.data() || {};

      // On conserve le `user` déjà présent dans la notification existante
      const existingUser = String(existingData.user || "");

      const updatedPayload = {
        title: resolvedTitle,
        message: resolvedMessage,
        type: targetType,
        isRead: false,
        isReadWeb: false,
        pos,
      };

      await targetDoc.ref.update(updatedPayload);

      const notification: NotificationData = {
        idNotification: String(existingData.idNotification || targetDoc.id),
        title: updatedPayload.title,
        message: updatedPayload.message,
        type: updatedPayload.type,
        isRead: updatedPayload.isRead,
        isReadWeb: updatedPayload.isReadWeb,
        createdAt: existingData.createdAt ?? null,
        user: existingUser,
        pos,
      };

      return NextResponse.json({
        success: true,
        action: "UPDATED",
        data: notification,
      });
    }

    // Aucune notification existante pour ce POS -> on cherche le user rattaché au POS
    const resolvedUser = await resolveUserForPOS(pos, body.user);

    const newDocRef = notificationsRef.doc();
    const idNotification = newDocRef.id;
    const now = new Date();

    const newNotificationDoc: NotificationData = {
      idNotification,
      title: resolvedTitle,
      message: resolvedMessage,
      type: targetType,
      isRead: false,
      isReadWeb: false,
      createdAt: now,
      user: resolvedUser,
      pos,
    };

    await newDocRef.set(newNotificationDoc);

    return NextResponse.json(
      {
        success: true,
        action: "CREATED",
        data: newNotificationDoc,
      },
      { status: 201 },
    );
  } catch (error: any) {
    console.error("Erreur API /api/notifications/sync-transfer :", error);
    return NextResponse.json(
      {
        error:
          error?.message ||
          "Erreur interne lors de la synchronisation de la notification de transfert.",
      },
      { status: 500 },
    );
  }
}
