// The calorie rules. The same as in the Android app, see ../../CLAUDE.md. The numbers are checked in tests/.

import { daysBetween, plusDays } from "./dates.js";

/** Pure fat. A higher number is a mistake, most often the kJ value from the label. */
export const MAX_KCAL_PER_100G = 900;

/** Energy in 1 kg of body weight. */
export const KCAL_PER_KG = 7_700;

/** Eating less than this every day is only sensible with a doctor's advice. */
export const LOW_GOAL_KCAL = 1_500;

/** A plan never asks for less than this. */
export const LOWEST_GOAL_KCAL = 1_000;

const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);
const average = (numbers) => sum(numbers) / numbers.length;
const clamp = (number, low, high) => Math.min(Math.max(number, low), high);

export const kcalFor = (kcalPer100g, grams) => (kcalPer100g * grams) / 100;

/** Calories as they are shown for one entry. */
export const displayedKcal = (kcalPer100g, grams) => Math.round(kcalFor(kcalPer100g, grams));

/** Reads a number typed with a decimal point or a decimal comma. Null for anything else. */
export function parseNumber(text) {
  const number = text.trim().replace(",", ".");
  return /^(\d+\.?\d*|\.\d+)$/.test(number) ? Number(number) : null;
}

/** 20.0 becomes "20" and 12.5 stays "12.5". */
export const formatAmount = (value) => String(Math.round(value * 10) / 10);

// The number being typed on the number pad. A suggestion, such as last time's amount, is replaced by the
// first digit that is typed. Without hasPoint, 2.150 can't mean two instead of two thousand.

export const padInput = (text) => ({ text, isSuggestion: true, hasPoint: true });
export const kcalInput = (kcal) => ({ text: String(kcal), isSuggestion: true, hasPoint: false });
export const padValue = (input) => parseNumber(input.text) ?? 0;

const MAX_DIGITS = 4;
const typed = (input, text) => ({ ...input, text, isSuggestion: false });

export function padDigit(input, digit) {
  const current = input.isSuggestion || input.text === "0" ? "" : input.text;
  return current.replace(/\D/g, "").length >= MAX_DIGITS ? input : typed(input, current + digit);
}

export function padPoint(input) {
  const current = input.isSuggestion ? "" : input.text;
  return !input.hasPoint || current.includes(".") ? input : typed(input, `${current || "0"}.`);
}

export const padDelete = (input) => typed(input, input.text.slice(0, -1) || "0");

/** A cooked meal as a whole. Water boils off or gets soaked up, so its weight differs from the raw one. */
export function pot({ kcal, rawGrams, cookedGrams, portions }) {
  const grams = cookedGrams > 0 ? cookedGrams : rawGrams;
  const kcalPer100g = grams > 0 ? (kcal / grams) * 100 : 0;
  return {
    kcal,
    rawGrams,
    cookedGrams,
    portions,
    grams,
    kcalPer100g,
    /** In whole grams, like a kitchen scale shows it. */
    portionGrams: Math.round(grams / portions),
    /** Fewer grams than the food could possibly weigh, so most likely a typing mistake. */
    isTooLight: kcalPer100g > MAX_KCAL_PER_100G,
  };
}

const FASTEST_KG_PER_WEEK = { Cut: 1, Bulk: 0.5 };

/** Losing or gaining changeKg in a number of weeks. The kind is "Cut" or "Bulk". */
export function weightPlan({ kind, startDate, startKg, changeKg, weeks }) {
  const sign = kind === "Cut" ? -1 : 1;
  const dailyChangeKcal = (sign * changeKg * KCAL_PER_KG) / (weeks * 7);
  /** A straight line from the start to the target. After the end it stays at the target. */
  const expectedKg = (date) => startKg + sign * changeKg * clamp(daysBetween(startDate, date) / (weeks * 7), 0, 1);
  return {
    kind,
    startDate,
    startKg,
    changeKg,
    weeks,
    endDate: plusDays(startDate, weeks * 7),
    endKg: startKg + sign * changeKg,
    kgPerWeek: changeKg / weeks,
    dailyChangeKcal,
    isFast: changeKg / weeks > FASTEST_KG_PER_WEEK[kind],
    gentlerWeeks: Math.ceil(changeKg / FASTEST_KG_PER_WEEK[kind]),
    expectedKg,
    /** Kilograms ahead of the plan, or behind it if negative. */
    kgAhead: (kg, date) => sign * (kg - expectedKg(date)),
    /** What to eat per day, rounded to 10 kcal. */
    goalKcal: (burnedKcal) => Math.max(Math.round((burnedKcal + dailyChangeKcal) / 10) * 10, LOWEST_GOAL_KCAL),
    /** Too much weight in too little time, so that hardly anything could be eaten. */
    isImpossible: (burnedKcal) => burnedKcal + dailyChangeKcal < LOWEST_GOAL_KCAL,
  };
}

/**
 * The average of the seven days before today. Today never counts, because it isn't finished. Days without a
 * value are left out. Without any day there is no average. kcalPerDay is a Map.
 */
export function sevenDayAverage(kcalPerDay, today) {
  const days = [1, 2, 3, 4, 5, 6, 7].map((ago) => kcalPerDay.get(plusDays(today, -ago))).filter((kcal) => kcal != null);
  return days.length === 0 ? null : Math.round(average(days));
}

/** Whether a weight is probably a typing mistake, judged by the entry closest in time. */
export function isUnlikelyWeight(kg, date, others) {
  if (!(kg >= 30 && kg <= 300)) return true;
  let nearest = null;
  for (const [day, otherKg] of others) {
    const distance = Math.abs(daysBetween(day, date));
    if (nearest === null || distance < nearest.distance) nearest = { distance, kg: otherKg };
  }
  return nearest !== null && Math.abs(kg - nearest.kg) > 5;
}

