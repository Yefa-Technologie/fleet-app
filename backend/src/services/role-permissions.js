import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";

const directory = new URL("../../data/", import.meta.url);
const file = new URL("role-permissions.json", directory);

export const managedRoles = {
  DEVELOPER: "Développeur",
  SUPER_ADMIN: "Super administrateur",
  FLEET_MANAGER: "Gestionnaire de flotte",
  FUEL_MANAGER: "Gestionnaire carburant",
  STATION_MANAGER: "Gestionnaire de station",
  VEHICLE_MANAGER: "Gestionnaire de véhicule",
  DRIVER: "Chauffeur",
  VIEWER: "Lecteur",
};

const systemPermissions = [
  { key: "system.roles", group: "Administration", label: "Gérer la matrice des permissions", allowed: ["DEVELOPER", "SUPER_ADMIN"], editable: false, superAdminEditable: true },
  { key: "system.settings", group: "Administration", label: "Modifier les paramètres de l’entreprise", allowed: ["DEVELOPER", "SUPER_ADMIN"], editable: false, superAdminEditable: true },
  { key: "system.users", group: "Administration", label: "Gérer les comptes utilisateurs", allowed: ["DEVELOPER", "SUPER_ADMIN", "FLEET_MANAGER"], editable: false, superAdminEditable: true },
  { key: "system.purge", group: "Administration", label: "Vider la base de données", allowed: ["DEVELOPER"], editable: false, superAdminEditable: false },
];

const businessPermissions = [
  // Gestion de flotte
  ["vehicles.write", "Gestion de flotte", "Créer et modifier les véhicules", ["FLEET_MANAGER"]],
  ["vehicles.delete", "Gestion de flotte", "Supprimer les véhicules", ["FLEET_MANAGER"]],
  ["drivers.write", "Gestion de flotte", "Créer et modifier les chauffeurs", []],
  ["drivers.delete", "Gestion de flotte", "Supprimer les chauffeurs", []],
  ["maintenance.write", "Gestion de flotte", "Créer et modifier les entretiens", ["FLEET_MANAGER"]],
  ["maintenance.delete", "Gestion de flotte", "Supprimer les entretiens", ["FLEET_MANAGER"]],
  ["inspections.write", "Gestion de flotte", "Créer, modifier et valider les inspections", ["FLEET_MANAGER","VEHICLE_MANAGER","STATION_MANAGER","DRIVER"]],
  ["inspections.delete", "Gestion de flotte", "Supprimer les inspections", ["FLEET_MANAGER"]],
  ["insurance.write", "Gestion de flotte", "Créer et modifier les assurances et assureurs", ["FLEET_MANAGER"]],
  ["insurance.delete", "Gestion de flotte", "Supprimer les assurances et assureurs", ["FLEET_MANAGER"]],
  // Carburant et stocks
  ["stations.write", "Carburant et stocks", "Créer et modifier les stations et cuves", []],
  ["stations.delete", "Carburant et stocks", "Supprimer les stations et cuves", []],
  ["supplies.write", "Carburant et stocks", "Créer et modifier les approvisionnements", ["STATION_MANAGER"]],
  ["supplies.delete", "Carburant et stocks", "Supprimer les approvisionnements", []],
  ["dispenses.write", "Carburant et stocks", "Créer et modifier les distributions", ["FLEET_MANAGER","STATION_MANAGER"]],
  ["dispenses.delete", "Carburant et stocks", "Supprimer les distributions", ["FLEET_MANAGER"]],
  ["reconciliations.read", "Carburant et stocks", "Consulter les rapprochements et le journal des stocks", ["FLEET_MANAGER","STATION_MANAGER","FUEL_MANAGER"]],
  ["reconciliations.write", "Carburant et stocks", "Déclarer un rapprochement", ["FLEET_MANAGER","STATION_MANAGER","FUEL_MANAGER"]],
  ["reconciliations.validate", "Carburant et stocks", "Valider ou supprimer les rapprochements", ["FLEET_MANAGER"]],
].map(([key, group, label, roles]) => ({
  key, group, label, allowed: ["DEVELOPER", "SUPER_ADMIN", ...roles], editable: true, superAdminEditable: true,
}));

const businessByKey = new Map(businessPermissions.map(permission => [permission.key, permission]));
const permissionsByKey = new Map([...systemPermissions, ...businessPermissions].map(permission => [permission.key, permission]));
const superAdminKeys = [...permissionsByKey.values()].filter(permission => permission.superAdminEditable).map(permission => permission.key);
let pendingWrite = Promise.resolve();

export function isDeveloperUserId(userId) {
  return Boolean(userId && userId === process.env.FLEET_DEVELOPER_USER_ID?.trim());
}

export function isDeveloperAccount(user) {
  return user?.role === "SUPER_ADMIN" && isDeveloperUserId(user.userId ?? user.id);
}

async function readOverrides() {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

function withOverrides(permission, overrides) {
  const allowed = overrides[permission.key];
  const roles = permission.editable && Array.isArray(allowed)
    ? ["DEVELOPER", "SUPER_ADMIN", ...allowed]
    : permission.allowed;
  return {
    ...permission,
    allowed: permission.superAdminEditable && Array.isArray(overrides.superAdminPermissions) &&
      !overrides.superAdminPermissions.includes(permission.key)
      ? roles.filter(role => role !== "SUPER_ADMIN")
      : roles,
  };
}

export async function getRolePermission(key) {
  return withOverrides(permissionsByKey.get(key), await readOverrides());
}

export async function listRolePermissions() {
  const overrides = await readOverrides();
  return [...permissionsByKey.values()].map(permission => withOverrides(permission, overrides));
}

export async function saveRolePermissions(overrides, superAdminPermissions) {
  if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) return false;
  const entries = Object.entries(overrides);
  if (entries.length !== businessByKey.size || entries.some(([key, roles]) =>
    !businessByKey.has(key) || !Array.isArray(roles) || new Set(roles).size !== roles.length ||
    roles.some(role => !Object.hasOwn(managedRoles, role) || role === "DEVELOPER" || role === "SUPER_ADMIN")
  )) return false;

  if (superAdminPermissions !== undefined && (
    !Array.isArray(superAdminPermissions) ||
    new Set(superAdminPermissions).size !== superAdminPermissions.length ||
    superAdminPermissions.some(key => !superAdminKeys.includes(key))
  )) return false;

  // Serialize saves so lower-role edits preserve the latest developer settings.
  const write = pendingWrite.then(async () => {
    const previous = await readOverrides();
    const next = { ...overrides, superAdminPermissions: superAdminPermissions ?? previous.superAdminPermissions };
    await writeOverrides(next);
  });
  pendingWrite = write.catch(() => {});
  await write;
  return true;
}

async function writeOverrides(overrides) {
  await fs.mkdir(directory, { recursive: true });
  const temporary = new URL(`role-permissions-${randomUUID()}.tmp`, directory);
  try {
    await fs.writeFile(temporary, JSON.stringify(overrides, null, 2), { flag: "wx", mode: 0o600 });
    await fs.rename(fileURLToPath(temporary), fileURLToPath(file));
  } finally {
    await fs.rm(temporary, { force: true });
  }
}
