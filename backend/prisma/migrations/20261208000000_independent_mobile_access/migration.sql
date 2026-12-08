BEGIN;
ALTER TABLE "MobileAccess" DROP CONSTRAINT "MobileAccess_userId_fkey";
ALTER TABLE "MobileAccess" RENAME COLUMN "userId" TO "id";
ALTER TABLE "MobileDevice" RENAME COLUMN "userId" TO "accessId";
ALTER TABLE "MobileDevice" RENAME CONSTRAINT "MobileDevice_userId_fkey" TO "MobileDevice_accessId_fkey";
ALTER INDEX "MobileDevice_userId_idx" RENAME TO "MobileDevice_accessId_idx";

ALTER TABLE "MobileAccess" ADD COLUMN "name" TEXT, ADD COLUMN "role" "UserRole",
  ADD COLUMN "assignedVehicleId" TEXT, ADD COLUMN "assignedStationId" TEXT;
UPDATE "MobileAccess" AS a SET "name" = u."name",
  "role" = CASE WHEN NOT u."isActive" THEN 'VIEWER'::"UserRole"
                WHEN u."role" = 'SUPER_ADMIN' OR 'SUPER_ADMIN' = ANY(u."roles") THEN 'SUPER_ADMIN'::"UserRole"
                WHEN u."role" = 'FLEET_MANAGER' OR 'FLEET_MANAGER' = ANY(u."roles") THEN 'FLEET_MANAGER'::"UserRole"
                WHEN u."role" = 'STATION_MANAGER' OR 'STATION_MANAGER' = ANY(u."roles") THEN 'STATION_MANAGER'::"UserRole"
                WHEN u."role" = 'DRIVER' OR 'DRIVER' = ANY(u."roles") THEN 'DRIVER'::"UserRole"
                ELSE 'VIEWER'::"UserRole" END,
  "assignedVehicleId" = u."assignedVehicleId", "assignedStationId" = u."assignedStationId",
  "pairingHash" = NULL, "pairingExpiresAt" = NULL
FROM "User" AS u WHERE a."id" = u."id";
ALTER TABLE "MobileAccess" ALTER COLUMN "name" SET NOT NULL, ALTER COLUMN "role" SET NOT NULL;
COMMIT;
