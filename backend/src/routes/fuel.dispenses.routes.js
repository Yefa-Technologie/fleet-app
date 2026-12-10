import { Router } from "express";
import { prisma } from "../prisma.js";
import { auth, authPermission } from "../middleware/auth.js";
import { resolveUnitPrice } from "../services/fuel-prices.js";
import { parse, dispenseSchema } from "../validators.js";
import { buildUserScope } from "../utils/userScope.js";
import { z } from "zod";

const router = Router();

const dispenseCreateSchema = z.object({
  stationId: z.string().min(5),
  tankId: z.string().min(5),
  vehicleId: z.string().min(5).optional().nullable(),
  driverId: z.string().optional().nullable(),
  liters: z.number().int().positive(),
  unitPrice: z.number().finite().nonnegative().optional().nullable(),
  odometerKm: z.number().int().nonnegative().optional().nullable(),
  dispensedAt: z.string().datetime().optional(),
  notes: z.string().optional().nullable(),
  privateVehicle: z
    .object({
      plate: z.string().min(3),
      fuelType: z.enum(["DIESEL", "SUPER", "LUBRIFIANT", "HUILE"]),
      make: z.string().optional().nullable(),
      model: z.string().optional().nullable(),
      driverName: z.string().trim().min(1, "Saisissez le nom du chauffeur.").max(120).optional().nullable(),
    })
    .optional()
    .nullable(),
}).superRefine((data, context) => {
  if (data.privateVehicle?.driverName && (data.vehicleId || data.driverId)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["privateVehicle", "driverName"],
      message: "Le nom saisi est réservé à un ravitaillement privé sans chauffeur sélectionné.",
    });
  }
});

const parseCreateDispense = (body) => {
  const r = dispenseCreateSchema.safeParse(body);
  if (!r.success) {
    const issues = r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    const err = new Error("ValidationError");
    err.status = 400;
    err.issues = issues;
    throw err;
  }
  return r.data;
};

// Catalogue des véhicules pour ravitaillement (EN_SERVICE + recherche matricule)
router.get("/vehicles-catalog", auth(), async (req, res, next) => {
  try {
    const scope = await buildUserScope(req.user);
    const q = String(req.query.q || "").trim();
    const id = typeof req.query.id === "string" ? req.query.id.trim() : "";
    const exact = req.query.exact === "true";
    const normalizePlate = value => value.toUpperCase().replace(/[\s-]/g, "");
    const where = { status: "EN_SERVICE", fuelType: { not: null }, ...(id && { id }) };

    if (q && !exact && !id) {
      where.plate = { contains: q, mode: "insensitive" };
    }

    if (scope.role === "DRIVER") {
      where.id = (!id || id === scope.assignedVehicleId) ? scope.assignedVehicleId || "__none__" : "__none__";
    }

    const vehicles = await prisma.vehicle.findMany({
      where,
      orderBy: [{ plate: "asc" }],
      select: {
        id: true,
        plate: true,
        make: true,
        model: true,
        category: true,
        fuelType: true,
        odometerKm: true,
        status: true,
      },
    });

    res.json(exact && q && !id ? vehicles.filter(vehicle => normalizePlate(vehicle.plate) === normalizePlate(q)) : vehicles);
  } catch (e) {
    console.error("Erreur GET /vehicles-catalog:", e);
    next(e);
  }
});

// Liste des ravitaillements
router.get("/", auth(), async (req, res, next) => {
  try {
    const scope = await buildUserScope(req.user);
    const where = {};

    if (scope.role === "DRIVER") {
      where.vehicleId = scope.assignedVehicleId || "__none__";
    } else if (scope.role === "STATION_MANAGER") {
      where.stationId = { in: scope.assignedStationIds.length ? scope.assignedStationIds : ["__none__"] };
    }

    const items = await prisma.fuelDispense.findMany({
      where,
      orderBy: { dispensedAt: "desc" },
      include: {
        station: true,
        tank: { include: { station: true } },
        vehicle: true,
        driver: true,
      }
    });
    res.json(items);
  } catch (e) { 
    console.error("Erreur GET /dispenses:", e);
    next(e); 
  }
});

