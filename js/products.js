// Reads products from Open Food Facts, https://openfoodfacts.github.io/openfoodfacts-server/api

import { MAX_KCAL_PER_100G } from "./nutrition.js";

const FIELDS = "code,product_name,product_name_de,brands,nutriments";
const TIMEOUT_MS = 10_000;
const KJ_PER_KCAL = 4.184;

/** The kind is "Found", "WithoutCalories", "NotFound" or "Unavailable". */
export async function lookUpProduct(barcode) {
  try {
    const url = `https://world.openfoodfacts.org/api/v3/product/${barcode}.json?lc=de&fields=${FIELDS}`;
    const answer = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), credentials: "omit", referrerPolicy: "no-referrer" });
    if (answer.status === 404) return { kind: "NotFound" };
    if (!answer.ok) return { kind: "Unavailable" };
    return parseProduct(barcode, await answer.text());
  } catch {
    return { kind: "Unavailable" };
  }
}

const textOf = (value) => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);

export function parseProduct(barcode, body) {
  let product;
  try {
    product = JSON.parse(body).product;
  } catch {
    return { kind: "Unavailable" };
  }
  if (!product) return { kind: "NotFound" };

  // Volunteers enter the data, so numbers can be missing, negative or written as text.
  const value = (key) => {
    const raw = product.nutriments?.[key];
    if ((typeof raw !== "number" && typeof raw !== "string") || String(raw).trim() === "") return null;
    const number = Number(raw);
    return Number.isFinite(number) && number >= 0 ? number : null;
  };
  const brand = textOf(textOf(product.brands)?.split(",")[0]);
  const name = textOf(product.product_name_de) ?? textOf(product.product_name);
  const kj = value("energy-kj_100g");
  const kcal = value("energy-kcal_100g") ?? (kj === null ? null : kj / KJ_PER_KCAL);
  if (kcal === null || kcal > MAX_KCAL_PER_100G || (name ?? brand) === null) {
    return { kind: "WithoutCalories", name: name ?? brand };
  }
  return {
    kind: "Found",
    food: {
      barcode,
      name: name ?? brand,
      brand: name === null ? null : brand,
      kcalPer100g: kcal,
      proteinPer100g: value("proteins_100g"),
      carbsPer100g: value("carbohydrates_100g"),
      fatPer100g: value("fat_100g"),
    },
  };
}
