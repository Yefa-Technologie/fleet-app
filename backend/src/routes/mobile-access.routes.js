import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { activeMobileAccess, activeMobileDevice, mobileProfile, mobileProfileWithVehicle, staffMobileRole, webPasswordVersion } from "../utils/mobileProfile.js";
import { auth } from "../middleware/auth.js";
import { validMobileSettingsCode, mobileSettingsId } from "../services/mobile-settings-code.js";
import { prisma } from "../prisma.js";
import { buildToken } from "./auth.routes.js";

const router = Router();
const hashSecret = (secret) => createHash("sha256").update(secret).digest("hex");
const newSecret = () => randomBytes(32).toString("hex");
const limit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Trop de tentatives. Réessayez dans 15 minutes." },
});
const phoneNumber = z.string().max(32).transform(value => value.trim().replace(/[\s().-]/g, "").replace(/^00/, "+").replace(/^0(?=\d{9}$)/, "+2250"))
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/));
const licenseNumber = z.string().trim().min(1).max(64).regex(/^[\p{L}\p{N}][\p{L}\p{N} .\/-]*$/u).transform(value => value.toUpperCase());
const mobilePassword = z.string().regex(/^[A-Za-z0-9]{4,64}$/);
const secret = z.string().regex(/^[a-f0-9]{64}$/);
const setupSchema = z.object({
  name: z.string().trim().min(1).max(120),
  role: z.enum(["SUPER_ADMIN", "FLEET_MANAGER", "STATION_MANAGER", "DRIVER"]),
  assignedStationId: z.string().min(1).max(128).optional(),
  phone: phoneNumber.optional(),
  licenseNo: licenseNumber.optional(),
  password: mobilePassword,
});
const loginSchema = z.object({
  phone: phoneNumber.optional(), licenseNo: licenseNumber.optional(), accountId: z.string().min(1).max(128).optional(),
  password: mobilePassword, credential: secret, pairing: z.boolean(),
}).refine(({ phone, licenseNo, accountId, pairing }) => {
  if (pairing) return !accountId && !(phone && licenseNo);
  return [phone, licenseNo, accountId].filter(Boolean).length === 1;
});
const deviceLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  keyGenerator: req => hashSecret(req.body.credential),
  skip: req => !secret.safeParse(req.body?.credential).success,
  message: { message: "Trop d’essais sur cet appareil. Réessayez dans 15 minutes." },
});
const staffLoginSchema = z.object({
  phone: phoneNumber,
  password: z.string().min(1).max(512),
  credential: secret.optional(),
});

const manage = auth(["SUPER_ADMIN"]);

router.get("/devices", manage, async (req, res, next) => {
  try {
    const accesses = await prisma.mobileAccess.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true, name: true, phone: true, licenseNo: true, role: true, pairingExpiresAt: true,
        driverUser: { select: { id: true, name: true, phone: true } },
        devices: { where: { webPasswordVersion: null }, select: { id: true, createdAt: true }, orderBy: { createdAt: "asc" } },
      },
    });
    res.set("Cache-Control", "no-store").json(accesses.map(({ driverUser, ...access }) => ({
      ...access,
      userId: driverUser?.id || null,
      name: driverUser?.name || access.name,
      phone: driverUser?.phone || access.phone,
    })));
  } catch (error) { next(error); }
});

