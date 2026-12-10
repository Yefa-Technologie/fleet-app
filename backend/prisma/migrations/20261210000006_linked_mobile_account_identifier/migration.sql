ALTER TABLE "MobileAccess" DROP CONSTRAINT "MobileAccess_identifier_check";
ALTER TABLE "MobileAccess" ADD CONSTRAINT "MobileAccess_identifier_check"
CHECK ("phone" IS NOT NULL OR "licenseNo" IS NOT NULL
  OR ("driverUserId" IS NOT NULL AND "role" IN ('SUPER_ADMIN', 'FLEET_MANAGER', 'STATION_MANAGER')));
