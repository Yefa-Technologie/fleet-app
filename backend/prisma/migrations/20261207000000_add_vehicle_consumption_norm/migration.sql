ALTER TABLE "Vehicle" ADD COLUMN "consumptionNormL100km" DOUBLE PRECISION;

ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_consumption_norm_positive"
CHECK ("consumptionNormL100km" > 0 AND "consumptionNormL100km" < 'Infinity'::DOUBLE PRECISION);
