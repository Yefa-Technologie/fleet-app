import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import * as LocalAuthentication from "expo-local-authentication";

const hash = (value) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value);
export const normalizePhone = (phone) => phone.trim().replace(/[\s().-]/g, "").replace(/^00/, "+");
const deviceKey = async (apiUrl, identifier) => "fleet-device-" + await hash(apiUrl + "|" + identifier);
export const getDeviceCredential = async (apiUrl, identifier) => SecureStore.getItemAsync(await deviceKey(apiUrl, identifier));
export const setDeviceCredential = async (apiUrl, identifier, secret) => SecureStore.setItemAsync(await deviceKey(apiUrl, identifier), secret);


const biometricKey = async (apiUrl, accountId) => "fleet-biometric-" + await hash(apiUrl + "|" + accountId);
const biometricOptions = { requireAuthentication: true, authenticationPrompt: "Vérifier l’empreinte FleetEnergy" };
export const readBiometricCredential = async (apiUrl, id) => SecureStore.getItemAsync(await biometricKey(apiUrl, id), biometricOptions);
export const saveBiometricCredential = async (apiUrl, id, credential) => SecureStore.setItemAsync(await biometricKey(apiUrl, id), credential, biometricOptions);
export const clearBiometricCredential = async (apiUrl, id) => SecureStore.deleteItemAsync(await biometricKey(apiUrl, id), biometricOptions);
export const newBiometricCredential = async () => Array.from(await Crypto.getRandomBytesAsync(32), byte => byte.toString(16).padStart(2, "0")).join("");

const sessionKey = "fleet-mobile-session";
const lockKey = "fleet-mobile-lock";
export const readSessionSecret = async () => JSON.parse(await SecureStore.getItemAsync(sessionKey));
export const saveSessionSecret = (session) => session
  ? SecureStore.setItemAsync(sessionKey, JSON.stringify({ token: session.token, key: session.key }))
  : SecureStore.deleteItemAsync(sessionKey);

export const readLocalLock = async () => JSON.parse(await SecureStore.getItemAsync(lockKey));
const writeLock = (lock) => SecureStore.setItemAsync(lockKey, JSON.stringify(lock));
export const clearLocalLock = () => SecureStore.deleteItemAsync(lockKey);

export async function checkBiometrics() {
  const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
  if (!types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT) || !(await LocalAuthentication.isEnrolledAsync())) {
    throw new Error("Configure une empreinte dans les paramètres du téléphone.");
  }
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: "Déverrouiller FleetEnergy", disableDeviceFallback: true, biometricsSecurityLevel: "strong",
  });
  if (!result.success) throw new Error("L’empreinte n’a pas été validée.");
}

export async function enableLocalLock(mode, pin) {
  if (mode === "pin") {
    if (!/^\d{4,8}$/.test(pin)) throw new Error("Choisis un PIN local de 4 à 8 chiffres.");
    const salt = Crypto.randomUUID();
    const lock = { mode, salt, pinHash: await hash(salt + pin), tries: 0 };
    await writeLock(lock);
    return lock;
  }
  await checkBiometrics();
  const lock = { mode: "fingerprint" };
  await writeLock(lock);
  return lock;
}

export async function unlockDevice(lock, pin) {
  if (lock.mode === "fingerprint") { await checkBiometrics(); return true; }
  if (lock.tries >= 5) return false;
  if (await hash(lock.salt + pin) !== lock.pinHash) {
    lock.tries += 1;
    await writeLock(lock);
    return false;
  }
  lock.tries = 0;
  await writeLock(lock);
  return true;
}
