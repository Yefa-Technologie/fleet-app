ALTER TABLE "MobileAccess" ALTER COLUMN "phone" DROP NOT NULL, ADD COLUMN "licenseNo" TEXT;
CREATE UNIQUE INDEX "MobileAccess_licenseNo_key" ON "MobileAccess"("licenseNo");
ALTER TABLE "MobileAccess" ADD CONSTRAINT "MobileAccess_identifier_check" CHECK ("phone" IS NOT NULL OR "licenseNo" IS NOT NULL);
