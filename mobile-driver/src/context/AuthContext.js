import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { DEFAULT_SERVER, getServerApiUrl, normalizeLocalApiUrl } from "../config";
import { isNetworkError, setOffline } from "../services/offlineData";
import { authApi, setApiConnection } from "../services/api";
import { clearBiometricCredential, clearLocalLock, enableLocalLock, getDeviceCredential, newBiometricCredential, normalizePhone, readBiometricCredential, readLocalLock, readSessionSecret, saveBiometricCredential, saveSessionSecret, setDeviceCredential, unlockDevice } from "../services/deviceSecurity";

const CONNECTION_KEY = "@driver_connection";
const DEFAULT_CONNECTION = { server: DEFAULT_SERVER, accounts: {}, session: null };
const AUTO_REFRESH_INTERVAL_MS = 30 * 1000;
const accountDeviceKey = (id, webLogin) => (webLogin ? "web-account:" : "account:") + id;
async function readAccountDevice(apiUrl, id, webLogin) {
  return await getDeviceCredential(apiUrl, accountDeviceKey(id, webLogin)) ||
    (webLogin ? await getDeviceCredential(apiUrl, accountDeviceKey(id, false)) : null);
}

const AuthContext = createContext(null);

const getAllRoles = (user) => {
  const primary = String(user?.role || "").toUpperCase();
  const extras = Array.isArray(user?.roles) ? user.roles.map((r) => String(r || "").toUpperCase()) : [];
  return Array.from(new Set([primary, ...extras].filter(Boolean)));
};

const hasDriverRole = (user) => getAllRoles(user).includes("DRIVER");
const hasStationManagerRole = (user) => getAllRoles(user).includes("STATION_MANAGER");
const supervisorRole = (user) => ["SUPER_ADMIN", "FLEET_MANAGER"].find(role => getAllRoles(user).includes(role));
const hasAllowedRole = (user) => Boolean(supervisorRole(user) || hasDriverRole(user) || hasStationManagerRole(user));

const normalizeMobileUser = (user) => {
  if (!user) return user;
  const supervisoryRole = supervisorRole(user);
  if (supervisoryRole) return { ...user, role: supervisoryRole };

  // Chauffeur : forcer role = DRIVER
  if (hasDriverRole(user)) {
    const normalizedRoles = Array.from(new Set([...(Array.isArray(user.roles) ? user.roles : []), "DRIVER"]));
    if (String(user.role || "").toUpperCase() === "DRIVER") {
      return { ...user, roles: normalizedRoles };
    }
    return { ...user, mobileOriginalRole: user.role || null, role: "DRIVER", roles: normalizedRoles };
  }

  // Gestionnaire de station : conserver le rôle tel quel
  if (hasStationManagerRole(user)) {
    const normalizedRoles = Array.from(new Set([...(Array.isArray(user.roles) ? user.roles : []), "STATION_MANAGER"]));
    return { ...user, role: "STATION_MANAGER", roles: normalizedRoles };
  }

  return user;
};

