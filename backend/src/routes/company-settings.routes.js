import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { auth, authPermission } from "../middleware/auth.js";
import { validMobileSettingsCode, mobileSettingsId } from "../services/mobile-settings-code.js";
import { prisma } from "../prisma.js";
import { fuelPricesSchema, readFuelPrices, saveFuelPrices } from "../services/fuel-prices.js";
import { isDeveloperAccount, listRolePermissions, managedRoles, saveRolePermissions } from "../services/role-permissions.js";

const router = Router();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, "../../data");
const SETTINGS_FILE = path.join(DATA_DIR, "company-settings.json");
const UPLOADS_DIR = path.resolve(__dirname, "../../uploads/company-logos");
const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ALLOWED_LOGO_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp", "gif", "bmp", "avif", "svg"]);
const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { message: "Trop de tentatives. Réessayez dans 15 minutes." },
});

const defaultSettings = {
  name: "FLEETENERGY",
  tagline: "Gestion de flotte et energie",
  logoUrl: "",
  email: "",
  phone: "",
  address: "",
  footerNote: "Tous droits reserves.",
};

const readSettings = async () => {
  try {
    const raw = await fs.readFile(SETTINGS_FILE, "utf8");
    const parsed = JSON.parse(raw || "{}");
    return { ...defaultSettings, ...(parsed || {}) };
  } catch {
    return { ...defaultSettings };
  }
};

const writeSettings = async (data) => {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(SETTINGS_FILE, JSON.stringify(data, null, 2), "utf8");
};

const parseBase64Image = (dataUrl) => {
  const match = String(dataUrl || "").match(/^data:image\/([a-zA-Z0-9.+-]+);base64,(.+)$/i);
  if (!match) return null;
  const rawExt = match[1].toLowerCase();
  const ext = rawExt === "jpeg" ? "jpg" : rawExt;
  if (!ALLOWED_LOGO_EXTENSIONS.has(ext)) return null;
  const data = Buffer.from(match[2], "base64");
  if (!data.length || data.length > MAX_LOGO_BYTES) return null;
  return { ext, data };
};

router.get("/", auth(), async (_req, res) => {
  const settings = await readSettings();
  res.json({ success: true, settings });
});

router.put("/", authPermission("system.settings"), async (req, res) => {
  const next = { ...defaultSettings, ...(req.body || {}) };
  await writeSettings(next);
  res.json({ success: true, settings: next, message: "Parametres mis a jour" });
});

router.post("/logo", authPermission("system.settings"), async (req, res) => {
  const parsed = parseBase64Image(req.body?.logoBase64);
  if (!parsed) {
    return res.status(400).json({
      success: false,
      message: "Image invalide. Formats: png, jpg, jpeg, webp, gif, bmp, avif, svg. Taille max: 2MB.",
    });
  }

  await fs.mkdir(UPLOADS_DIR, { recursive: true });
  const filename = `company-logo-${Date.now()}.${parsed.ext}`;
  const filePath = path.join(UPLOADS_DIR, filename);
  await fs.writeFile(filePath, parsed.data);

  const settings = await readSettings();
  const logoUrl = `/uploads/company-logos/${filename}`;
  const next = { ...settings, logoUrl };
  await writeSettings(next);

  return res.json({
    success: true,
    logoUrl,
    settings: next,
    message: "Logo telecharge avec succes",
  });
});

router.get("/mobile-settings-code", authPermission("system.settings"), async (_req, res, next) => {
  try {
    const settings = await prisma.mobileSettings.findUnique({ where: { id: mobileSettingsId }, select: { id: true } });
    res.set("Cache-Control", "no-store").json({ configured: Boolean(settings) });
  } catch (error) { next(error); }
});

router.put("/mobile-settings-code", authPermission("system.settings"), async (req, res, next) => {
  const { code } = req.body || {};
  if (!validMobileSettingsCode(code)) return res.status(400).json({ message: "Choisissez un mot de passe d’au moins 8 caractères (72 octets maximum)." });
  try {
    const codeHash = await bcrypt.hash(code, 12);
    await prisma.mobileSettings.upsert({
      where: { id: mobileSettingsId }, create: { id: mobileSettingsId, codeHash }, update: { codeHash },
    });
    res.set("Cache-Control", "no-store").json({ configured: true });
  } catch (error) { next(error); }
});

router.get("/fuel-prices", auth(), async (_req, res, next) => {
  try {
    res.json(await readFuelPrices());
  } catch (error) {
    next(error);
  }
});

