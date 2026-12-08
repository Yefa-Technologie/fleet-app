import { Router } from "express";
import { auth } from "../middleware/auth.js";
import { prisma } from "../prisma.js";
import { getVehicleConsumptionNorm } from "../utils/consumptionNorm.js";
import { buildUserScope } from "../utils/userScope.js";

const router = Router();
const supervisorRoles = ["SUPER_ADMIN", "FLEET_MANAGER"];
const dayMs = 86_400_000;

function vehicleIdsFor(scope, user) {
  if (supervisorRoles.some(role => user.allRoles.includes(role))) return undefined;
  if (scope.role === "DRIVER") return scope.assignedVehicleId ? [scope.assignedVehicleId] : [];
  if (scope.role === "STATION_MANAGER") return scope.allowedVehicleIds;
  return [];
}

router.get("/fleet", auth(supervisorRoles), async (_req, res, next) => {
  try {
    const [vehicles, accounts, mobileDrivers] = await Promise.all([
      prisma.vehicle.findMany({ orderBy: { plate: "asc" }, select: {
        id: true, plate: true, make: true, model: true, fuelType: true, odometerKm: true, status: true,
      } }),
      prisma.user.findMany({ where: {
        isActive: true, assignedVehicleId: { not: null },
        OR: [{ role: "DRIVER" }, { roles: { has: "DRIVER" } }],
      }, orderBy: { updatedAt: "desc" }, select: {
        assignedVehicleId: true, name: true, licenseNo: true, phone: true, driverMobileAccess: { select: { phone: true } },
      } }),
      prisma.mobileAccess.findMany({ where: { role: "DRIVER", driverUserId: null, assignedVehicleId: { not: null }, devices: { some: {} } },
        orderBy: { id: "asc" }, select: { assignedVehicleId: true, name: true, phone: true } }),
    ]);
    const licenses = accounts.flatMap(account => account.licenseNo ? [account.licenseNo] : []);
    const drivers = licenses.length ? await prisma.driver.findMany({
      where: { licenseNo: { in: licenses } }, select: { licenseNo: true, phone: true },
    }) : [];
    const phones = new Map(drivers.map(driver => [driver.licenseNo, driver.phone]));
    const byVehicle = new Map();
    for (const driver of mobileDrivers) {
      if (!byVehicle.has(driver.assignedVehicleId) && driver.phone) byVehicle.set(driver.assignedVehicleId, { name: driver.name, phone: driver.phone });
    }
    for (const account of accounts) {
      if (!byVehicle.has(account.assignedVehicleId)) {
        byVehicle.set(account.assignedVehicleId, { name: account.name, phone: account.phone || account.driverMobileAccess?.phone || phones.get(account.licenseNo) || null });
      }
    }
    res.json(vehicles.map(vehicle => ({ ...vehicle, driver: byVehicle.get(vehicle.id) || null })));
  } catch (error) { next(error); }
});


function consumptionFor(vehicle, fills) {
  const norm = getVehicleConsumptionNorm(vehicle, 12);
  const first = fills[0];
  const last = fills.at(-1);
  const distance = first && last ? Math.max(0, last.odometerKm - first.odometerKm) : 0;
  const liters = fills.reduce((total, fill) => total + fill.liters, 0);
  const rate = distance > 0 ? 100 * (liters - first.liters) / distance : null;
  return { norm, distance, liters, rate };
}