// Créer un ravitaillement avec sécurité Odomètre
router.post("/", authPermission("dispenses.write"), async (req, res, next) => {
  try {
    const scope = await buildUserScope(req.user);
    const data = parseCreateDispense(req.body);

    if (scope.role === "STATION_MANAGER" && !scope.assignedStationIds.includes(data.stationId)) {
      return res.status(403).json({ message: "Forbidden: station non assignee" });
    }

    if (!data.vehicleId && !data.privateVehicle) {
      return res.status(400).json({ message: "Véhicule requis (enregistré ou privé)." });
    }
    
    const result = await prisma.$transaction(async (tx) => {
      const isPrivateFlow = !data.vehicleId && !!data.privateVehicle;
      let vehicle = null;
      const hasOdometer = data.odometerKm !== null && data.odometerKm !== undefined;

      if (!isPrivateFlow) {
        if (!hasOdometer) {
          throw Object.assign(new Error("Kilométrage requis pour un véhicule de l'entreprise."), { status: 400 });
        }
        // 1. Vérifier que le véhicule est en service et récupérer son kilométrage
        vehicle = await tx.vehicle.findUnique({ where: { id: data.vehicleId } });
        if (!vehicle) {
          throw Object.assign(new Error("Véhicule introuvable."), { status: 400 });
        }
        if (vehicle.status !== "EN_SERVICE") {
          throw Object.assign(new Error("Opération impossible : ce véhicule n'est pas en service."), { status: 400 });
        }
        if (!vehicle.fuelType) {
          throw Object.assign(new Error("Ce véhicule est enregistré sans carburant."), { status: 400 });
        }
        // 2. Bloquer si le kilométrage saisi est inférieur au kilométrage actuel
        if (data.odometerKm < vehicle.odometerKm) {
          throw Object.assign(new Error(`Index incohérent : le compteur doit être ≥ ${vehicle.odometerKm} km.`), { status: 400 });
        }
      }

      const effectiveOdometerKm = hasOdometer ? Number(data.odometerKm) : 0;

      // 3. Vérifier le stock de la cuve
      const tank = await tx.tank.findUnique({ where: { id: data.tankId }});
      if (!tank || tank.stationId !== data.stationId) {
        throw Object.assign(new Error("Cette cuve n’appartient pas à la station sélectionnée."), { status: 400 });
      }
      if (isPrivateFlow && tank.fuelType !== data.privateVehicle.fuelType) {
        throw Object.assign(new Error("Le carburant du véhicule privé ne correspond pas à la cuve."), { status: 400 });
      }
      if (tank.currentL < data.liters) {
        throw Object.assign(new Error("Stock insuffisant dans la cuve"), { status: 400 });
      }

      // 4. Enregistrement
      const dispense = await tx.fuelDispense.create({
        data: {
          stationId: data.stationId,
          tankId: data.tankId,
          vehicleId: isPrivateFlow ? null : data.vehicleId,
          privatePlate: isPrivateFlow ? String(data.privateVehicle.plate || "").trim().toUpperCase() : null,
          privateMake: isPrivateFlow ? data.privateVehicle.make || null : null,
          privateDriverName: isPrivateFlow ? data.privateVehicle.driverName || null : null,
          privateModel: isPrivateFlow ? data.privateVehicle.model || null : null,
          privateFuelType: isPrivateFlow ? data.privateVehicle.fuelType : null,
          driverId: data.driverId || null,
          liters: data.liters,
          unitPrice: await resolveUnitPrice(tank.fuelType, data.unitPrice),
          odometerKm: effectiveOdometerKm,
          dispensedAt: new Date(),
          notes: data.notes || null,
        }
      });

      // 5. Mises à jour
      const stock = await tx.tank.updateMany({
        where: { id: tank.id, currentL: { gte: data.liters } },
        data: { currentL: { decrement: data.liters } },
      });
      if (!stock.count) {
        throw Object.assign(new Error("Stock insuffisant dans la cuve"), { status: 400 });
      }
      if (!isPrivateFlow && vehicle) {
        await tx.vehicle.update({
          where: { id: data.vehicleId },
          data: { odometerKm: Math.max(Number(vehicle.odometerKm || 0), effectiveOdometerKm) },
        });
      }

      return dispense;
    });

    res.status(201).json(result);
  } catch (e) { 
    console.error("Erreur POST /dispenses:", e);
    next(e); 
  }
});

