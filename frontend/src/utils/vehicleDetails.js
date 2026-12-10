export const VEHICLE_TYPES = {
  CITADINE: { label: "Citadine", norm: 7 },
  BERLINE_SUV: { label: "Berline / SUV", norm: 10 },
  PICKUP_4X4: { label: "Pick-up / 4x4", norm: 12 },
  PETIT_CAMION: { label: "Petit camion 3–7 t", norm: 18 },
  POIDS_LOURD: { label: "Poids lourd 15–20 t", norm: 28 },
  GROS_PORTEUR: { label: "Gros porteur 40 t", norm: 38 },
  TRACTEUR_ROUTIER: { label: "Tracteur routier" },
  REMORQUE: { label: "Remorque", optionalFuel: true },
  SEMI_REMORQUE: { label: "Semi-remorque", optionalFuel: true },
  AUTRE: { label: "Autre" },
};

export const CATEGORY_LABELS = Object.fromEntries(
  Object.entries(VEHICLE_TYPES).map(([code, type]) => [code, type.label])
);

export const CATEGORY_NORMS = Object.fromEntries(
  Object.entries(VEHICLE_TYPES).filter(([, type]) => type.norm).map(([code, type]) => [code, type.norm])
);

export function vehicleDetails(vehicle) {
  return [
    VEHICLE_TYPES[vehicle.category]?.label || "Type non renseigné",
    vehicle.make || "Marque non renseignée",
    vehicle.model || "Modèle non renseigné",
  ].join(" · ");
}
