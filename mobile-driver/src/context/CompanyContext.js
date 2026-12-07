import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { companyApi } from "../services/api";
import { useAuth } from "./AuthContext";

const defaultCompany = {
  name: "FLEETENERGY",
  tagline: "Gestion de flotte",
  logoUrl: "",
};

const CompanyContext = createContext(null);

const resolveLogoUrl = (logoUrl, apiUrl) => {
  if (!logoUrl) return "";
  if (String(logoUrl).startsWith("http")) return logoUrl;
  const base = apiUrl.replace(/\/api$/, "");
  if (String(logoUrl).startsWith("/")) return `${base}${logoUrl}`;
  return `${base}/${String(logoUrl).replace(/^\/+/, "")}`;
};

export const CompanyProvider = ({ children }) => {
  const { isAuthenticated, token, apiUrl, refreshTick } = useAuth();
  const [branding, setBranding] = useState(null);

  useEffect(() => {
    if (!isAuthenticated) {
      setBranding(null);
      return;
    }
    let active = true;
    companyApi.settings().then(({ data }) => {
      if (!active) return;
      const settings = data?.settings || {};
      setBranding({
        token,
        apiUrl,
        company: { ...defaultCompany, ...settings, logoUrl: resolveLogoUrl(settings.logoUrl, apiUrl) },
      });
    }).catch(() => {
      if (active) setBranding(null);
    });
    return () => { active = false; };
  }, [apiUrl, token, refreshTick, isAuthenticated]);

  const company = isAuthenticated && branding?.apiUrl === apiUrl && branding.token === token
    ? branding.company
    : defaultCompany;
  const value = useMemo(
    () => ({ company }),
    [company]
  );

  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>;
};

export const useCompany = () => {
  const ctx = useContext(CompanyContext);
  if (!ctx) throw new Error("useCompany must be used within CompanyProvider");
  return ctx;
};