// AJOUTER CETTE ROUTE POUR LA MISE À JOUR
// Mettre à jour un ravitaillement
router.put("/:id", authPermission("dispenses.write"), async (req, res, next) => {
  try {
    const scope = await buildUserScope(req.user);
    const id = req.params.id;
    const data = parse(dispenseSchema, req.body);

    if (scope.role === "STATION_MANAGER" && !scope.assignedStationIds.includes(data.stationId)) {
      return res.status(403).json({ message: "Forbidden: station non assignee" });
    }
    
    // Vérifier si le ravitaillement existe
    const existingDispense = await prisma.fuelDispense.findUnique({
      where: { id },
      include: { vehicle: true, tank: true }
    });
    
    if (!existingDispense) {
      throw Object.assign(new Error("Ravitaillement non trouvé"), { status: 404 });
    }
    
    // Vérifier le délai de modification (30 minutes)
    const now = new Date();
    const dispenseTime = new Date(existingDispense.dispensedAt);
    const diffMinutes = (now - dispenseTime) / (1000 * 60);
    
    if (diffMinutes > 30) {
      throw Object.assign(new Error("Délai de modification dépassé (30 minutes)"), { status: 403 });
    }
    
    const result = await prisma.$transaction(async (tx) => {
      // 1. Vérifier que le véhicule est en service
      const vehicle = await tx.vehicle.findUnique({ where: { id: data.vehicleId } });
      
      if (!vehicle || vehicle.status !== "EN_SERVICE") {
        throw Object.assign(new Error("Opération impossible : ce véhicule n'est pas en service."), { status: 400 });
      }
      if (!vehicle.fuelType && vehicle.id !== existingDispense.vehicleId) {
        throw Object.assign(new Error("Ce véhicule est enregistré sans carburant."), { status: 400 });
      }

      // 2. Vérifier le kilométrage
      if (data.odometerKm < vehicle.odometerKm) {
        throw Object.assign(new Error(`Index incohérent : le compteur doit être ≥ ${vehicle.odometerKm} km.`), { status: 400 });
      }

      // 3. Calculer la différence de volume
      const volumeDiff = data.liters - existingDispense.liters;
      
      // 4. Vérifier le stock de la cuve si on augmente le volume
      if (volumeDiff > 0) {
        const tank = await tx.tank.findUnique({ where: { id: data.tankId }});
        if (tank.currentL < volumeDiff) {
          throw Object.assign(new Error("Stock insuffisant dans la cuve pour cette modification"), { status: 400 });
        }
        
        // Mettre à jour le stock de la cuve
        await tx.tank.update({ 
          where: { id: data.tankId }, 
          data: { currentL: { decrement: volumeDiff } } 
        });
      }
      
      // 5. Si on diminue le volume, remettre le carburant dans la cuve
      if (volumeDiff < 0) {
        await tx.tank.update({ 
          where: { id: data.tankId }, 
          data: { currentL: { increment: Math.abs(volumeDiff) } } 
        });
      }

      // 6. Mettre à jour le ravitaillement
      const updatedDispense = await tx.fuelDispense.update({
        where: { id },
        data: {
          ...data,
          // Ne pas modifier dispensedAt lors de la mise à jour
        }
      });

      // 7. Mettre à jour le kilométrage du véhicule
      await tx.vehicle.update({ 
        where: { id: data.vehicleId }, 
        data: { odometerKm: data.odometerKm } 
      });

      return updatedDispense;
    });

    res.json(result);
  } catch (e) { 
    console.error("Erreur PUT /dispenses/:id:", e);
    next(e); 
  }
});

// Supprimer un ravitaillement (si nécessaire)
router.delete("/:id", authPermission("dispenses.delete"), async (req, res, next) => {
  try {
    const id = req.params.id;
    
    // Vérifier si le ravitaillement existe
    const existingDispense = await prisma.fuelDispense.findUnique({
      where: { id },
      include: { vehicle: true, tank: true }
    });
    
    if (!existingDispense) {
      throw Object.assign(new Error("Ravitaillement non trouvé"), { status: 404 });
    }
    
    // Vérifier le délai de suppression (30 minutes)
    const now = new Date();
    const dispenseTime = new Date(existingDispense.dispensedAt);
    const diffMinutes = (now - dispenseTime) / (1000 * 60);
    
    if (diffMinutes > 30) {
      throw Object.assign(new Error("Délai de suppression dépassé (30 minutes)"), { status: 403 });
    }
    
    await prisma.$transaction(async (tx) => {
      // Remettre le carburant dans la cuve
      await tx.tank.update({
        where: { id: existingDispense.tankId },
        data: { currentL: { increment: existingDispense.liters } }
      });
      
      // Supprimer le ravitaillement
      await tx.fuelDispense.delete({
        where: { id }
      });
    });

    res.status(204).send();
  } catch (e) { 
    console.error("Erreur DELETE /dispenses/:id:", e);
    next(e); 
  }
});

// Contexte station pour gestionnaire mobile (station + cuves + ravitaillements du jour)
router.get("/station-context", auth(["STATION_MANAGER", "SUPER_ADMIN", "FLEET_MANAGER"]), async (req, res, next) => {
  try {
    const scope = await buildUserScope(req.user);
    const stationId = scope.assignedStationIds?.[0] || req.user.assignedStationId;
    if (!stationId) {
      return res.status(404).json({ message: "Aucune station assignée à ce compte." });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [station, todayDispenses] = await Promise.all([
      prisma.station.findUnique({
        where: { id: stationId },
        include: {
          tanks: {
            orderBy: { name: "asc" },
            select: { id: true, name: true, fuelType: true, currentL: true, lowAlertL: true, capacityL: true },
          },
        },
      }),
      prisma.fuelDispense.findMany({
        where: { stationId, dispensedAt: { gte: today } },
        orderBy: { dispensedAt: "desc" },
        take: 50,
        include: {
          vehicle: { select: { plate: true, make: true, model: true } },
          tank: { select: { name: true, fuelType: true } },
          driver: { select: { fullName: true } },
        },
      }),
    ]);

    if (!station) return res.status(404).json({ message: "Station introuvable." });

    res.json({ station, todayDispenses });
  } catch (e) {
    console.error("Erreur GET /station-context:", e);
    next(e);
  }
});

export default router;
