import { adminDb } from "@/lib/firebase/firebaseAdmin";
import { NextRequest } from "next/server";

/**
 * Route GET en Server-Sent Events (SSE) qui diffuse en temps réel
 * les documents `warehouseStock` correspondant à l'entrepôt et au produit ciblés.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const idWarehouse = searchParams.get("idWarehouse");
  const idProduct = searchParams.get("idProduct");
  const idCapacity = searchParams.get("idCapacity");

  if (!idWarehouse || !idProduct) {
    return new Response(
      JSON.stringify({
        success: false,
        message: "Paramètres obligatoires manquants (idWarehouse, idProduct).",
      }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );
  }

  const encoder = new TextEncoder();

  // Construction de la requête Firestore Admin
  let queryRef: FirebaseFirestore.Query = adminDb
    .collection("warehouseStock")
    .where("idWarehouse", "==", idWarehouse)
    .where("idProduct", "==", idProduct);

  if (idCapacity) {
    queryRef = queryRef.where("idCapacity", "==", idCapacity);
  }

  const stream = new ReadableStream({
    start(controller) {
      // Démarre l'écoute temps réel côté serveur
      const unsubscribe = queryRef.onSnapshot(
        (snapshot) => {
          const stocks = snapshot.docs.map((doc) => ({
            idStock: doc.data().idStock || doc.id,
            ...doc.data(),
          }));

          // Envoie les données formatées au client SSE
          const eventChunk = `data: ${JSON.stringify({ success: true, data: stocks })}\n\n`;
          controller.enqueue(encoder.encode(eventChunk));
        },
        (error) => {
          const errChunk = `data: ${JSON.stringify({ success: false, error: error.message })}\n\n`;
          controller.enqueue(encoder.encode(errChunk));
          controller.close();
        },
      );

      // Ferme l'écoute Firestore si le client coupe la connexion
      req.signal.addEventListener("abort", () => {
        unsubscribe();
        controller.close();
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
