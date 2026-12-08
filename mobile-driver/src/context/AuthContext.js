import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { DEFAULT_SERVER, getServerApiUrl, normalizeLocalApiUrl } from "../config";
import { authApi, setApiConnection } from "../services/api";
import { clearLocalLock, enableLocalLock, getDeviceCredential, normalizePhone, readLocalLock, readSessionSecret, saveSessionSecret, setDeviceCredential, unlockDevice } from "../services/deviceSecurity";

const CONNECTION_KEY = "@driver_connection";
const DEFAULT_CONNECTION = { server: DEFAULT_SERVER, session: null };
const AUTO_REFRESH_INTERVAL_MS = 30 * 1000;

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
  const pendingWrite = useRef(Promise.resolve());
  const { server, session } = connection;
  const { token = null, user = null } = session || {};
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [localLock, setLocalLock] = useState(null);
  const [locked, setLocked] = useState(false);
  const [refreshTick, setRefreshTick] = useState(Date.now());
  const appStateRef = useRef(AppState.currentState);
  const refreshInProgressRef = useRef(false);
  const lastAutoRefreshRef = useRef(Date.now());

  const applyConnection = (next) => {
    connectionRef.current = next;
    setApiConnection(getServerApiUrl(next.server), next.session?.token);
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
          setLocked(Boolean(sessionMatches && protection));
          applyConnection({
            server: restoredServer,
            session: sessionMatches ? { ...previous, token: protectedSession.token, user: normalizeMobileUser(previous.user) } : null,
          });
          if (previous?.token) {
            await AsyncStorage.setItem(CONNECTION_KEY, JSON.stringify({ server: restoredServer, session: null }));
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

  const login = async (number, password, pairingCode, useLicense) => {
    setError("");
    const origin = connectionRef.current;
    const apiUrl = getServerApiUrl(origin.server);
    const digits = number.replace(/[\s().-]/g, "").replace(/^00/, "+");
    const phone = /^0\d{9}$/.test(digits) ? "+225" + digits : digits;
    const licenseNo = number.trim().toUpperCase();
    const identifier = useLicense ? { licenseNo } : { phone };
    const deviceKey = useLicense ? "license:" + licenseNo : phone;
    const credential = pairingCode || await getDeviceCredential(apiUrl, deviceKey);
    if (!credential) throw new Error("Associe d’abord ce téléphone avec le QR code fourni depuis Association mobile sur FleetEnergy web.");
    if (connectionRef.current !== origin) throw new Error("Le serveur a changé. Reconnectez-vous.");
    const response = await authApi.login(identifier, password, credential, Boolean(pairingCode));
    const nextToken = response?.data?.token;
    const nextUser = response?.data?.user;

    if (!nextToken || !nextUser) {
      throw new Error("Réponse de connexion invalide.");
    }

    if (!hasAllowedRole(nextUser)) {
      throw new Error("Cet accès mobile ne donne pas accès à l’application mobile.");
    }
    const mobileUser = normalizeMobileUser(nextUser);
    const deviceSecret = response.data.deviceSecret || credential;
    if (nextUser.phone) await setDeviceCredential(apiUrl, nextUser.phone, deviceSecret);
    if (nextUser.licenseNo) await setDeviceCredential(apiUrl, "license:" + nextUser.licenseNo, deviceSecret);

    const saved = await updateConnection((current) => current === origin
      ? { ...current, session: { apiUrl, key: randomUUID(), token: nextToken, user: mobileUser } }
      : current);
    if (!saved) throw new Error("Le serveur a changé. Reconnectez-vous.");
    setLocked(false);
  };

  const logout = async () => {
    await updateConnection((current) => current.session ? { ...current, session: null } : current);
    setLocked(false);
  };

  const configureLock = async (mode, pin) => {
    if (mode === "off") {
      await clearLocalLock();
      setLocalLock(null);
    } else setLocalLock(await enableLocalLock(mode, pin));
  };

  const unlock = async (pin) => {
    if (!localLock) return true;
    const accepted = await unlockDevice(localLock, pin);
    if (accepted) setLocked(false);
    if (!accepted && localLock.tries >= 5) await logout();
    return accepted;
  };

  useEffect(() => {
    if (!localLock || !token) return undefined;
    const subscription = AppState.addEventListener("change", state => {
      if (state === "background") setLocked(true);
    });
    return () => subscription.remove();
  }, [localLock, token]);

  const changeServer = async (mode, address) => {
    const localApiUrl = mode === "local" ? normalizeLocalApiUrl(address) : undefined;
    const changed = await updateConnection((current) => {
      const nextServer = { mode, localApiUrl: localApiUrl ?? current.server.localApiUrl };
      if (nextServer.mode === current.server.mode && nextServer.localApiUrl === current.server.localApiUrl) return current;
      return { server: nextServer, session: null };
    });
    if (changed) setError("");
    return changed;
  };

  const refreshMe = async () => {
    const origin = connectionRef.current;
    if (!origin.session) return null;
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
    return saved && allowed ? me : null;
  };

  useEffect(() => {
    if (!token) return undefined;

    const autoRefresh = async () => {
      if (appStateRef.current !== "active") return;
      if (refreshInProgressRef.current) return;

      refreshInProgressRef.current = true;
      try {
        setRefreshTick(Date.now());
        lastAutoRefreshRef.current = Date.now();
        await refreshMe();
      } catch {
        // Pas de connexion ou API indisponible : on ignore et retente au prochain cycle
      } finally {
        refreshInProgressRef.current = false;
      }
    };

    const subscription = AppState.addEventListener("change", (nextState) => {
      appStateRef.current = nextState;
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
  }, [token]);

  const value = useMemo(
    () => ({
      token,
      user,
      loading,
      error,
      setError,
      isAuthenticated: !!token && !!user,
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
      logout,
      refreshMe,
      refreshTick,
    }),
    [token, user, server, loading, locked, localLock, error, refreshTick]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};
