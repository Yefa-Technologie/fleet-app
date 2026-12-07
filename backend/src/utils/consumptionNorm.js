export const CATEGORY_NORMS = {
  CITADINE: 7,
  BERLINE_SUV: 10,
  PICKUP_4X4: 12,
  PETIT_CAMION: 18,
  POIDS_LOURD: 28,
  GROS_PORTEUR: 38,
};

export function getFallbackConsumptionNorm(value) {
  const norm = parseFloat(value);
  return Number.isFinite(norm) && norm > 0 ? norm : 12;
}

export function getVehicleConsumptionNorm(vehicle, fallback) {
  return vehicle.consumptionNormL100km ?? CATEGORY_NORMS[vehicle.category] ?? fallback;
}