router.post("/pairing", manage, limit, async (req, res, next) => {
  const input = setupSchema.safeParse(req.body);
  if (!input.success) return res.status(400).json({ message: "Vérifiez le nom, le téléphone ou le permis, le rôle et le mot de passe mobile (4 à 64 lettres ou chiffres)." });
  const { phone, licenseNo, password, name, role, assignedStationId } = input.data;
  if (role === "DRIVER") return res.status(400).json({ message: "Créez et associez les chauffeurs depuis Utilisateurs." });
  if (!phone && !licenseNo) {
    return res.status(400).json({ message: "Indiquez un numéro de téléphone ou de permis." });
  }
  try {
    if (phone && await prisma.user.findUnique({ where: { phone }, select: { id: true } })) {
      return res.status(409).json({ message: "Ce numéro appartient à un utilisateur. Associez son appareil depuis Utilisateurs." });
    }
    if (role === "STATION_MANAGER" && (!assignedStationId || !await prisma.station.findUnique({ where: { id: assignedStationId }, select: { id: true } }))) {
      return res.status(400).json({ message: "Sélectionnez une station pour le gestionnaire." });
    }
    const code = newSecret();
    const expiresAt = new Date(Date.now() + 5 * 60_000);
    await prisma.mobileAccess.create({ data: {
      name, role, phone, licenseNo, passwordHash: await bcrypt.hash(password, 12),
      assignedStationId: role === "STATION_MANAGER" ? assignedStationId : null,
      pairingHash: hashSecret(code), pairingExpiresAt: expiresAt,
    } });
    res.set("Cache-Control", "no-store").json({ code, expiresAt, phone, licenseNo });
  } catch (error) {
    if (error.code === "P2002") return res.status(409).json({ message: "Ce numéro de téléphone ou de permis dispose déjà d’un accès mobile. Révoquez-le pour associer un nouvel appareil." });
    next(error);
  }
});

router.delete("/devices/:id", manage, limit, async (req, res, next) => {
  try {
    await prisma.$transaction(async (tx) => {
      const id = req.params.id;
      await tx.mobileAccess.deleteMany({ where: { id, driverUserId: null } });
      const linked = await tx.mobileAccess.updateMany({
        where: { id, driverUserId: { not: null } },
        data: { pairingHash: null, pairingExpiresAt: null },
      });
      if (linked.count) {
        await tx.mobileDevice.deleteMany({ where: { accessId: id, webPasswordVersion: null } });
      }
    });
    res.sendStatus(204);
  } catch (error) { next(error); }
});

router.post("/login/account", limit, deviceLimit, async (req, res, next) => {
  const input = staffLoginSchema.safeParse(req.body);
  const denied = () => res.status(401).json({ message: "Numéro ou mot de passe du compte Web incorrect." });
  if (!input.success) return denied();
  const { phone, password, credential } = input.data;
  try {
    const account = await prisma.user.findUnique({ where: { phone } });
    if (!account?.isActive || !staffMobileRole(account) || !(await bcrypt.compare(password, account.password))) return denied();
    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({ where: { id: account.id } });
      if (!current?.isActive || current.phone !== phone || current.password !== account.password) return null;
      const role = staffMobileRole(current);
      if (!role) return null;

      let access = await tx.mobileAccess.findUnique({ where: { driverUserId: current.id } });
      if (!access) {
        access = await tx.mobileAccess.create({ data: {
          driverUserId: current.id, name: current.name, role,
          passwordHash: await bcrypt.hash(newSecret(), 10),
        } });
      } else if (access.role !== role) {
        await tx.mobileDevice.deleteMany({ where: { accessId: access.id } });
        access = await tx.mobileAccess.update({
          where: { id: access.id },
          data: { role, pairingHash: null, pairingExpiresAt: null, licenseNo: null },
        });
      }

      const version = webPasswordVersion(current.password);
      const existing = credential && await tx.mobileDevice.findFirst({
        where: { accessId: access.id, secretHash: hashSecret(credential), webPasswordVersion: version },
      });
      if (existing) return { access, account: current, device: existing };
      await tx.mobileDevice.deleteMany({
        where: { accessId: access.id, webPasswordVersion: { not: null }, NOT: { webPasswordVersion: version } },
      });
      const deviceSecret = newSecret();
      const device = await tx.mobileDevice.create({
        data: { accessId: access.id, secretHash: hashSecret(deviceSecret), webPasswordVersion: version },
      });
      return { access, account: current, device, deviceSecret };
    }, { isolationLevel: "Serializable" });
    if (!result) return denied();
    const { access, account: current, device, deviceSecret } = result;
    const user = await mobileProfileWithVehicle(mobileProfile({ ...access, driverUser: current }));
    res.set("Cache-Control", "no-store").json({
      token: buildToken(access, device.id), user, webLogin: true, ...(deviceSecret ? { deviceSecret } : {}),
    });
  } catch (error) {
    if (["P2002", "P2034"].includes(error.code)) return res.status(409).json({ message: "Connexion simultanée. Réessayez." });
    next(error);
  }
});

