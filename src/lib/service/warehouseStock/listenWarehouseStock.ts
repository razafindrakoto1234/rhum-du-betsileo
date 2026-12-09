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
}

export function listenWarehouseStock(
  payload: ListenWarehouseStockPayload,
  onData: (stocks: WarehouseStockData[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { idWarehouse, idProduct, idCapacity } = payload;

  if (!idWarehouse || !idProduct) {
    onData([]);
    return () => {};
  }

  const constraints = [
    where("idWarehouse", "==", idWarehouse),
    where("idProduct", "==", idProduct),
  ];

  if (idCapacity) {
    constraints.push(where("idCapacity", "==", idCapacity));
  }

  const q = query(collection(db, "stocks"), ...constraints);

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

      onData(stocks);
    },
    (error) => {
      console.error("Erreur écoute stocks entrepôt :", error);
      onError?.(error);
    },
  );
}
