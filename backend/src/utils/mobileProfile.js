import { prisma } from "../prisma.js";

export function mobileProfile(access) {
  const driver = access.driverUser;
  return {
    id: access.id,
    name: driver?.name ?? access.name,
    phone: access.phone,
    licenseNo: access.licenseNo,
    role: access.role,
    roles: [],
    allRoles: [access.role],
    assignedVehicleId: driver ? driver.assignedVehicleId : access.assignedVehicleId,
    assignedStationId: access.assignedStationId,
    assignedStationIds: access.assignedStationId ? [access.assignedStationId] : [],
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

export function activeMobileDriver(access) {
  if (!access.driverUserId) return true;
  const driver = access.driverUser;
  return driver?.isActive && (driver.role === "DRIVER" || driver.roles.includes("DRIVER"));
}
