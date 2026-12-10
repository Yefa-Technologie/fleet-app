import axios from "axios";
import { PRODUCTION_API_URL } from "../config";
import { isNetworkError, readCached, saveCachedRead, setOffline } from "./offlineData";

const api = axios.create({
  baseURL: PRODUCTION_API_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

let cacheScope = null;
let offlineSession = false;

export const setApiConnection = (baseURL, token, accountId, offline = false) => {
  const nextScope = accountId ? baseURL + "|" + accountId : null;
  if (nextScope !== cacheScope || offline !== offlineSession) setOffline(offline);
  cacheScope = nextScope;
  offlineSession = offline;
  api.defaults.baseURL = baseURL;
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
};

const offlineError = () => Object.assign(new Error("Réseau indisponible. Ouvrez cet écran en ligne pour mémoriser ses données."), { code: "ERR_OFFLINE" });

async function readResource(path) {
  const scope = cacheScope;
  if (!offlineSession) {
    try {
      const response = await api.get(path, { timeout: 6000 });
      if (scope === cacheScope) setOffline(false);
      await saveCachedRead(scope, path, response.data).catch(() => {});
      return response;
    } catch (error) {
      if (!isNetworkError(error) || scope !== cacheScope) throw error;
      setOffline(true);
    }
  }
  const saved = await readCached(scope, path).catch(() => null);
  if (!saved || scope !== cacheScope) throw offlineError();
  return { data: saved.data, cached: true, savedAt: saved.savedAt };
}

export const verifyMobileSettingsCode = (code) => axios.post(PRODUCTION_API_URL + "/mobile/access/settings/verify", { code }, { timeout: 10000 });

export const authApi = {
  login: (identifier, password, credential, pairing) => api.post("/mobile/access/login", { ...identifier, password, credential, pairing }),
  loginWithWebAccount: (phone, password, credential) => api.post("/mobile/access/login/account", { phone, password, credential }),
  biometricLogin: (credential) => api.post("/mobile/access/biometric/login", { credential }, { timeout: 6000 }),
  setBiometric: (credential, token, deviceCredential) => api.put("/mobile/access/biometric", { credential, deviceCredential }, { headers: { Authorization: "Bearer " + token } }),
  me: () => api.get("/auth/me", { timeout: 6000 }),
};

export const mobileApi = {
  fleet: () => readResource("/mobile/fleet"),
  vehicleDetails: (id) => readResource("/mobile/fleet/" + encodeURIComponent(id)),
  alerts: () => readResource("/mobile/alerts"),
};

export const companyApi = {
  settings: () => readResource("/company-settings"),
  fuelPrices: () => readResource("/company-settings/fuel-prices"),
};

export const driverApi = {
  dashboard: () => readResource("/dashboard"),
  vehicles: () => readResource("/vehicles"),
  insurances: () => readResource("/insurance"),
  inspections: () => readResource("/inspections"),
  maintenances: () => readResource("/maintenance"),
  dispenses: () => readResource("/fuel/dispenses"),
};

const catalogue = "/fuel/dispenses/vehicles-catalog";
const normalizePlate = value => value.toUpperCase().replace(/[\s-]/g, "");

export const stationApi = {
  context: () => readResource("/fuel/dispenses/station-context"),
  catalogue: () => readResource(catalogue),
  searchVehicle: async ({ plate, id, exact }) => {
    const scope = cacheScope;
    if (!offlineSession) {
      try {
        const response = await api.get(catalogue, { params: { q: plate, id, exact }, timeout: 6000 });
        if (scope === cacheScope) setOffline(false);
        return response;
      } catch (error) {
        if (!isNetworkError(error) || scope !== cacheScope) throw error;
        setOffline(true);
      }
    }
    const cached = await readCached(scope, catalogue).catch(() => null);
    if (!cached || scope !== cacheScope) throw offlineError();
    const query = normalizePlate(plate || "");
    const vehicles = cached.data.filter(vehicle => id ? vehicle.id === id
      : exact ? normalizePlate(vehicle.plate) === query : normalizePlate(vehicle.plate).includes(query));
    return { data: vehicles, cached: true };
  },
  createDispense: (data) => {
    if (offlineSession) return Promise.reject(offlineError());
    return api.post("/fuel/dispenses", data);
  },
};

export default api;
