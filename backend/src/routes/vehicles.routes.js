import { Router } from "express";
import { prisma } from "../prisma.js";
import { auth, authPermission } from "../middleware/auth.js";
import { parse, vehicleSchema, vehicleStatusSchema } from "../validators.js";
import { errorHandler } from "../middleware/errors.js";
import { buildUserScope } from "../utils/userScope.js";

const router = Router();

function requiresFuel(category) {
  return category !== "REMORQUE" && category !== "SEMI_REMORQUE";
}

router.get("/", auth(), async (req, res, next) => {
  try {
    const scope = await buildUserScope(req.user);
    const where = {};

    if (scope.role === "DRIVER") {
      where.id = scope.assignedVehicleId || "__none__";
    } else if (scope.role === "STATION_MANAGER") {
      where.id = { in: scope.allowedVehicleIds.length ? scope.allowedVehicleIds : ["__none__"] };
    }

    const items = await prisma.vehicle.findMany({ where, orderBy: { createdAt: "desc" } });
    res.json(items);
  } catch (e) { next(e); }
});

router.get("/:id", auth(), async (req, res, next) => {
  try {
    const scope = await buildUserScope(req.user);
    const id = req.params.id;
    if (scope.role === "DRIVER" && scope.assignedVehicleId && scope.assignedVehicleId !== id) {
      return res.status(403).json({ message: "Forbidden" });
    }
    if (scope.role === "STATION_MANAGER" && !scope.allowedVehicleIds.includes(id)) {
      return res.status(403).json({ message: "Forbidden" });
    }

    const item = await prisma.vehicle.findUnique({ where: { id: req.params.id } });
    if (!item) return res.status(404).json({ message: "Vehicle not found" });
    res.json(item);
  } catch (e) { next(e); }
});

router.get("/:id/driver-history", auth(), async (req, res, next) => {
  try {
    const scope = await buildUserScope(req.user);
    const id = req.params.id;
    if (scope.role === "DRIVER" && scope.assignedVehicleId && scope.assignedVehicleId !== id) {
      return res.status(403).json({ message: "Forbidden" });
    }
    if (scope.role === "STATION_MANAGER" && !scope.allowedVehicleIds.includes(id)) {
      return res.status(403).json({ message: "Forbidden" });
    }

    const item = await prisma.vehicle.findUnique({ where: { id }, select: { id: true } });
    if (!item) return res.status(404).json({ message: "Vehicle not found" });

    const history = await prisma.userVehicleAssignment.findMany({
      where: { vehicleId: id },
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
        assignedBy: { select: { id: true, name: true, role: true } },
        vehicle: { select: { id: true, plate: true, model: true } },
      },
      orderBy: { assignedAt: "desc" },
    });
    res.json(history);
  } catch (e) { next(e); }
});

router.post("/", authPermission("vehicles.write"), async (req, res, next) => {
  try {
    const data = parse(vehicleSchema, req.body);
    parse(vehicleStatusSchema, data);
    data.statusReason = data.statusReason || null;
    if (data.fuelType === null && requiresFuel(data.category)) {
      return res.status(400).json({ message: "Indiquez le carburant de ce véhicule." });
    }
    const item = await prisma.vehicle.create({ data });
    res.status(201).json(item);
  } catch (e) { next(e); }
});

router.patch("/:id/status", authPermission("vehicles.write"), async (req, res, next) => {
  try {
    const { status, statusReason } = parse(vehicleStatusSchema, req.body);
    const vehicle = await prisma.vehicle.update({
      where: { id: req.params.id },
      data: { status, statusReason: statusReason || null },
    });
    res.json(vehicle);
  } catch (e) {
    if (e.code === "P2025") return res.status(404).json({ message: "Véhicule introuvable." });
    next(e);
  }
});

router.put("/:id", authPermission("vehicles.write"), async (req, res, next) => {
  try {
    const data = parse(vehicleSchema.partial(), req.body);
    if (data.fuelType !== undefined || data.category !== undefined || data.status !== undefined || data.statusReason !== undefined) {
      const current = await prisma.vehicle.findUnique({ where: { id: req.params.id } });
      if (!current) return res.status(404).json({ message: "Véhicule introuvable." });
      const fuelType = data.fuelType === undefined ? current.fuelType : data.fuelType;
      const category = data.category === undefined ? current.category : data.category;
      if (fuelType === null && requiresFuel(category)) {
        return res.status(400).json({ message: "Indiquez le carburant de ce véhicule." });
      }
      const statusChanged = data.status !== undefined && data.status !== current.status;
      const reasonChanged = data.statusReason !== undefined && data.statusReason !== current.statusReason;
      if (statusChanged || reasonChanged) {
        parse(vehicleStatusSchema, { status: data.status ?? current.status, statusReason: data.statusReason });
        data.statusReason = data.statusReason || null;
      } else {
        delete data.status;
        delete data.statusReason;
      }
    }
    const item = await prisma.vehicle.update({ where: { id: req.params.id }, data });
    res.json(item);
  } catch (e) { next(e); }
});

router.delete("/:id", authPermission("vehicles.delete"), async (req, res, next) => {
  try {
    await prisma.vehicle.delete({ where: { id: req.params.id } });
    res.status(204).end();
  } catch (e) {
    // P2003 est le code Prisma pour la violation de contrainte de clé étrangère
    if (e.code === 'P2003') {
      return res.status(400).json({ 
        message: "Action impossible : Ce véhicule possède un historique (ravitaillements/entretiens/assurance/Visite technique). Changez son statut en 'HORS_SERVICE' à la place." 
      });
    }
    next(e);
  }
});

router.use(errorHandler);
export default router;
