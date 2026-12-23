import {
  collection,
  onSnapshot,
  query,
  Unsubscribe,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase/firebase";
import { WarehouseStockData } from "@/types/warehouse";

export interface ListenWarehouseStockPayload {
  idWarehouse: string;
  idProduct: string;
  idCapacity?: string;
  capacityLabel?: string; // optionnel : repli si un doc n'a pas d'idCapacity
}

function normalizeLabel(value?: string): string {
  return (value || "").trim().toLowerCase();
}

export function listenWarehouseStock(
  payload: ListenWarehouseStockPayload,
  onData: (stocks: WarehouseStockData[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { idWarehouse, idProduct, idCapacity, capacityLabel } = payload;

  if (!idWarehouse || !idProduct) {
    onData([]);
    return () => {};
  }

  // On garde uniquement les 2 filtres indexés de base pour éviter les erreurs d'index composite
  const q = query(
    collection(db, "stocks"),
    where("idWarehouse", "==", idWarehouse),
    where("idProduct", "==", idProduct),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const stocks: WarehouseStockData[] = snapshot.docs.map((doc) => {
        const raw = doc.data() as Partial<WarehouseStockData>;
        return {
          ...(raw as Omit<WarehouseStockData, "idStock">),
          idStock: raw.idStock || doc.id,
        };
      });

      // Filtrage strict par capacité si demandée (uniquement pour cet affichage/contrôle)
      const targetCapId = (idCapacity || "").trim();
      const targetLabel = normalizeLabel(capacityLabel);

      if (!targetCapId && !targetLabel) {
        onData(stocks);
        return;
      }

      const filtered = stocks.filter((item: any) => {
        const itemCapId = String(
          item.idCapacity ?? item.capacityId ?? "",
        ).trim();
        if (targetCapId && itemCapId) {
          return itemCapId === targetCapId;
        }
        if (targetLabel) {
          return normalizeLabel(item.capacity) === targetLabel;
        }
        return false;
      });

      onData(filtered);
    },
    (error) => {
      console.error("Erreur écoute stocks entrepôt :", error);
      onError?.(error);
    },
  );
}
