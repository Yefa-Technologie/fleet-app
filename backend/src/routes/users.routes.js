import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { prisma } from "../prisma.js";
import { authPermission } from "../middleware/auth.js";
import { isDeveloperAccount, isDeveloperUserId } from "../services/role-permissions.js";
import { asStationPermissions, extractAssignedStationIds } from "../utils/userScope.js";
import { mobileRoleForUser } from "../utils/mobileProfile.js";

const router = Router();

const protectedRole = (role, additionalRoles) => role === "SUPER_ADMIN" || additionalRoles.includes("SUPER_ADMIN");
const editableUserWhere = (id, actor) => isDeveloperAccount(actor)
  ? { id }
  : { id, role: { not: "SUPER_ADMIN" }, NOT: { roles: { has: "SUPER_ADMIN" } } };
const USER_ROLE_VALUES = ["SUPER_ADMIN", "FLEET_MANAGER", "FUEL_MANAGER", "STATION_MANAGER", "VEHICLE_MANAGER", "DRIVER", "VIEWER"];
const normalizeLicenseNo = (value) => String(value || "").trim().toUpperCase();

const normalizePhone = value => String(value || "").trim().replace(/[\s().-]/g, "").replace(/^00/, "+").replace(/^0(?=\d{9}$)/, "+2250") || null;
const validPhone = phone => !phone || /^\+[1-9]\d{7,14}$/.test(phone);
const validMobileLicense = value => value.length <= 64 && /^[\p{L}\p{N}][\p{L}\p{N} .\/-]*$/u.test(value);
const validMobilePassword = value => typeof value === "string" && /^[A-Za-z0-9]{4,64}$/.test(value);

async function syncUserMobileAccess(tx, user, { previousLicense, pairMobile, passwordHash, canPairStaff }) {
  const preferredRole = mobileRoleForUser(user);
  const existing = await tx.mobileAccess.findFirst({ where: { driverUserId: user.id } })
    || (user.licenseNo && await tx.mobileAccess.findFirst({
      where: { role: "DRIVER", driverUserId: null, licenseNo: previousLicense || user.licenseNo },
    }));
  const mobileRole = !pairMobile && existing && [user.role, ...user.roles].includes(existing.role) ? existing.role : preferredRole;
  const staffAccessChanged = existing?.role && existing.role !== "DRIVER" && existing.phone && existing.phone !== user.phone;
  if (!canPairStaff && ((pairMobile && mobileRole !== "DRIVER") || staffAccessChanged)) {
    throw Object.assign(new Error("Seul un super administrateur peut modifier cet accès mobile."), { status: 403 });
  }
  if (user.phone) {
    const usedBy = await tx.mobileAccess.findUnique({ where: { phone: user.phone }, select: { id: true } });
    if (usedBy && usedBy.id !== existing?.id) {
      throw Object.assign(new Error("Ce numéro est déjà utilisé par un autre accès mobile."), { status: 409 });
    }
  }
  if (!mobileRole || (!pairMobile && existing && existing.role !== mobileRole)) {
    if (existing?.driverUserId) await tx.mobileAccess.delete({ where: { id: existing.id } });
    return null;
  }
  if (!existing && !pairMobile) return null;

  if (pairMobile && mobileRole === "STATION_MANAGER" && !extractAssignedStationIds(user).length) {
    throw Object.assign(new Error("Affectez une station avant d’associer cet utilisateur au mobile."), { status: 400 });
  }
  if (!user.phone && existing?.phone && !existing.driverUserId) {
    user.phone = existing.phone;
    await tx.user.update({ where: { id: user.id }, data: { phone: user.phone } });
  }
  const code = pairMobile ? randomBytes(32).toString("hex") : null;
  const expiresAt = code ? new Date(Date.now() + 5 * 60_000) : null;
  const fields = {
    name: user.name, licenseNo: mobileRole === "DRIVER" ? user.licenseNo : null,
    phone: mobileRole === "DRIVER" || pairMobile || existing?.phone ? user.phone : null,
    role: mobileRole, driverUserId: user.id,
    assignedVehicleId: mobileRole === "DRIVER" ? user.assignedVehicleId : null,
    assignedStationId: mobileRole === "STATION_MANAGER" ? user.assignedStationId : null,
    ...(passwordHash && { passwordHash }),
    ...(code && { pairingHash: createHash("sha256").update(code).digest("hex"), pairingExpiresAt: expiresAt }),
  };
  if (existing) {
    await tx.mobileAccess.update({ where: { id: existing.id }, data: fields });
    if (!user.isActive || existing.role !== mobileRole) {
      await tx.mobileDevice.deleteMany({ where: { accessId: existing.id } });
    } else if (passwordHash) {
      await tx.mobileDevice.deleteMany({ where: { accessId: existing.id, webPasswordVersion: null } });
    }
  } else {
    await tx.mobileAccess.create({ data: fields });
  }
  return code ? { code, expiresAt, phone: fields.phone, licenseNo: fields.licenseNo } : null;
}