// What the weight says about the calories really burned. Whatever was eaten and not burned shows up as
// weight. Water moves the weight from day to day by more than fat does, so this stays an estimate with a
// range, and needs a few weeks to become useful.

export const LONGEST_DAYS = 28;
export const SHORTEST_DAYS = 7;
export const MIN_WEIGHTS = 5;

/** With less than this share of the days logged, the average eaten says too little. */
const MIN_SHARE_LOGGED = 0.7;
const MIN_SHARE_TRACKED = 0.5;

/** How far off a watch or phone typically is. */
const TRACKER_ERROR_KCAL = 300;
const MAX_DIFFERENCE_KCAL = 1_000;

/** Body weight scatters at least this much, even if a few entries happen to lie on a line. */
const MIN_SCATTER_KG = 0.5;

/** One day's water is partly still there the next day. Simulated weights gave this factor. */
const LINGERING_WATER = 1.4;

/** The water comes on evenly over two weeks. */
const WATER_DAYS = 14;

/** The part of a known water change that is there on a day, from 0 to 1. */
const waterShare = (water, date) => clamp(daysBetween(water.since, date) / WATER_DAYS, 0, 1);

/** The straight line that fits the points best, and the typical distance of a point from it. */
function fitLine(points) {
  const meanX = average(points.map(([x]) => x));
  const meanY = average(points.map(([, y]) => y));
  const spread = sum(points.map(([x]) => (x - meanX) ** 2));
  const slope = sum(points.map(([x, y]) => (x - meanX) * (y - meanY))) / spread;
  const scatter = Math.sqrt(sum(points.map(([x, y]) => (y - (meanY + slope * (x - meanX))) ** 2)) / (points.length - 2));
  return { spread, slope, scatter };
}

/**
 * Uses as many of the last 28 days as have both weights and calories. The Maps go from a day to its number.
 * typedBurnKcal stands in if there are too few days with calories burned.
 */
export function estimateBurn({ today, weights, eatenKcal, trackedKcal = new Map(), typedBurnKcal = null, water = null }) {
  for (let length = LONGEST_DAYS; length >= SHORTEST_DAYS; length--) {
    const start = plusDays(today, -length);
    const used = [...weights].filter(([date]) => date >= start && date <= today);
    const balance = balanceFrom(used, eatenKcal, trackedKcal, typedBurnKcal, water);
    if (balance) return balance;
  }
  const start = plusDays(today, -LONGEST_DAYS);
  return {
    isEnough: false,
    weights: [...weights.keys()].filter((date) => date >= start && date <= today).length,
    loggedDays: [...eatenKcal.keys()].filter((date) => date >= start && date < today).length,
  };
}

function balanceFrom(weights, eatenKcal, trackedKcal, typedBurnKcal, water) {
  if (weights.length < MIN_WEIGHTS) return null;
  const dates = weights.map(([date]) => date).sort();
  const first = dates[0];
  const last = dates.at(-1);
  const days = daysBetween(first, last);
  // What is eaten on a day shows on the scale the next morning, so the last day doesn't count.
  const between = (perDay) => [...perDay].filter(([date]) => date >= first && date < last).map(([, kcal]) => kcal);
  const eaten = between(eatenKcal);
  if (days < SHORTEST_DAYS || eaten.length < days * MIN_SHARE_LOGGED) return null;
  const tracked = between(trackedKcal);

  const waterKg = water ? (water.fromKg + water.toKg) / 2 : 0;
  const line = fitLine(
    weights.map(([date, kg]) => [daysBetween(first, date), kg - (water ? waterKg * waterShare(water, date) : 0)]),
  );
  const scatterError = (LINGERING_WATER * Math.max(MIN_SCATTER_KG, line.scatter)) / Math.sqrt(line.spread);
  const waterError = water
    ? (Math.abs(water.toKg - water.fromKg) / 2) *
      fitLine(weights.map(([date]) => [daysBetween(first, date), waterShare(water, date)])).slope
    : 0;

  const eatenAverage = Math.round(average(eaten));
  const errorKcal = Math.round(Math.hypot(scatterError, waterError) * KCAL_PER_KG);
  const tracker = tracked.length < days * MIN_SHARE_TRACKED ? typedBurnKcal : Math.round(average(tracked));
  /** Eaten more (positive) or less (negative) than burned, per day. */
  const surplusKcal = Math.round(line.slope * KCAL_PER_KG);
  const burnedKcal = eatenAverage - surplusKcal;
  const isImplausible = tracker !== null && Math.abs(burnedKcal - tracker) > MAX_DIFFERENCE_KCAL;
  const trust = TRACKER_ERROR_KCAL ** 2 / (TRACKER_ERROR_KCAL ** 2 + errorKcal ** 2);
  return {
    isEnough: true,
    days,
    eatenKcal: eatenAverage,
    kgPerWeek: line.slope * 7,
    /** The real value is within this distance in about two of three cases. */
    errorKcal,
    /** What the tracker said for the same days, on average. */
    trackedKcal: tracker,
    surplusKcal,
    burnedKcal,
    /** So far apart that food is missing or something was mistyped, rather than the tracker being off. */
    isImplausible,
    /** How much to add to what the tracker says. The narrower the range, the closer to the full difference. */
    correctionKcal: tracker === null || isImplausible ? 0 : Math.round(trust * (burnedKcal - tracker)),
  };
}