router.put("/fuel-prices", authPermission("system.settings"), async (req, res, next) => {
  const result = fuelPricesSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ message: "Chaque prix doit être un nombre positif ou nul, ou être laissé vide." });
  }
  try {
    await saveFuelPrices(result.data);
    return res.json(result.data);
  } catch (error) {
    next(error);
  }
});

router.get("/role-permissions", authPermission("system.roles"), async (req, res, next) => {
  if (req.user.role !== "SUPER_ADMIN") return res.sendStatus(403);
  try {
    res.json({
      roles: managedRoles,
      permissions: await listRolePermissions(),
      canResetDatabase: isDeveloperAccount(req.user),
      canManageSuperAdmin: isDeveloperAccount(req.user),
    });
  } catch (error) {
    next(error);
  }
});

router.put("/role-permissions", authPermission("system.roles"), async (req, res, next) => {
  if (req.user.role !== "SUPER_ADMIN") return res.sendStatus(403);
  try {
    const { permissions, superAdminPermissions } = req.body || {};
    if (superAdminPermissions !== undefined && !isDeveloperAccount(req.user)) {
      return res.status(403).json({ message: "Seul le compte développeur peut modifier les droits du Super administrateur." });
    }
    if (!(await saveRolePermissions(permissions, superAdminPermissions))) {
      return res.status(400).json({ message: "La matrice des permissions est invalide." });
    }
    return res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.post("/reset-database", auth(["SUPER_ADMIN"]), resetLimiter, async (req, res) => {
  if (!isDeveloperAccount(req.user)) {
    return res.status(403).json({ message: "Cette opération est réservée au compte développeur." });
  }
  const { confirmation, currentPassword } = req.body || {};
  if (confirmation !== "VIDER LA BASE" || typeof currentPassword !== "string" || !currentPassword) {
    return res.status(400).json({ message: "Saisissez la phrase de confirmation et votre mot de passe actuel." });
  }

  try {
    const { userId } = req.user;
    const account = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, password: true, role: true, isActive: true },
    });
    if (!isDeveloperAccount(account) || !account.isActive) {
      return res.status(403).json({ message: "Cette opération est réservée au compte développeur." });
    }
    if (!(await bcrypt.compare(currentPassword, account.password))) {
      return res.status(403).json({ message: "Mot de passe actuel incorrect." });
    }

    const completed = await prisma.$transaction(async (tx) => {
      // Prevent concurrent writes while the related tables are cleared.
      await tx.$executeRaw`
        LOCK TABLE "User", "LoginHistory", "PasswordResetToken", "Driver", "Vehicle",
          "UserVehicleAssignment", "VehicleAssignment", "Station", "Tank", "FuelSupply",
          "FuelDispense", "Maintenance", "Insurer", "InsurancePolicy", "Inspection",
          "StockReconciliation", "StockAuditLog" IN SHARE ROW EXCLUSIVE MODE
      `;
      const verified = await tx.user.updateMany({
        where: { id: userId, password: account.password, role: "SUPER_ADMIN", isActive: true },
        data: { assignedStationId: null, assignedVehicleId: null },
      });
      if (verified.count !== 1) return false;

      await tx.loginHistory.deleteMany();
      await tx.passwordResetToken.deleteMany();
      await tx.stockAuditLog.deleteMany();
      await tx.stockReconciliation.deleteMany();
      await tx.userVehicleAssignment.deleteMany();
      await tx.vehicleAssignment.deleteMany();
      await tx.fuelDispense.deleteMany();
      await tx.fuelSupply.deleteMany();
      await tx.maintenance.deleteMany();
      await tx.insurancePolicy.deleteMany();
      await tx.inspection.deleteMany();
      await tx.mobileAccess.deleteMany();
      await tx.user.deleteMany({ where: { id: { not: userId } } });
      await tx.driver.deleteMany();
      await tx.vehicle.deleteMany();
      await tx.insurer.deleteMany();
      await tx.tank.deleteMany();
      await tx.station.deleteMany();
      return true;
    }, { timeout: 25_000 });

    if (!completed) {
      return res.status(409).json({ message: "Votre compte a changé. Reconnectez-vous et réessayez." });
    }
    return res.json({ success: true, message: "La base a été vidée. Votre compte a été conservé." });
  } catch (error) {
    console.error("Fleet database reset failed", error.code || error.name);
    return res.status(500).json({ message: "La suppression n’a pas pu être terminée." });
  }
});

export default router;
