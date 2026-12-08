import React, { createContext, useContext, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "./AuthContext";
import { mobileApi } from "../services/api";

const AlertsContext = createContext(null);

export function AlertsProvider({ children }) {
  const { apiUrl, user, isAuthenticated, locked, refreshTick } = useAuth();
  const key = user && isAuthenticated ? "fleet-alerts:" + apiUrl + ":" + user.id : null;
  const [state, setState] = useState(null);
  useEffect(() => {
    if (!key || locked) return undefined;
    let active = true;
    Promise.all([mobileApi.alerts(), AsyncStorage.getItem(key)]).then(([{ data }, stored]) => {
      const seen = JSON.parse(stored) || [];
      if (active) setState({ key, alerts: Array.isArray(data) ? data : [], seen });
    }).catch(() => {
      if (active) setState(previous => previous?.key === key ? previous : { key, alerts: [], seen: [], error: true });
    });
    return () => { active = false; };
  }, [key, locked, refreshTick]);

  const visible = state?.key === key ? state : null;
  const alerts = visible?.alerts || [];
  const unseen = alerts.filter(item => !visible.seen.includes(item.id)).length;
  const markRead = async () => {
    if (!visible) return;
    const seen = alerts.map(item => item.id);
    await AsyncStorage.setItem(key, JSON.stringify(seen));
    setState(current => current?.key === key ? { ...current, seen } : current);
  };
  return <AlertsContext.Provider value={{ alerts, unseen, markRead, error: visible?.error }}>{children}</AlertsContext.Provider>;
}

export const useAlerts = () => useContext(AlertsContext);
