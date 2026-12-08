BEGIN;
ALTER TABLE "User" ALTER COLUMN "email" DROP NOT NULL, ADD COLUMN "phone" TEXT;
ALTER TABLE "MobileAccess" ADD COLUMN "driverUserId" TEXT;
CREATE UNIQUE INDEX "MobileAccess_driverUserId_key" ON "MobileAccess"("driverUserId");
ALTER TABLE "MobileAccess" ADD CONSTRAINT "MobileAccess_driverUserId_fkey"
  FOREIGN KEY ("driverUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Link existing mobile access only when the permit identifies exactly one driver.
WITH matches AS (
  SELECT a."id" AS "accessId", min(u."id") AS "userId", count(*) AS "total"
  FROM "MobileAccess" a JOIN "User" u ON upper(trim(u."licenseNo")) = a."licenseNo"
  WHERE a."role" = 'DRIVER' AND (u."role" = 'DRIVER' OR 'DRIVER' = ANY(u."roles"))
  GROUP BY a."id"
)
UPDATE "MobileAccess" a SET "driverUserId" = m."userId"
FROM matches m WHERE a."id" = m."accessId" AND m."total" = 1;
UPDATE "User" u SET "phone" = a."phone"
FROM "MobileAccess" a WHERE a."driverUserId" = u."id";
COMMIT;
