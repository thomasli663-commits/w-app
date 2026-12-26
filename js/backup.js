// One file with everything in it. The Android app writes the same file, so it also moves the data to the iPhone.

import { isDate } from "./dates.js";

const FORMAT = 1;

const text = (value) => typeof value === "string";
const number = (value) => typeof value === "number" && Number.isFinite(value);
const whole = (value) => Number.isInteger(value);
const day = (value) => text(value) && isDate(value);
const time = (value) => text(value) && /^\d{2}:\d{2}/.test(value);
const kind = (value) => value === "Cut" || value === "Bulk";
/** The Android app's database writes 0 and 1. */
const yesOrNo = (value) => value === true || value === false || value === 0 || value === 1;
const optional = (check) => Object.assign((value) => value === null || value === undefined || check(value), { isOptional: true });

const COLUMNS = {
  foods: {
    id: whole,
    barcode: optional(text),
    name: text,
    brand: optional(text),
    kcalPer100g: number,
    proteinPer100g: optional(number),
    carbsPer100g: optional(number),
    fatPer100g: optional(number),
    lastGrams: optional(number),
    lastUsedAt: whole,
    basicCode: optional(text),
  },
  entries: {
    id: whole,
    date: day,
    time,
    foodId: optional(whole),
    mealId: optional(whole),
    name: text,
    kcalPer100g: number,
    grams: number,
    fixedKcal: optional(whole),
    isQuick: yesOrNo,
  },
  meals: {
    id: whole,
    name: text,
    cookedGrams: optional(number),
    portions: whole,
    lastUsedAt: whole,
    typedKcalPer100g: optional(number),
    lastGrams: optional(number),
  },
  ingredients: { id: whole, mealId: whole, foodId: whole, name: text, kcalPer100g: number, grams: number },
  settings: {
    id: whole,
    dailyGoalKcal: optional(whole),
    typedBurnKcal: optional(whole),
    burnFromDays: yesOrNo,
    correctBurn: yesOrNo,
    planSetsGoal: yesOrNo,
    mealsOnToday: yesOrNo,
    plan_kind: optional(kind),
    plan_startDate: optional(day),
    plan_startKg: optional(number),
    plan_changeKg: optional(number),
    plan_weeks: optional(whole),
    water_since: optional(day),
    water_fromKg: optional(number),
    water_toKg: optional(number),
    // Only the iPhone has this one.
    restingKcal: optional(whole),
  },
  weights: { date: day, kg: number },
  burned_days: { date: day, kcal: whole, isTyped: yesOrNo, activeKcal: optional(whole) },
};

export const BACKUP_TABLES = [...Object.keys(COLUMNS), "photos"];

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let characters = "";
  for (let i = 0; i < bytes.length; i += 0x8000) characters += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(characters);
}

const fromBase64 = (characters) => Uint8Array.from(atob(characters), (character) => character.charCodeAt(0)).buffer;

/** Every row of every table, as it is in the store. */
export const allRows = (store) => Object.fromEntries(BACKUP_TABLES.map((table) => [table, store.all(table)]));

export function writeBackup(store, { savedAt, savedBy }) {
  const { photos, ...tables } = allRows(store);
  return JSON.stringify({
    app: "W app",
    format: FORMAT,
    savedAt,
    savedBy,
    tables,
    photos: photos.sort((a, b) => a.id - b.id).map(({ id, bytes }) => ({ id, data: toBase64(bytes) })),
  });
}

/** The message says what to do. */
export class BackupError extends Error {}

const DAMAGED = "This backup is damaged or not complete, so nothing was changed. Save it again and try once more.";

/** Checks everything before anything is changed, because a restore takes the place of what is there. */
export function readBackup(content) {
  let file;
  try {
    file = JSON.parse(content);
  } catch {
    throw new BackupError("This isn't a W app backup. Choose the file whose name starts with “w-app-backup”.");
  }
  if (file?.app !== "W app") {
    throw new BackupError("This isn't a W app backup. Choose the file whose name starts with “w-app-backup”.");
  }
  if (file.format > FORMAT) throw new BackupError("This backup is from a newer version. Close W app completely, open it again, and retry.");

  const rows = {};
  for (const [table, columns] of Object.entries(COLUMNS)) {
    const list = file.tables?.[table];
    if (!Array.isArray(list)) throw new BackupError(DAMAGED);
    rows[table] = list.map((row) => {
      const read = {};
      for (const [column, check] of Object.entries(columns)) {
        const value = row?.[column];
        if (!check(value)) throw new BackupError(DAMAGED);
        read[column] = check === yesOrNo ? Boolean(value) : (value ?? null);
      }
      return read;
    });
  }
  try {
    rows.photos = (file.photos ?? []).map(({ id, data }) => {
      if (!whole(id)) throw new BackupError(DAMAGED);
      return { id, bytes: fromBase64(data) };
    });
  } catch {
    throw new BackupError(DAMAGED);
  }
  return { savedAt: file.savedAt, savedBy: file.savedBy, rows };
}

/** What is in it, in the order it is shown. */
export function countRows(rows) {
  const eatenOn = new Set(rows.entries.map((entry) => entry.date));
  return [
    ["Things eaten", rows.entries.length],
    ["Days with food", eatenOn.size],
    ["Foods", rows.foods.length],
    ["Preset meals", rows.meals.filter((meal) => meal.name !== "" || meal.typedKcalPer100g != null).length],
    ["Weights", rows.weights.length],
    ["Days with calories burned", rows.burned_days.length],
    ["Photos", rows.photos.length],
  ];
}
