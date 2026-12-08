import { prisma } from "../prisma.js";

export function mobileProfile(access) {
  return {
    id: access.id,
    name: access.name,
    phone: access.phone,
    licenseNo: access.licenseNo,
    role: access.role,
    roles: [],
    allRoles: [access.role],
    assignedVehicleId: access.assignedVehicleId,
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
