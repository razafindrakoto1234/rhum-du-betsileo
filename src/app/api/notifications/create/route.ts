import { verifyAdminRequest } from "@/lib/auth/verify-admin";
import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { NotificationData } from "@/types/notifications";
import { NextResponse } from "next/server";

// Durée maximale d'exécution autorisée pour la route (en secondes)
export const maxDuration = 60;

/**
 * POST /api/notifications/create
 * Crée une notification dans la collection `notifications` avec `isReadWeb: false`.
 */
export async function POST(request: Request) {
  try {
    // 1. Vérification des droits administrateur via le token Bearer
    const authResult = await verifyAdminRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Extraction et nettoyage des champs du corps de la requête
    const {
      user,
      title,
      message,
      type,
      isRead = false,
      isReadWeb = false,
      skipDuplicateUnread = true,
    } = await request.json();

    const cleanUser = String(user || "").trim();
    const cleanTitle = String(title || "").trim();
    const cleanMessage = String(message || "").trim();
    const cleanType = String(type || "INFO").trim();

    // 3. Validations obligatoires
    if (!cleanUser) {
      return NextResponse.json(
        { error: "L'identifiant utilisateur (`user`) est obligatoire." },
        { status: 400 },
      );
    }

    if (!cleanTitle || !cleanMessage) {
      return NextResponse.json(
        { error: "Le titre et le message sont obligatoires." },
        { status: 400 },
      );
    }

    // 4. Évite uniquement de recréer une notification non lue strictement identique
    if (skipDuplicateUnread) {
      const unreadSnap = await adminDb
        .collection("notifications")
        .where("user", "==", cleanUser)
        .where("isRead", "==", false)
        .get();

      const alreadyExists = unreadSnap.docs.some((docSnap) => {
        const d = docSnap.data();
        return (
          String(d.title || "").trim() === cleanTitle &&
          String(d.message || "").trim() === cleanMessage
        );
      });

      if (alreadyExists) {
        return NextResponse.json({
          success: true,
          skipped: true,
          message: "Notification non lue identique déjà existante.",
        });
      }
    }

    // 5. Création et enregistrement du document dans `notifications` avec `isReadWeb: false`
    const notifRef = adminDb.collection("notifications").doc();
    const nowIso = new Date().toISOString();

    const notificationDoc: NotificationData = {
      idNotification: notifRef.id,
      title: cleanTitle,
      message: cleanMessage,
      type: cleanType,
      isRead: Boolean(isRead),
      isReadWeb: Boolean(isReadWeb),
      createdAt: nowIso,
      user: cleanUser,
    };

    await notifRef.set(notificationDoc);

    // 6. Réponse JSON normalisée
    return NextResponse.json({
      success: true,
      skipped: false,
      message: "Notification créée avec succès.",
      data: notificationDoc,
    });
  } catch (error: any) {
    console.error("Erreur API POST /api/notifications/create:", error);

    return NextResponse.json(
      {
        error:
          error.message ||
          "Erreur interne lors de la création de la notification.",
      },
      { status: 500 },
    );
  }
}
