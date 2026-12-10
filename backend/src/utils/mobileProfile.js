import { createHash } from "node:crypto";
import { prisma } from "../prisma.js";
import { asStationPermissions, extractAssignedStationIds } from "./userScope.js";

export const mobileRoles = ["SUPER_ADMIN", "FLEET_MANAGER", "STATION_MANAGER", "DRIVER"];
export const staffMobileRoles = ["SUPER_ADMIN", "FLEET_MANAGER", "STATION_MANAGER"];
export const staffMobileRole = (user) => [user.role, ...(user.roles || [])].find((role) => staffMobileRoles.includes(role));
export const mobileRoleForUser = (user) => staffMobileRole(user) ||
  [user.role, ...(user.roles || [])].find((role) => role === "DRIVER");
export const webPasswordVersion = (passwordHash) => createHash("sha256").update(passwordHash).digest("hex");

export function mobileProfile(access) {
  const account = access.driverUser;
  const assignedStationIds = access.role === "STATION_MANAGER"
    ? account ? extractAssignedStationIds(account) : [access.assignedStationId].filter(Boolean)
    : [];
  return {
    id: access.id,
    name: account?.name ?? access.name,
    phone: account?.phone || access.phone,
    licenseNo: access.licenseNo,
    role: access.role,
    roles: [],
    allRoles: [access.role],
    assignedVehicleId: account ? account.assignedVehicleId : access.assignedVehicleId,
    assignedStationId: account?.assignedStationId || assignedStationIds[0] || null,
    assignedStationIds,
    permissions: asStationPermissions(assignedStationIds),
  };
}

export async function mobileProfileWithVehicle(profile) {
  const assignedVehicle = profile.assignedVehicleId
    ? await prisma.vehicle.findUnique({
      where: { id: profile.assignedVehicleId },
      select: { id: true, plate: true, odometerKm: true },
    })
    : null;
  return { ...profile, assignedVehicle };
}

export function activeMobileAccess(access) {
  if (!mobileRoles.includes(access.role)) return false;
  if (!access.driverUserId) return true;
  const account = access.driverUser;
  return Boolean(account?.isActive && [account.role, ...(account.roles || [])].includes(access.role));
}

export function activeMobileDevice(device) {
  if (!device || !activeMobileAccess(device.access)) return false;
  if (!device.webPasswordVersion) return true;
  const account = device.access.driverUser;
  return Boolean(account?.phone && staffMobileRole(account) === device.access.role &&
    webPasswordVersion(account.password) === device.webPasswordVersion);
}
