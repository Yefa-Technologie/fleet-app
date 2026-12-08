import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { auth } from "../middleware/auth.js";
import { prisma } from "../prisma.js";
import { buildToken, getAvatarUrlForUser, sanitizeUser } from "./auth.routes.js";

const router = Router();
const mobileRoles = ["SUPER_ADMIN", "FLEET_MANAGER", "STATION_MANAGER", "DRIVER"];
const canUseMobile = (user) => user?.isActive && mobileRoles.some(role => role === user.role || user.roles.includes(role));
const hashSecret = (secret) => createHash("sha256").update(secret).digest("hex");
const newSecret = () => randomBytes(32).toString("hex");
const limit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Trop de tentatives. Réessayez dans 15 minutes." },
});
const phoneNumber = z.string().max(32).transform(value => value.trim().replace(/[\s().-]/g, "").replace(/^00/, "+"))
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/));
const mobilePassword = z.string().regex(/^[A-Za-z0-9]{4,64}$/);
const secret = z.string().regex(/^[a-f0-9]{64}$/);
const setupSchema = z.object({ phone: phoneNumber, password: mobilePassword, webPassword: z.string().min(1).max(200) });
const loginSchema = z.object({ phone: phoneNumber, password: mobilePassword, credential: secret, pairing: z.boolean() });
const deviceLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  keyGenerator: req => hashSecret(req.body.credential),
  skip: req => !secret.safeParse(req.body?.credential).success,
  message: { message: "Trop d’essais sur cet appareil. Réessayez dans 15 minutes." },
});

router.post("/pairing", auth(), limit, async (req, res, next) => {
  if (req.user.mobileDeviceId) return res.sendStatus(403);
  const input = setupSchema.safeParse(req.body);
  if (!input.success) {
    const messages = {
      phone: "Saisis ton numéro avec son indicatif, par exemple +2250700000000.",
      password: "Le mot de passe mobile doit contenir de 4 à 64 lettres ou chiffres.",
      webPassword: "Saisis le mot de passe actuel de ton compte web.",
    };
    const field = input.error.issues[0]?.path[0];
    return res.status(400).json({ message: messages[field] || "Vérifie les champs du formulaire." });
  }
  const { phone, password, webPassword } = input.data;
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.userId } });
    if (!canUseMobile(user)) return res.status(403).json({ message: "Ton compte n’a pas accès à l’association mobile." });
    if (!(await bcrypt.compare(webPassword, user.password))) {
      return res.status(403).json({ message: "Le mot de passe web actuel est incorrect." });
    }
    const code = newSecret();
    const expiresAt = new Date(Date.now() + 5 * 60_000);
    await prisma.$transaction(async (tx) => {
      const existing = await tx.mobileAccess.findUnique({ where: { userId: user.id } });
      const unchanged = existing?.phone === phone && await bcrypt.compare(password, existing.passwordHash);
      const details = {
        phone,
        passwordHash: unchanged ? existing.passwordHash : await bcrypt.hash(password, 12),
        pairingHash: hashSecret(code),
        pairingExpiresAt: expiresAt,
      };
      await tx.mobileAccess.upsert({ where: { userId: user.id }, create: { userId: user.id, ...details }, update: details });
      if (!unchanged) await tx.mobileDevice.deleteMany({ where: { userId: user.id } });
    }, { isolationLevel: "Serializable" });
    res.set("Cache-Control", "no-store").json({ code, expiresAt });
  } catch (error) {
    if (error.code === "P2002") return res.status(409).json({ message: "Ce numéro est déjà associé à un autre compte." });
    next(error);
  }
});

router.delete("/devices", auth(), limit, async (req, res, next) => {
  if (req.user.mobileDeviceId) return res.sendStatus(403);
  try {
    await prisma.$transaction([
      prisma.mobileAccess.updateMany({ where: { userId: req.user.userId }, data: { pairingHash: null, pairingExpiresAt: null } }),
      prisma.mobileDevice.deleteMany({ where: { userId: req.user.userId } }),
    ]);
    res.sendStatus(204);
  } catch (error) { next(error); }
});

router.post("/login", limit, deviceLimit, async (req, res, next) => {
  const input = loginSchema.safeParse(req.body);
  const denied = () => res.status(401).json({ message: "Numéro, mot de passe ou association invalide. Vérifiez le serveur sélectionné." });
  if (!input.success) return denied();
  const { phone, password, credential, pairing } = input.data;
  const credentialHash = hashSecret(credential);
  try {
    const access = await prisma.mobileAccess.findUnique({
      where: { phone },
      include: { user: { include: { assignedVehicle: { select: { id: true, plate: true } }, assignedStation: { select: { id: true, name: true } } } } },
    });
    if (!access || !canUseMobile(access.user)) return denied();
    if (pairing && (access.pairingHash !== credentialHash || !(access.pairingExpiresAt > new Date()))) return denied();
    let device = pairing ? null : await prisma.mobileDevice.findFirst({ where: { userId: access.userId, secretHash: credentialHash } });
    if (!pairing && !device) return denied();
    if (!(await bcrypt.compare(password, access.passwordHash))) return denied();

    let deviceSecret;
    if (pairing) {
      deviceSecret = newSecret();
      device = await prisma.$transaction(async (tx) => {
        const consumed = await tx.mobileAccess.updateMany({
          where: { userId: access.userId, pairingHash: credentialHash, pairingExpiresAt: { gt: new Date() }, passwordHash: access.passwordHash },
          data: { pairingHash: null, pairingExpiresAt: null },
        });
        return consumed.count === 1
          ? tx.mobileDevice.create({ data: { userId: access.userId, secretHash: hashSecret(deviceSecret) } })
          : null;
      });
      if (!device) return denied();
    }
    res.set("Cache-Control", "no-store").json({
      token: buildToken(access.user, device.id),
      user: sanitizeUser(access.user, await getAvatarUrlForUser(access.user)),
      ...(deviceSecret ? { deviceSecret } : {}),
    });
  } catch (error) { next(error); }
});

export default router;
