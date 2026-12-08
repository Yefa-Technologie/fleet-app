import axios from "axios";
import { PRODUCTION_API_URL } from "../config";

const api = axios.create({
  baseURL: PRODUCTION_API_URL,
  timeout: 30000,
  headers: {
    "Content-Type": "application/json",
  },
});

export const setApiConnection = (baseURL, token) => {
  api.defaults.baseURL = baseURL;
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
};

export const authApi = {
  login: (identifier, password, credential, pairing) => api.post("/mobile/access/login", { ...identifier, password, credential, pairing }),
  biometricLogin: (credential) => api.post("/mobile/access/biometric/login", { credential }),
  setBiometric: (credential, token, deviceCredential) => api.put("/mobile/access/biometric", { credential, deviceCredential }, { headers: { Authorization: "Bearer " + token } }),
  me: () => api.get("/auth/me"),
};

export const mobileApi = {
  fleet: () => api.get("/mobile/fleet"),
  vehicleDetails: (id) => api.get("/mobile/fleet/" + encodeURIComponent(id)),
  alerts: () => api.get("/mobile/alerts"),
};

export const companyApi = {
  settings: () => api.get("/company-settings"),
  fuelPrices: () => api.get("/company-settings/fuel-prices"),
};

export const driverApi = {
  dashboard: () => api.get("/dashboard"),
  vehicles: () => api.get("/vehicles"),
  insurances: () => api.get("/insurance"),
  inspections: () => api.get("/inspections"),
  maintenances: () => api.get("/maintenance"),
  dispenses: () => api.get("/fuel/dispenses"),
};

export const stationApi = {
  // Contexte de la station (infos station + cuves + ravitaillements du jour)
  context: () => api.get("/fuel/dispenses/station-context"),
  // Recherche d'un véhicule par plaque
  searchVehicle: ({ plate, id, exact }) =>
    api.get("/fuel/dispenses/vehicles-catalog", { params: { q: plate, id, exact } }),
  // Enregistrer un ravitaillement
  createDispense: (data) => api.post("/fuel/dispenses", data),
};

export default api;
