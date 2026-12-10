export function normalizeSearch(value) {
  return String(value ?? "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

export function normalizePlate(value) {
  return normalizeSearch(value).replace(/[^a-z0-9]/g, "");
}