const normalizeRole = (value, fallback = "VIEWER") => {
  const role = String(value || fallback).trim().toUpperCase();
  return USER_ROLE_VALUES.includes(role) ? role : fallback;
};
const normalizeAdditionalRoles = (roles = [], primaryRole = "VIEWER") => {
  const primary = normalizeRole(primaryRole, "VIEWER");
  const unique = Array.from(new Set((Array.isArray(roles) ? roles : []).map((r) => normalizeRole(r, "")).filter(Boolean)));
  return unique.filter((r) => r !== primary);
};

const findDriverByVehicle = async (vehicleId, excludeUserId = null, client = prisma) => {
  if (!vehicleId) return null;
  return client.user.findFirst({
    where: {
      OR: [{ role: "DRIVER" }, { roles: { has: "DRIVER" } }],
      assignedVehicleId: String(vehicleId),
      ...(excludeUserId ? { id: { not: String(excludeUserId) } } : {}),
    },
    select: { id: true, name: true, email: true },
  });
};

const findUserByLicenseNo = async (licenseNo, excludeUserId = null) => {
  if (!licenseNo) return null;
  return prisma.user.findFirst({
    where: {
      licenseNo: { equals: String(licenseNo), mode: "insensitive" },
      ...(excludeUserId ? { id: { not: String(excludeUserId) } } : {}),
    },
    select: { id: true, name: true, email: true, licenseNo: true },
  });
};

const syncUserVehicleHistory = async ({
  tx,
  userId,
  previousVehicleId,
  nextVehicleId,
  assignedById = null,
}) => {
  const prev = previousVehicleId || null;
  const next = nextVehicleId || null;
  if (prev === next) {
    if (!next) return;
    const active = await tx.userVehicleAssignment.findFirst({
      where: { userId, unassignedAt: null },
      select: { id: true },
    });
    if (!active) {
      const snapshotUser = await tx.user.findUnique({
        where: { id: userId },
        select: { name: true, email: true },
      });
      await tx.userVehicleAssignment.create({
        data: {
          userId,
          vehicleId: next,
          assignedById: assignedById || null,
          userName: snapshotUser?.name || null,
          userEmail: snapshotUser?.email || null,
        },
      });
    }
    return;
  }

  await tx.userVehicleAssignment.updateMany({
    where: { userId, unassignedAt: null },
    data: { unassignedAt: new Date() },
  });

  if (next) {
    const snapshotUser = await tx.user.findUnique({
      where: { id: userId },
      select: { name: true, email: true },
    });
    await tx.userVehicleAssignment.create({
      data: {
        userId,
        vehicleId: next,
        assignedById: assignedById || null,
        userName: snapshotUser?.name || null,
        userEmail: snapshotUser?.email || null,
      },
    });
  }
};

const sanitizeUser = (u) => {
  if (!u) return null;
  const { password, driverMobileAccess, ...rest } = u;
  const extraRoles = Array.isArray(rest.roles) ? rest.roles : [];
  return {
    ...rest,
    phone: rest.phone ?? driverMobileAccess?.phone ?? null,
    roles: extraRoles,
    allRoles: Array.from(new Set([rest.role, ...extraRoles].filter(Boolean))),
    assignedStationIds: extractAssignedStationIds(rest),
  };
};