router.get("/fleet/:id", auth(supervisorRoles), async (req, res, next) => {
  try {
    const now = new Date();
    const from = new Date(now.getTime() - 30 * dayMs);
    const vehicle = await prisma.vehicle.findUnique({
      where: { id: req.params.id },
      include: {
        fuelDispenses: { take: 50, orderBy: [{ dispensedAt: "desc" }, { id: "desc" }],
          include: { station: { select: { name: true } }, driver: { select: { fullName: true } } } },
        insurances: { take: 50, orderBy: [{ endAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
          include: { insurer: { select: { name: true } } } },
        inspections: { take: 50, orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
        maintenances: { take: 50, orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
        assignments: { take: 50, orderBy: [{ startDate: "desc" }, { id: "desc" }],
          select: { id: true, startDate: true, endDate: true, driver: { select: { fullName: true } } } },
        userHistory: { take: 50, orderBy: [{ assignedAt: "desc" }, { id: "desc" }],
          select: { id: true, assignedAt: true, unassignedAt: true, userName: true, user: { select: { name: true } } } },
      },
    });
    if (!vehicle) return res.status(404).json({ message: "Véhicule introuvable." });
    const fills = await prisma.fuelDispense.findMany({
      where: { vehicleId: vehicle.id, dispensedAt: { gte: from, lte: now } },
      orderBy: [{ dispensedAt: "asc" }, { id: "asc" }],
      select: { liters: true, odometerKm: true },
    });
    res.json({ ...vehicle, consumption: consumptionFor(vehicle, fills) });
  } catch (error) { next(error); }
});

router.get("/alerts", auth([...supervisorRoles, "DRIVER", "STATION_MANAGER"]), async (req, res, next) => {
  try {
    const scope = await buildUserScope(req.user);
    const ids = vehicleIdsFor(scope, req.user);
    const now = new Date();
    const until = new Date(now.getTime() + 30 * dayMs);
    const from = new Date(now.getTime() - 30 * dayMs);
    const stationIds = supervisorRoles.some(role => req.user.allRoles.includes(role))
      ? undefined
      : scope.role === "STATION_MANAGER" ? scope.assignedStationIds : [];
    const [vehicles, tanks] = await Promise.all([
      prisma.vehicle.findMany({ where: ids ? { id: { in: ids } } : {}, select: {
        id: true, plate: true, category: true, consumptionNormL100km: true,
        insurances: { where: { endAt: { not: null } }, orderBy: { endAt: "desc" }, take: 1, select: { id: true, endAt: true } },
        inspections: { where: { OR: [{ nextInspect: { not: null } }, { doneAt: null, scheduledAt: { not: null } }] },
          select: { id: true, type: true, nextInspect: true, scheduledAt: true } },
        maintenances: { where: { doneAt: null, status: "PLANNED", dueAt: { lte: until } }, select: { id: true, dueAt: true, maintenanceType: true } },
        fuelDispenses: { where: { dispensedAt: { gte: from, lte: now }, ...(stationIds?.length && { stationId: { in: stationIds } }) },
          orderBy: [{ dispensedAt: "asc" }, { id: "asc" }], select: { id: true, liters: true, odometerKm: true } },
      } }),
      stationIds?.length === 0 ? [] : prisma.tank.findMany({
        where: stationIds ? { stationId: { in: stationIds } } : {},
        select: { id: true, name: true, currentL: true, lowAlertL: true, station: { select: { name: true } } },
      }),
    ]);
    const alerts = [];
    function deadline(vehicle, type, id, title, date) {
      if (!date || date > until) return;
      alerts.push({ id: `${type}:${id}:${date.toISOString()}`, title, vehicleId: vehicle.id, detail: vehicle.plate, date, urgent: date < now });
    }
    for (const vehicle of vehicles) {
      const insurance = vehicle.insurances[0];
      if (insurance) deadline(vehicle, "insurance", insurance.id, "Échéance d’assurance", insurance.endAt);
      const nextByType = new Map();
      for (const visit of vehicle.inspections) {
        const date = visit.nextInspect || visit.scheduledAt;
        if (!nextByType.has(visit.type) || nextByType.get(visit.type).date < date) nextByType.set(visit.type, { id: visit.id, date });
      }
      for (const visit of nextByType.values()) deadline(vehicle, "inspection", visit.id, "Échéance de visite technique", visit.date);
      for (const maintenance of vehicle.maintenances) deadline(vehicle, "maintenance", maintenance.id, "Entretien à réaliser", maintenance.dueAt);

      const fills = vehicle.fuelDispenses;
      const { norm, rate } = consumptionFor(vehicle, fills);
      if (rate !== null && rate > norm * 1.1) alerts.push({
        id: `consumption:${vehicle.id}:${fills.at(-1).id}`, vehicleId: vehicle.id,
        title: "Dépassement de consommation",
        detail: `${vehicle.plate} · ${rate.toFixed(1)} L/100 km pour une norme de ${norm}`, urgent: rate > norm * 1.25,
      });
    }
    for (const tank of tanks.filter(item => item.currentL <= item.lowAlertL)) {
      alerts.push({ id: `stock:${tank.id}`, title: "Stock de carburant bas", detail: `${tank.station.name} · ${tank.name} · ${tank.currentL} L`, urgent: true });
    }
    alerts.sort((a, b) => Number(b.urgent) - Number(a.urgent) || (a.date || until) - (b.date || until));
    res.json(alerts);
  } catch (error) { next(error); }
});

export default router;
