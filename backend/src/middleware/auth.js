import jwt from "jsonwebtoken";
import { prisma } from "../prisma.js";
import { extractAssignedStationIds } from "../utils/userScope.js";
import { getRolePermission, isDeveloperAccount } from "../services/role-permissions.js";

import { activeMobileDriver, mobileProfile } from "../utils/mobileProfile.js";

const mobileReadPaths = new Set([
  "/api/auth/me", "/api/mobile/fleet", "/api/mobile/alerts",
  "/api/company-settings", "/api/company-settings/fuel-prices",
  "/api/dashboard", "/api/vehicles", "/api/insurance", "/api/inspections", "/api/maintenance",
  "/api/fuel/dispenses", "/api/fuel/dispenses/station-context", "/api/fuel/dispenses/vehicles-catalog",
]);

async function authorizeMobile(req, res, next, payload, requiredRoles) {
  const device = await prisma.mobileDevice.findFirst({
    where: { id: payload.mobileDeviceId, accessId: payload.userId }, include: { access: { include: { driverUser: true } } },
  });
  if (!device || device.access.role === "VIEWER" || !activeMobileDriver(device.access)) return res.status(401).json({ message: "Appareil révoqué. Associez-le de nouveau." });
  const profile = mobileProfile(device.access);
  const path = (req.baseUrl + req.path).replace(/\/$/, "");
  const fleetDetails = req.baseUrl === "/api/mobile" && req.route.path === "/fleet/:id";
  const canRead = ["GET", "HEAD"].includes(req.method) && (mobileReadPaths.has(path) || fleetDetails);
  const canRecordDispense = req.method === "POST" && path === "/api/fuel/dispenses" && profile.role === "STATION_MANAGER";
  const canManageBiometrics = req.method === "PUT" && path === "/api/mobile/access/biometric";
  if ((!canRead && !canRecordDispense && !canManageBiometrics) || (requiredRoles.length && !requiredRoles.includes(profile.role))) {
    return res.status(403).json({ message: "Accès indisponible dans FleetEnergy mobile." });
  }
  req.user = { ...profile, userId: profile.id, mobileDeviceId: device.id, mobileProfile: profile };
  next();
}

export function auth(requiredRoles = []) {
  return async (req, res, next) => {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: "Missing token" });

    try {
      const jwtSecret = process.env.JWT_SECRET || "votre-secret-jwt-super-securise";
      const payload = jwt.verify(token, jwtSecret);
      if (payload.mobileDeviceId) return await authorizeMobile(req, res, next, payload, requiredRoles);
      const user = await prisma.user.findUnique({
        where: { id: payload.userId },
        select: {
          id: true,
          email: true,
          role: true,
          roles: true,
          isActive: true,
          assignedVehicleId: true,
          assignedStationId: true,
          permissions: true,
        },
      });
      if (!user || user.isActive === false) {
        return res.status(401).json({ message: "Compte inactif ou introuvable" });
      }

      const additionalRoles = Array.isArray(user.roles) ? user.roles : [];
      const allRoles = Array.from(new Set([user.role, ...additionalRoles].filter(Boolean)));

      req.user = {
        userId: user.id,
        email: user.email,
        role: user.role,
        roles: additionalRoles,
        allRoles,
        isActive: true,
        assignedVehicleId: user.assignedVehicleId || null,
        assignedStationId: user.assignedStationId || null,
        assignedStationIds: extractAssignedStationIds(user),
      };

      if (requiredRoles.length && !requiredRoles.some((r) => allRoles.includes(r))) {
        return res.status(403).json({ message: "Forbidden" });
      }
      next();
    } catch (e) {
      return res.status(401).json({ message: "Invalid token" });
    }
  };
}

export function authPermission(key) {
  return [auth(), async (req, res, next) => {
    try {
      const permission = await getRolePermission(key);
      const roles = key.startsWith("system.") ? [req.user.role] : req.user.allRoles;
      if (!(permission.allowed.includes("DEVELOPER") && isDeveloperAccount(req.user)) &&
        !roles.some(role => permission.allowed.includes(role))) {
        return res.status(403).json({ message: "Accès refusé pour ce rôle." });
      }
      next();
    } catch (error) {
      next(error);
    }
  }];
}
