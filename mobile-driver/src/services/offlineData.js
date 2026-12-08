import AsyncStorage from "@react-native-async-storage/async-storage";

const maxAge = 7 * 24 * 60 * 60 * 1000;
const listeners = new Set();
let offline = false;

export function setOffline(value) {
  if (offline === value) return;
  offline = value;
  listeners.forEach(listener => listener());
}

export const isOffline = () => offline;
export const subscribeOffline = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const isNetworkError = (error) => !error?.response &&
  ["ERR_NETWORK", "ECONNABORTED", "ETIMEDOUT", "ERR_OFFLINE"].includes(error?.code);

const cacheKey = (scope, path) => "fleet-cache:" + encodeURIComponent(scope) + ":" + encodeURIComponent(path);

export async function saveCachedRead(scope, path, data) {
  if (!scope) return;
  const value = JSON.stringify({ data, savedAt: Date.now() });
  if (value.length < 1_000_000) await AsyncStorage.setItem(cacheKey(scope, path), value);
}

export async function readCached(scope, path) {
  if (!scope) return null;
  const cached = JSON.parse(await AsyncStorage.getItem(cacheKey(scope, path)));
  return cached && Date.now() - cached.savedAt <= maxAge ? cached : null;
}