router.get("/", authPermission("system.users"), async (_req, res, next) => {
  try {
    const isFleetManager = _req.user?.role === "FLEET_MANAGER";
    const users = await prisma.user.findMany({
      where: isFleetManager ? { OR: [{ role: "DRIVER" }, { roles: { has: "DRIVER" } }] } : {},
      include: {
        assignedVehicle: { select: { id: true, plate: true, model: true } },
        assignedStation: { select: { id: true, name: true } },
        driverMobileAccess: { select: { phone: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json(users.map(sanitizeUser));
  } catch (e) {
    next(e);
  }
});

router.get("/:id/vehicle-history", authPermission("system.users"), async (req, res, next) => {
  try {
    const isFleetManager = req.user?.role === "FLEET_MANAGER";
    const user = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: { id: true, role: true, roles: true },
    });
    if (!user) return res.status(404).json({ message: "Utilisateur introuvable" });
    if (isFleetManager && user.role !== "DRIVER" && !user.roles.includes("DRIVER")) {
      return res.status(403).json({ message: "Le gestionnaire flotte ne peut consulter que les chauffeurs." });
    }

    const history = await prisma.userVehicleAssignment.findMany({
      where: { userId: req.params.id },
      include: {
        vehicle: { select: { id: true, plate: true, model: true } },
        assignedBy: { select: { id: true, name: true, role: true } },
      },
      orderBy: { assignedAt: "desc" },
    });
    res.json(history);
  } catch (e) {
    next(e);
  }
});

router.post("/", authPermission("system.users"), async (req, res, next) => {
  try {
    const isFleetManager = req.user?.role === "FLEET_MANAGER";
    const {
      name,
      email,
      licenseNo,
      phone,
      pairMobile = false,
      mobilePassword,
      password,
      role = "VIEWER",
      roles = [],
      isActive = true,
      permissions = [],
      assignedVehicleId = null,
      assignedStationId = null,
      assignedStationIds = [],
    } = req.body || {};

    if (!String(name || "").trim()) return res.status(400).json({ message: "Le nom est requis." });

    if (isFleetManager && String(role || "").toUpperCase() !== "DRIVER") {
      return res.status(403).json({ message: "Le gestionnaire flotte ne peut créer que des chauffeurs." });
    }

    const isSuperAdmin = req.user?.role === "SUPER_ADMIN";
    const effectiveRole = isFleetManager ? "DRIVER" : normalizeRole(role, "VIEWER");
    if (!isSuperAdmin && Array.isArray(roles) && roles.length) {
      return res.status(403).json({ message: "Seul SUPER_ADMIN peut attribuer plusieurs rôles." });
    }
    const effectiveRoles = isSuperAdmin ? normalizeAdditionalRoles(roles, effectiveRole) : [];
    if (protectedRole(effectiveRole, effectiveRoles) && !isDeveloperAccount(req.user)) {
      return res.status(403).json({ message: "Seul le compte développeur peut attribuer le rôle Super administrateur." });
    }
    const hasDriverRole = [effectiveRole, ...effectiveRoles].includes("DRIVER");
    const effectiveIsActive = Boolean(isActive);
    if (!effectiveIsActive && hasDriverRole && assignedVehicleId) {
      return res.status(400).json({
        message: "Un chauffeur désactivé doit d'abord être désaffecté de son véhicule.",
      });
    }
    if (hasDriverRole && assignedVehicleId) {
      const alreadyAssigned = await findDriverByVehicle(assignedVehicleId);
      if (alreadyAssigned) {
        return res.status(409).json({
          message: "Ce véhicule est déjà affecté à un autre chauffeur.",
        });
      }
    }
    const driverOnly = effectiveRole === "DRIVER" && effectiveRoles.length === 0;
    const cleanEmail = String(email || "").trim().toLowerCase() || null;
    if ((!driverOnly && !cleanEmail) || (cleanEmail && !password)) {
      return res.status(400).json({ message: "L’e-mail et le mot de passe web sont requis pour ce compte." });
    }
    const cleanPhone = normalizePhone(phone);
    const mobileRole = mobileRoleForUser({ role: effectiveRole, roles: effectiveRoles });
    if (!validPhone(cleanPhone)) return res.status(400).json({ message: "Numéro de téléphone invalide." });
    if (pairMobile && (!mobileRole || !effectiveIsActive || !validMobilePassword(mobilePassword))) {
      return res.status(400).json({ message: "Un compte actif, un rôle mobile et un mot de passe mobile de 4 à 64 lettres ou chiffres sont requis." });
    }
    if (pairMobile && mobileRole !== "DRIVER" && !cleanPhone) return res.status(400).json({ message: "Indiquez le numéro de téléphone pour la connexion mobile." });
    const mobileHash = pairMobile ? await bcrypt.hash(mobilePassword, 12) : null;
    const cleanLicenseNo = normalizeLicenseNo(licenseNo);
    if (hasDriverRole && !cleanLicenseNo) {
      return res.status(400).json({ message: "Le numéro de permis est requis pour un chauffeur." });
    }
    if (pairMobile && mobileRole === "DRIVER" && !validMobileLicense(cleanLicenseNo)) return res.status(400).json({ message: "Numéro de permis invalide pour la connexion mobile." });
    if (hasDriverRole && cleanLicenseNo) {
      const existingLicense = await findUserByLicenseNo(cleanLicenseNo);
      if (existingLicense) {
        return res.status(409).json({ message: "Ce numéro de permis est déjà utilisé." });
      }
    }

    const hashed = await bcrypt.hash(cleanEmail ? String(password) : randomBytes(32).toString("hex"), 10);
    const stationPermissions = asStationPermissions(assignedStationIds);
    const mergedPermissions = Array.from(new Set([...(permissions || []), ...stationPermissions]));

    const { user, mobilePairing } = await prisma.$transaction(async (tx) => {
      if (hasDriverRole && assignedVehicleId && await findDriverByVehicle(assignedVehicleId, null, tx)) {
        throw Object.assign(new Error("Ce véhicule est déjà affecté à un autre chauffeur."), { status: 409 });
      }
      const created = await tx.user.create({
        data: {
          name: String(name).trim(),
          email: cleanEmail,
          phone: cleanPhone,
          licenseNo: hasDriverRole ? cleanLicenseNo : null,
          password: hashed,
          role: effectiveRole,
          roles: effectiveRoles,
          isActive: effectiveIsActive,
          deactivatedAt: effectiveIsActive ? null : new Date(),
          permissions: isFleetManager ? [] : mergedPermissions,
          assignedVehicleId: assignedVehicleId || null,
          assignedStationId: isFleetManager ? null : (assignedStationId || assignedStationIds?.[0] || null),
        },
        include: {
          assignedVehicle: { select: { id: true, plate: true, model: true } },
          assignedStation: { select: { id: true, name: true } },
        },
      });

      if (effectiveRole === "DRIVER" && assignedVehicleId) {
        await syncUserVehicleHistory({
          tx,
          userId: created.id,
          previousVehicleId: null,
          nextVehicleId: assignedVehicleId,
          assignedById: req.user?.userId || null,
        });
      }

      const mobilePairing = await syncUserMobileAccess(tx, created, { pairMobile, passwordHash: mobileHash, canPairStaff: isSuperAdmin });
      return { user: created, mobilePairing };
    }, { isolationLevel: "Serializable" });

    res.set("Cache-Control", "no-store").status(201).json({ ...sanitizeUser(user), mobilePairing });
  } catch (e) {
    if (e.code === "P2034") return res.status(409).json({ message: "Affectation modifiée en même temps. Rechargez puis réessayez." });
    if (e.code === "P2002") return res.status(409).json({ message: "Cet e-mail, ce permis ou ce téléphone est déjà utilisé." });
    next(e);
  }
});

router.put("/:id", authPermission("system.users"), async (req, res, next) => {
  try {
    const isFleetManager = req.user?.role === "FLEET_MANAGER";
    const id = req.params.id;
    if (isDeveloperUserId(id) && !isDeveloperAccount(req.user)) {
      return res.status(403).json({ message: "Le compte développeur est protégé." });
    }
    const {
      name,
      email,
      licenseNo,
      phone,
      pairMobile = false,
      mobilePassword,
      password,
      role,
      roles,
      isActive,
      permissions,
      assignedVehicleId,
      assignedStationId,
      assignedStationIds,
    } = req.body || {};

    const current = await prisma.user.findUnique({ where: { id } });
    if (!current) return res.status(404).json({ message: "Utilisateur introuvable" });
    if (protectedRole(current.role, current.roles || []) && !isDeveloperAccount(req.user)) {
      return res.status(403).json({ message: "Seul le compte développeur peut modifier un Super administrateur." });
    }

    const currentAllRoles = Array.from(new Set([current.role, ...(current.roles || [])].filter(Boolean)));
    if (isFleetManager && !currentAllRoles.includes("DRIVER")) {
      return res.status(403).json({ message: "Le gestionnaire flotte ne peut modifier que des chauffeurs." });
    }

    if (isFleetManager && role !== undefined && String(role || "").toUpperCase() !== "DRIVER") {
      return res.status(403).json({ message: "Le gestionnaire flotte ne peut définir que le rôle DRIVER." });
    }

    const isSuperAdmin = req.user?.role === "SUPER_ADMIN";
    const nextRole = role !== undefined ? normalizeRole(role, "VIEWER") : normalizeRole(current.role, "VIEWER");
    const effectiveRole = isFleetManager ? "DRIVER" : nextRole;
    if (!isSuperAdmin && Array.isArray(roles) && roles.length) {
      return res.status(403).json({ message: "Seul SUPER_ADMIN peut modifier les rôles additionnels." });
    }
    const nextRoles = roles !== undefined
      ? normalizeAdditionalRoles(roles, effectiveRole)
      : normalizeAdditionalRoles(current.roles || [], effectiveRole);
    if (protectedRole(effectiveRole, nextRoles) && !isDeveloperAccount(req.user)) {
      return res.status(403).json({ message: "Seul le compte développeur peut attribuer le rôle Super administrateur." });
    }
    const nextIsActive = isActive !== undefined ? Boolean(isActive) : current.isActive !== false;
    if (isDeveloperUserId(id) && (effectiveRole !== "SUPER_ADMIN" || !nextIsActive)) {
      return res.status(400).json({ message: "Le compte développeur doit rester actif et super administrateur." });
    }
    const hasDriverRole = [effectiveRole, ...nextRoles].includes("DRIVER");
    const nextAssignedVehicleId = assignedVehicleId !== undefined ? assignedVehicleId : current.assignedVehicleId;
    if (!nextIsActive && hasDriverRole && nextAssignedVehicleId) {
      return res.status(400).json({
        message: "Retirez d'abord le véhicule avant de désactiver ce chauffeur.",
      });
    }
    if (hasDriverRole && nextAssignedVehicleId) {
      const alreadyAssigned = await findDriverByVehicle(nextAssignedVehicleId, id);
      if (alreadyAssigned) {
        return res.status(409).json({
          message: "Ce véhicule est déjà affecté à un autre chauffeur.",
        });
      }
    }
    const driverOnly = effectiveRole === "DRIVER" && nextRoles.length === 0;
    const cleanEmail = email === undefined ? current.email : String(email || "").trim().toLowerCase() || null;
    if ((!driverOnly && !cleanEmail) || (cleanEmail && !current.email && !password)) {
      return res.status(400).json({ message: "L’e-mail et le mot de passe web sont requis pour ce compte." });
    }
    const cleanPhone = phone === undefined ? current.phone : normalizePhone(phone);
    const mobileRole = mobileRoleForUser({ role: effectiveRole, roles: nextRoles });
    if (!validPhone(cleanPhone)) return res.status(400).json({ message: "Numéro de téléphone invalide." });
    if (pairMobile && (!mobileRole || !nextIsActive || !validMobilePassword(mobilePassword))) {
      return res.status(400).json({ message: "Un compte actif, un rôle mobile et un mot de passe mobile de 4 à 64 lettres ou chiffres sont requis." });
    }
    if (pairMobile && mobileRole !== "DRIVER" && !cleanPhone) return res.status(400).json({ message: "Indiquez le numéro de téléphone pour la connexion mobile." });
    const mobileHash = pairMobile ? await bcrypt.hash(mobilePassword, 12) : null;
    const currentLicenseNo = normalizeLicenseNo(current.licenseNo);
    const nextLicenseNo = licenseNo !== undefined ? normalizeLicenseNo(licenseNo) : currentLicenseNo;
    if (hasDriverRole && !nextLicenseNo) {
      return res.status(400).json({ message: "Le numéro de permis est requis pour un chauffeur." });
    }
    if (pairMobile && mobileRole === "DRIVER" && !validMobileLicense(nextLicenseNo)) return res.status(400).json({ message: "Numéro de permis invalide pour la connexion mobile." });
    if (hasDriverRole && nextLicenseNo) {
      const existingLicense = await findUserByLicenseNo(nextLicenseNo, id);
      if (existingLicense) {
        return res.status(409).json({ message: "Ce numéro de permis est déjà utilisé." });
      }
    }

    const nextPermissionsBase = Array.isArray(permissions) ? permissions : current.permissions || [];
    const stationPermissions = asStationPermissions(assignedStationIds || extractAssignedStationIds(current));
    const cleaned = nextPermissionsBase.filter((p) => !String(p).startsWith("STATION_ASSIGN:"));
    const mergedPermissions = Array.from(new Set([...cleaned, ...stationPermissions]));

    const data = {
      ...(name !== undefined ? { name: String(name).trim() } : {}),
      ...(email !== undefined ? { email: cleanEmail } : {}),
      phone: cleanPhone,
      ...(licenseNo !== undefined || role !== undefined || roles !== undefined
        ? { licenseNo: hasDriverRole ? nextLicenseNo : null }
        : {}),
      ...(role !== undefined ? { role: effectiveRole } : {}),
      ...(roles !== undefined || role !== undefined
        ? { roles: isSuperAdmin ? nextRoles : (current.roles || []) }
        : {}),
      ...(isActive !== undefined ? { isActive: Boolean(isActive), deactivatedAt: Boolean(isActive) ? null : new Date() } : {}),
      permissions: isFleetManager ? (current.permissions || []) : mergedPermissions,
      ...(assignedVehicleId !== undefined ? { assignedVehicleId: assignedVehicleId || null } : {}),
      ...(assignedStationId !== undefined || assignedStationIds !== undefined
        ? { assignedStationId: isFleetManager ? null : (assignedStationId || assignedStationIds?.[0] || null) }
        : {}),
    };

    if (password) {
      data.password = await bcrypt.hash(String(password), 10);
    }

    const { user, mobilePairing } = await prisma.$transaction(async (tx) => {
      const before = await tx.user.findUniqueOrThrow({ where: { id }, select: { assignedVehicleId: true } });
      const updated = await tx.user.update({
        where: editableUserWhere(id, req.user),
        data,
        include: {
          assignedVehicle: { select: { id: true, plate: true, model: true } },
          assignedStation: { select: { id: true, name: true } },
        },
      });

      const previousVehicleId = before.assignedVehicleId;
      const historyTargetVehicleId = hasDriverRole ? updated.assignedVehicleId : null;
      if (historyTargetVehicleId && await findDriverByVehicle(historyTargetVehicleId, id, tx)) {
        throw Object.assign(new Error("Ce véhicule est déjà affecté à un autre chauffeur."), { status: 409 });
      }
      await syncUserVehicleHistory({
        tx,
        userId: id,
        previousVehicleId,
        nextVehicleId: historyTargetVehicleId,
        assignedById: req.user?.userId || null,
      });

      const mobilePairing = await syncUserMobileAccess(tx, updated, {
        previousLicense: currentLicenseNo,
        pairMobile,
        passwordHash: mobileHash,
        canPairStaff: isSuperAdmin,
      });
      return { user: updated, mobilePairing };
    }, { isolationLevel: "Serializable" });

    res.set("Cache-Control", "no-store").json({ ...sanitizeUser(user), mobilePairing });
  } catch (e) {
    if (e.code === "P2034") return res.status(409).json({ message: "Affectation modifiée en même temps. Rechargez puis réessayez." });
    if (e.code === "P2002") return res.status(409).json({ message: "Cet e-mail, ce permis ou ce téléphone est déjà utilisé." });
    next(e);
  }
});

router.delete("/:id", authPermission("system.users"), async (req, res, next) => {
  try {
    if (isDeveloperUserId(req.params.id)) {
      return res.status(403).json({ message: "Le compte développeur est protégé." });
    }
    const isFleetManager = req.user?.role === "FLEET_MANAGER";
    const current = await prisma.user.findUnique({ where: { id: req.params.id }, select: { role: true, roles: true } });
    if (!current) return res.status(404).json({ message: "Utilisateur introuvable" });
    if (protectedRole(current.role, current.roles || []) && !isDeveloperAccount(req.user)) {
      return res.status(403).json({ message: "Seul le compte développeur peut supprimer un Super administrateur." });
    }
    if (isFleetManager) {
      const currentAllRoles = Array.from(new Set([current.role, ...(current.roles || [])].filter(Boolean)));
      if (!currentAllRoles.includes("DRIVER")) {
        return res.status(403).json({ message: "Le gestionnaire flotte ne peut supprimer que des chauffeurs." });
      }
    }
    await prisma.$transaction(async (tx) => {
      await tx.userVehicleAssignment.updateMany({
        where: { userId: req.params.id, unassignedAt: null },
        data: { unassignedAt: new Date() },
      });
      await tx.user.delete({ where: editableUserWhere(req.params.id, req.user) });
    });
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

export default router;
