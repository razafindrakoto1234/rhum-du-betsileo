export function getBottlesPerCarton(capacityStr?: string | null): number {
  const cap = String(capacityStr ?? "").toLowerCase();
  if (cap.includes("75") || cap.includes("75cl")) return 9;
  if (cap.includes("25") || cap.includes("25cl")) return 30;
  if (cap.includes("1l") || cap.includes("100cl")) return 6;
  return 1;
}

export function computeTotalBottles(
  cartonQuantity: number,
  bottleQuantity: number,
  bottlesPerCarton: number,
): number {
  const safeCartons = Math.max(0, Number(cartonQuantity) || 0);
  const safeBottles = Math.max(0, Number(bottleQuantity) || 0);
  const perCarton = Math.max(1, Number(bottlesPerCarton) || 1);
  return safeCartons * perCarton + safeBottles;
}
