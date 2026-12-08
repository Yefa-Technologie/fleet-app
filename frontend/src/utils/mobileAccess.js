export function canPairMobile(user) {
  return [user?.role, ...(user?.roles || [])]
    .some(role => ["DRIVER", "STATION_MANAGER", "FLEET_MANAGER", "SUPER_ADMIN"].includes(role));
}
