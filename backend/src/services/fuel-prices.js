import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import { z } from "zod";

const directory = new URL("../../data/", import.meta.url);
const file = new URL("fuel-prices.json", directory);
const price = z.number().finite().nonnegative().nullable();

export const fuelPricesSchema = z.object({
  DIESEL: price,
  SUPER: price,
  LUBRIFIANT: price,
  HUILE: price,
}).strict();

export async function readFuelPrices() {
  try {
    return fuelPricesSchema.parse(JSON.parse(await fs.readFile(file, "utf8")));
  } catch (error) {
    if (error.code === "ENOENT") return { DIESEL: null, SUPER: null, LUBRIFIANT: null, HUILE: null };
    throw error;
  }
}

export async function saveFuelPrices(prices) {
  await fs.mkdir(directory, { recursive: true });
  const staged = new URL(`fuel-prices-${randomUUID()}.tmp`, directory);
  try {
    await fs.writeFile(staged, JSON.stringify(prices, null, 2), { flag: "wx", mode: 0o600 });
    await fs.rename(staged, file);
  } finally {
    await fs.rm(staged, { force: true });
  }
}

export async function resolveUnitPrice(fuelType, unitPrice) {
  return unitPrice ?? (await readFuelPrices())[fuelType] ?? null;
}