router.post("/login", limit, deviceLimit, async (req, res, next) => {
  const input = loginSchema.safeParse(req.body);
  const denied = () => res.status(401).json({ message: "Numéro, mot de passe ou association invalide. Vérifiez le serveur sélectionné." });
  if (!input.success) return denied();
  const { phone, licenseNo, accountId, password, credential, pairing } = input.data;
  const credentialHash = hashSecret(credential);
  try {
    const access = await prisma.mobileAccess.findUnique({
      where: accountId ? { id: accountId } : phone ? { phone } : licenseNo ? { licenseNo } : { pairingHash: credentialHash },
      include: { driverUser: true },
    });
    if (!access || !activeMobileAccess(access)) return denied();
    if (pairing && (access.pairingHash !== credentialHash || !(access.pairingExpiresAt > new Date()))) return denied();
    let device = pairing ? null : await prisma.mobileDevice.findFirst({
      where: { accessId: access.id, secretHash: credentialHash, webPasswordVersion: null },
    });
    if (!pairing && !device) return denied();
    if (!(await bcrypt.compare(password, access.passwordHash))) return denied();

    const profile = await mobileProfileWithVehicle(mobileProfile(access));
    let deviceSecret;
    if (pairing) {
      deviceSecret = newSecret();
      device = await prisma.$transaction(async (tx) => {
        const consumed = await tx.mobileAccess.updateMany({
          where: { id: access.id, pairingHash: credentialHash, pairingExpiresAt: { gt: new Date() }, passwordHash: access.passwordHash },
          data: { pairingHash: null, pairingExpiresAt: null },
        });
        return consumed.count === 1
          ? tx.mobileDevice.create({ data: { accessId: access.id, secretHash: hashSecret(deviceSecret) } })
          : null;
      });
      if (!device) return denied();
    }
    res.set("Cache-Control", "no-store").json({
      token: buildToken(access, device.id),
      user: profile,
      webLogin: false,
      ...(deviceSecret ? { deviceSecret } : {}),
    });
  } catch (error) { next(error); }
});


router.put("/biometric", auth(), limit, async (req, res, next) => {
  if (!req.user.mobileDeviceId) return res.sendStatus(403);
  const input = z.object({ credential: secret.nullable(), deviceCredential: secret }).safeParse(req.body);
  if (!input.success) return res.sendStatus(400);
  try {
    const { credential, deviceCredential } = input.data;
    const updated = await prisma.mobileDevice.updateMany({
      where: { id: req.user.mobileDeviceId, accessId: req.user.userId, secretHash: hashSecret(deviceCredential) },
      data: { biometricHash: credential ? hashSecret(credential) : null },
    });
    return res.sendStatus(updated.count ? 204 : 401);
  } catch (error) { next(error); }
});

router.post("/biometric/login", limit, deviceLimit, async (req, res, next) => {
  const parsed = secret.safeParse(req.body?.credential);
  const denied = () => res.status(401).json({ message: "Connexion par empreinte indisponible. Utilisez votre mot de passe ou associez de nouveau l’appareil." });
  if (!parsed.success) return denied();
  try {
    const device = await prisma.mobileDevice.findUnique({
      where: { biometricHash: hashSecret(parsed.data) },
      include: { access: { include: { driverUser: true } } },
    });
    if (!activeMobileDevice(device)) return denied();
    const user = await mobileProfileWithVehicle(mobileProfile(device.access));
    res.set("Cache-Control", "no-store").json({ token: buildToken(device.access, device.id), user, webLogin: Boolean(device.webPasswordVersion) });
  } catch (error) { next(error); }
});

const settingsAttempts = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { message: "Trop de tentatives. Réessayez dans 15 minutes." },
});

router.post("/settings/verify", settingsAttempts, async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  const { code } = req.body || {};
  if (!validMobileSettingsCode(code)) return res.status(403).json({ message: "Mot de passe administrateur incorrect." });
  try {
    const settings = await prisma.mobileSettings.findUnique({ where: { id: mobileSettingsId } });
    if (!settings) return res.status(503).json({ message: "Le mot de passe des paramètres mobiles doit être défini dans l’administration web." });
    if (!(await bcrypt.compare(code, settings.codeHash))) {
      return res.status(403).json({ message: "Mot de passe administrateur incorrect." });
    }
    return res.sendStatus(204);
  } catch (error) { next(error); }
});

export default router;
