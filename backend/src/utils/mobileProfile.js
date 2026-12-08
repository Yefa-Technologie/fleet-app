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
