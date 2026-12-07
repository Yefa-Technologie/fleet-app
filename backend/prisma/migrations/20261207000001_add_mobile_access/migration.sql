CREATE TABLE "MobileAccess" (
    "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "phone" TEXT NOT NULL UNIQUE,
    "passwordHash" TEXT NOT NULL,
    "pairingHash" TEXT UNIQUE,
    "pairingExpiresAt" TIMESTAMP(3)
);

CREATE TABLE "MobileDevice" (
    "id" TEXT PRIMARY KEY,
    "userId" TEXT NOT NULL REFERENCES "MobileAccess"("userId") ON DELETE CASCADE ON UPDATE CASCADE,
    "secretHash" TEXT NOT NULL UNIQUE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "MobileDevice_userId_idx" ON "MobileDevice"("userId");
