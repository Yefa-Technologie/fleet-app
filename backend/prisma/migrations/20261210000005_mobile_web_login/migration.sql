ALTER TABLE "MobileDevice" ADD COLUMN "webPasswordVersion" TEXT;

UPDATE "User" AS account
SET "phone" = access."phone"
FROM "MobileAccess" AS access
WHERE access."driverUserId" = account."id"
  AND account."phone" IS NULL
  AND access."phone" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "User" AS other WHERE other."phone" = access."phone");
