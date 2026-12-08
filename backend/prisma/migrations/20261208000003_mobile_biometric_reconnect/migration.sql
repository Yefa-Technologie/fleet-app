ALTER TABLE "MobileDevice" ADD COLUMN "biometricHash" TEXT;
CREATE UNIQUE INDEX "MobileDevice_biometricHash_key" ON "MobileDevice"("biometricHash");
