import { auth } from "@/lib/firebase/firebase";
import { ProductCapacityData } from "@/types/productCapacity";

export interface UpdateProductPayload {
  idProduct: string;
  name: string;
  description?: string;
  capacities: ProductCapacityData[];
  imageURL?: string;
}

export const updateProductSerice = async (
  payload: UpdateProductPayload,
): Promise<any> => {
  const currentUser = auth.currentUser;

  if (!currentUser) {
    throw new Error("Vous devez être connecté pour effectuer cette action.");
  }

  // Obtenir le jeton d'authentification ID valide
  const idToken = await currentUser.getIdToken();

  // Normalisation des capacités avant envoi (3 prix + idCapacity conservé)
  const normalizedCapacities: ProductCapacityData[] = payload.capacities.map(
    (cap) => ({
      ...(cap.idCapacity && { idCapacity: cap.idCapacity }),
      capacity: cap.capacity.trim(),
      price: Number(cap.price),
      wholesalePrice: Number(cap.wholesalePrice),
      retailPrice: Number(cap.retailPrice),
      status: cap.status || "AVAILABLE",
    }),
  );

  const response = await fetch("/api/product/update-product", {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      ...payload,
      capacities: normalizedCapacities,
    }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Échec de la modification du produit.");
  }

  return data.product;
};