export const AuthProvider = ({ children }) => {
  const [connection, setConnection] = useState(DEFAULT_CONNECTION);
  const connectionRef = useRef(DEFAULT_CONNECTION);
  const offlineCredential = useRef(null);
  const pendingWrite = useRef(Promise.resolve());
  const { server, session, accounts } = connection;
  const rememberedAccount = accounts?.[getServerApiUrl(server)] || null;
  const { token = null, user = null } = session || {};
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [localLock, setLocalLock] = useState(null);
  const [locked, setLocked] = useState(false);
  const [refreshTick, setRefreshTick] = useState(Date.now());
  const refreshInProgressRef = useRef(false);
  const lastAutoRefreshRef = useRef(Date.now());

  const applyConnection = (next) => {
    connectionRef.current = next;
    setApiConnection(getServerApiUrl(next.server), next.session?.token, next.session?.user?.id, Boolean(next.session?.offline));
    setConnection(next);
  };

  const updateConnection = (update) => {
    const write = pendingWrite.current.then(async () => {
      const current = connectionRef.current;
      const next = update(current);
      if (next === current) return false;

      if (next.session?.token !== current.session?.token) await saveSessionSecret(next.session);
      const stored = { ...next, session: next.session ? { ...next.session, token: undefined } : null };
      await AsyncStorage.setItem(CONNECTION_KEY, JSON.stringify(stored));
      applyConnection(next);
      return true;
    });
    pendingWrite.current = write.catch(() => {});
    return write;
  };

  useEffect(() => {
    const bootstrap = async () => {
      try {
        const [connectionJson, protectedSession, protection] = await Promise.all([
          AsyncStorage.getItem(CONNECTION_KEY), readSessionSecret(), readLocalLock(),
        ]);
        const stored = JSON.parse(connectionJson);
        setLocalLock(protection);
        if (stored?.server) {
          const localApiUrl = stored.server.localApiUrl ? normalizeLocalApiUrl(stored.server.localApiUrl) : "";
          const mode = stored.server.mode === "local" && localApiUrl ? "local" : "production";
          const restoredServer = { mode, localApiUrl };
          const previous = stored.session;
          const sessionMatches = previous?.apiUrl === getServerApiUrl(restoredServer) &&
            previous.key && previous.key === protectedSession?.key && protectedSession.token && hasAllowedRole(previous.user);
          const accounts = stored.accounts || {};
          const apiUrl = getServerApiUrl(restoredServer);
          if (!accounts[apiUrl] && previous?.apiUrl === apiUrl && hasAllowedRole(previous.user)) {
            const { id, name, phone, licenseNo } = previous.user;
            const credential = (phone && await getDeviceCredential(apiUrl, phone))
              || (licenseNo && await getDeviceCredential(apiUrl, "license:" + licenseNo));
            if (credential) {
              await setDeviceCredential(apiUrl, "account:" + id, credential);
              accounts[apiUrl] = { id, name, profile: normalizeMobileUser(previous.user), biometric: false };
            }
          }
          setLocked(Boolean(sessionMatches));
          const restored = {
            server: restoredServer,
            accounts,
            session: sessionMatches ? { ...previous, token: protectedSession.token, user: normalizeMobileUser(previous.user) } : null,
          };
          applyConnection(restored);
          if (!stored.accounts || previous?.token) {
            const storedSession = restored.session ? { ...restored.session, token: undefined } : null;
            await AsyncStorage.setItem(CONNECTION_KEY, JSON.stringify({ ...restored, session: storedSession }));
          }
        }
        // Older releases used an unscoped token against a different default server.
        await AsyncStorage.multiRemove(["@driver_token", "@driver_user"]).catch(() => {});
      } catch (e) {
        setError("Impossible de restaurer la session.");
      } finally {
        setLoading(false);
      }
    };
    bootstrap();
  }, []);

  const saveAuthenticated = async (origin, response, deviceSecret) => {
    const { token: nextToken, user: nextUser } = response?.data || {};
    if (!nextToken || !nextUser || !hasAllowedRole(nextUser)) {
      throw new Error("Accès mobile invalide.");
    }
    const apiUrl = getServerApiUrl(origin.server);
    const previous = origin.accounts?.[apiUrl];
    const sameAccount = previous?.id === nextUser.id;
    const webLogin = response.data.webLogin ?? (sameAccount && Boolean(previous.webLogin));
    if (deviceSecret) await setDeviceCredential(apiUrl, accountDeviceKey(nextUser.id, webLogin), deviceSecret);
    const saved = await updateConnection(current => current === origin
      ? {
          ...current,
          accounts: {
            ...current.accounts,
            [apiUrl]: {
              id: nextUser.id, name: nextUser.name, profile: normalizeMobileUser(nextUser),
              webLogin,
              biometric: !response.data.deviceSecret && sameAccount && Boolean(previous.webLogin) === webLogin && Boolean(previous.biometric),
            },
          },
          session: { apiUrl, key: randomUUID(), token: nextToken, user: normalizeMobileUser(nextUser) },
        }
      : current);
    if (!saved) throw new Error("Le serveur a changé. Reconnectez-vous.");
    offlineCredential.current = null;
    setOffline(false);
    setLocked(AppState.currentState === "background");
  };

  const login = async (number, password, pairingCode, useLicense) => {
    setError("");
    const origin = connectionRef.current;
    const apiUrl = getServerApiUrl(origin.server);
    const known = origin.accounts?.[apiUrl];
    const digits = number == null ? "" : normalizePhone(number);
    const phone = number == null ? known?.profile?.phone : /^0\d{9}$/.test(digits) ? "+225" + digits : digits;
    const licenseNo = number?.trim().toUpperCase();
    const identifier = pairingCode ? {} : number == null ? { accountId: known?.id } : useLicense ? { licenseNo } : { phone };
    const knownLogin = number == null;
    const legacyCredential = !pairingCode && !knownLogin
      ? await getDeviceCredential(apiUrl, useLicense ? "license:" + licenseNo : phone)
      : null;
    const webLogin = !pairingCode && !useLicense && phone && (knownLogin ? known?.webLogin : !legacyCredential);
    let credential = pairingCode || legacyCredential;
    if (!pairingCode && (knownLogin || (webLogin && known?.profile?.phone === phone))) {
      credential = await readAccountDevice(apiUrl, known?.id, webLogin);
    }
    if (!credential && !webLogin) throw new Error("Le code d’association est requis pour un compte chauffeur.");
    if (connectionRef.current !== origin) throw new Error("Le serveur a changé. Reconnectez-vous.");
    let response;
    try {
      response = webLogin
        ? await authApi.loginWithWebAccount(phone, password, credential || undefined)
        : await authApi.login(identifier, password, credential, Boolean(pairingCode));
    }
    catch (error) {
      if (isNetworkError(error)) throw new Error("Connexion indisponible. Utilisez l’empreinte activée pour consulter les données mémorisées.");
      throw error;
    }
    await saveAuthenticated(origin, response, response.data.deviceSecret || credential);
    if (!pairingCode && localLock?.mode === "fingerprint" && !connectionRef.current.accounts?.[apiUrl]?.biometric) {
      await enrollBiometrics().catch(() => {});
    }
  };

  const loginWithFingerprint = async () => {
    const origin = connectionRef.current;
    const apiUrl = getServerApiUrl(origin.server);
    const account = origin.accounts?.[apiUrl];
    if (localLock?.mode !== "fingerprint" || !account?.biometric) return;
    let credential;
    try {
      credential = await readBiometricCredential(apiUrl, account.id);
    } catch {
      throw new Error("L’empreinte n’a pas été validée. Vous pouvez utiliser le mot de passe.");
    }
    if (!credential) {
      await setBiometricAvailability(apiUrl, account.id, false);
      throw new Error("Utilisez le mot de passe pour réactiver la connexion par empreinte.");
    }
    if (connectionRef.current !== origin) throw new Error("Le serveur a changé. Reconnectez-vous.");
    let response;
    try {
      response = await authApi.biometricLogin(credential);
    } catch (error) {
      if (isNetworkError(error) && connectionRef.current === origin) {
        const profile = origin.session?.user || account.profile;
        if (!profile || profile.id !== account.id || !hasAllowedRole(profile)) throw error;
        offlineCredential.current = credential;
        const saved = await updateConnection(current => current === origin
          ? { ...current, session: { apiUrl, key: randomUUID(), token: null, offline: true, user: profile } }
          : current);
        if (saved) {
          setLocked(AppState.currentState === "background");
          return;
        }
        offlineCredential.current = null;
      }
      if (error.response?.status === 401) await setBiometricAvailability(apiUrl, account.id, false);
      throw error;
    }
    if (response.data?.user?.id !== account.id) throw new Error("Association mobile invalide.");
    await saveAuthenticated(origin, response);
  };

  const setBiometricAvailability = (apiUrl, accountId, biometric) => updateConnection(current => {
    const account = current.accounts?.[apiUrl];
    return account?.id === accountId
      ? { ...current, accounts: { ...current.accounts, [apiUrl]: { ...account, biometric } } }
      : current;
  });

  const enrollBiometrics = async () => {
    const active = connectionRef.current.session;
    if (!active || !connectionRef.current.accounts?.[active.apiUrl]) {
      throw new Error("Reconnectez-vous par mot de passe pour activer l’empreinte.");
    }
    const deviceCredential = await readAccountDevice(active.apiUrl, active.user.id, connectionRef.current.accounts[active.apiUrl].webLogin);
    if (!deviceCredential) throw new Error("Reconnectez-vous par mot de passe pour activer l’empreinte.");
    const credential = await newBiometricCredential();
    await saveBiometricCredential(active.apiUrl, active.user.id, credential);
    try {
      if (connectionRef.current.session?.key !== active.key) throw new Error("La session a changé.");
      await authApi.setBiometric(credential, active.token, deviceCredential);
    } catch (error) {
      await clearBiometricCredential(active.apiUrl, active.user.id).catch(() => {});
      throw error;
    }
    await setBiometricAvailability(active.apiUrl, active.user.id, true);
  };

  const disableBiometrics = async () => {
    const active = connectionRef.current.session;
    if (!active) return;
    const account = connectionRef.current.accounts?.[active.apiUrl];
    if (!account?.biometric) return;
    const deviceCredential = await readAccountDevice(active.apiUrl, active.user.id, account.webLogin);
    if (!deviceCredential) throw new Error("Reconnectez-vous par mot de passe pour modifier l’empreinte.");
    await authApi.setBiometric(null, active.token, deviceCredential);
    await setBiometricAvailability(active.apiUrl, active.user.id, false);
    await clearBiometricCredential(active.apiUrl, active.user.id);
  };

  const logout = async () => {
    offlineCredential.current = null;
    await updateConnection((current) => current.session ? { ...current, session: null } : current);
    setLocked(false);
  };

  const configureLock = async (mode, pin) => {
    if (mode !== "fingerprint") await disableBiometrics();
    if (mode === "off") {
      await clearLocalLock();
      setLocalLock(null);
      return;
    }
    setLocalLock(await enableLocalLock(mode, pin));
    if (mode === "fingerprint") await enrollBiometrics();
  };

  const unlock = async (pin) => {
    if (!localLock) return false;
    const accepted = await unlockDevice(localLock, pin);
    if (accepted) {
      const current = connectionRef.current;
      const known = current.accounts?.[getServerApiUrl(current.server)];
      if (localLock.mode === "fingerprint" && known && !known.biometric) await enrollBiometrics().catch(() => {});
      setLocked(AppState.currentState === "background");
    }
    if (!accepted && localLock.tries >= 5) await logout();
    return accepted;
  };

  useEffect(() => {
    if (!session?.key) return undefined;
    const subscription = AppState.addEventListener("change", state => {
      if (state !== "active") {
        offlineCredential.current = null;
        setLocked(true);
      }
    });
    if (AppState.currentState === "background") setLocked(true);
    return () => subscription.remove();
  }, [session?.key]);

  const changeServer = async (mode, address) => {
    const localApiUrl = mode === "local" ? normalizeLocalApiUrl(address) : undefined;
    const changed = await updateConnection((current) => {
      const nextServer = { mode, localApiUrl: localApiUrl ?? current.server.localApiUrl };
      if (nextServer.mode === current.server.mode && nextServer.localApiUrl === current.server.localApiUrl) return current;
      return { ...current, server: nextServer, session: null };
    });
    if (changed) { offlineCredential.current = null; setError(""); }
    return changed;
  };

  const refreshMe = async () => {
    const origin = connectionRef.current;
    if (!origin.session?.token) return null;
    let response;
    try {
      response = await authApi.me();
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        await updateConnection(current => current === origin ? { ...current, session: null } : current);
        setLocked(false);
        return null;
      }
      throw requestError;
    }
    const me = response?.data?.user;
    if (!me) return null;

    const allowed = hasAllowedRole(me);
    const saved = await updateConnection((current) => current === origin
      ? { ...current, session: allowed ? { ...current.session, user: normalizeMobileUser(me) } : null }
      : current);
    if (saved && allowed) setOffline(false);
    return saved && allowed ? me : null;
  };

  useEffect(() => {
    if (!token || locked) return undefined;

    const autoRefresh = async () => {
      if (AppState.currentState !== "active") return;
      if (refreshInProgressRef.current) return;

      refreshInProgressRef.current = true;
      try {
        setRefreshTick(Date.now());
        lastAutoRefreshRef.current = Date.now();
        await refreshMe();
      } catch (error) {
        if (isNetworkError(error)) setOffline(true);
      } finally {
        refreshInProgressRef.current = false;
      }
    };

    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        const elapsed = Date.now() - lastAutoRefreshRef.current;
        if (elapsed >= AUTO_REFRESH_INTERVAL_MS) {
          autoRefresh();
        }
      }
    });

    const timer = setInterval(autoRefresh, AUTO_REFRESH_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [token, locked]);

  useEffect(() => {
    if (!session?.offline || locked) return undefined;
    let checking = false;
    const retry = async () => {
      const origin = connectionRef.current;
      const credential = offlineCredential.current;
      if (checking || !origin.session?.offline || !credential || AppState.currentState !== "active") return;
      checking = true;
      try {
        const response = await authApi.biometricLogin(credential);
        if (offlineCredential.current === credential && response.data?.user?.id === origin.session.user.id) {
          await saveAuthenticated(origin, response);
        }
      } catch (error) {
        if (error.response?.status === 401 && connectionRef.current === origin) {
          await setBiometricAvailability(origin.session.apiUrl, origin.session.user.id, false);
          await logout();
          setError("L’association mobile n’est plus valide.");
        }
      } finally { checking = false; }
    };
    const timer = setInterval(retry, AUTO_REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [session?.key, session?.offline, locked]);

  const value = useMemo(
    () => ({
      token,
      user,
      loading,
      error,
      setError,
      isAuthenticated: Boolean(user && (token || session?.offline)),
      isDriver: user?.role === "DRIVER",
      isStationManager: user?.role === "STATION_MANAGER",
      isSupervisor: Boolean(supervisorRole(user)),
      locked,
      localLockMode: localLock?.mode,
      configureLock,
      unlock,
      server,
      apiUrl: getServerApiUrl(server),
      changeServer,
      login,
      loginWithFingerprint,
      rememberedAccount,
      logout,
      refreshMe,
      refreshTick,
    }),
    [token, session?.offline, user, server, loading, locked, localLock, rememberedAccount, error, refreshTick]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};
