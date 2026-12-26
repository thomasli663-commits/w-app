// The same checks as in the Android app's CalorieMathTest, PadInputTest, PotTest, WeightPlanTest and EnergyBalanceTest.

import assert from "node:assert/strict";
import { test } from "node:test";
import { axisTicks } from "../js/charts.js";
import { daysBetween, plusDays } from "../js/dates.js";
import {
  KCAL_PER_KG,
  displayedKcal,
  estimateBurn,
  formatAmount,
  isUnlikelyWeight,
  kcalFor,
  kcalInput,
  padDelete,
  padDigit,
  padInput,
  padPoint,
  padValue,
  parseNumber,
  pot,
  sevenDayAverage,
  weightPlan,
} from "../js/nutrition.js";

const near = (actual, expected, distance = 1e-9) => assert.ok(Math.abs(actual - expected) <= distance, `${actual} is not ${expected}`);

test("calories are per 100 g and rounded for display only", () => {
  near(kcalFor(372, 50), 186);
  near(kcalFor(501.5, 12.5), 62.6875);
  assert.deepEqual([displayedKcal(501.5, 12.5), displayedKcal(1, 50), displayedKcal(1, 49)], [63, 1, 0]);
});

test("numbers can have a decimal point or comma, anything else is not a number", () => {
  assert.deepEqual(["12.5", " 12,5 ", "0"].map(parseNumber), [12.5, 12.5, 0]);
  for (const text of ["", " ", ",", "1,2,3", "-5", "abc", "NaN", "Infinity"]) assert.equal(parseNumber(text), null, text);
});

const type = (input, keys) =>
  [...keys].reduce((typed, key) => (key === "." ? padPoint(typed) : key === "<" ? padDelete(typed) : padDigit(typed, key)), input);

test("the number pad", () => {
  const typed = { 20: "20", "12.5": "12.5", ".5": "0.5", "1.2.5": "1.25", "005": "5", "125<": "12", "<": "10", "5<<": "0", 12345: "1234", "123.45": "123.4" };
  for (const [keys, text] of Object.entries(typed)) assert.equal(type(padInput("100"), keys).text, text, keys);
  assert.equal(padValue(type(padInput("100"), "12.")), 12);
  assert.equal(type(kcalInput(0), "2.150").text, "2150");
  assert.deepEqual([20, 12.5, 374.28, 374.96].map(formatAmount), ["20", "12.5", "374.3", "375"]);
});

test("a pot of curry", () => {
  const curry = { kcal: 4226, rawGrams: 2770, cookedGrams: 3000, portions: 6 };
  near(pot(curry).kcalPer100g, 140.8667, 1e-4);
  assert.equal(pot(curry).portionGrams, 500);
  assert.equal(displayedKcal(pot(curry).kcalPer100g, 500), 704);
  for (const cookedGrams of [null, 0]) near(pot({ ...curry, cookedGrams }).kcalPer100g, 152.5632, 1e-4);
  assert.equal(pot({ ...curry, portions: 7 }).portionGrams, 429);
  assert.equal(pot({ kcal: 0, rawGrams: 0, cookedGrams: null, portions: 1 }).kcalPer100g, 0);
  assert.deepEqual([pot(curry).isTooLight, pot({ ...curry, cookedGrams: 300 }).isTooLight], [false, true]);
});

const start = "2026-12-01";
const plan = (values) => weightPlan({ kind: "Cut", startDate: start, startKg: 80, changeKg: 5, weeks: 10, ...values });

test("losing 5 kg in 10 weeks takes 550 kcal a day", () => {
  near(plan().dailyChangeKcal, -550);
  assert.deepEqual([plan().goalKcal(2700), plan().goalKcal(2734), plan().endKg, plan().endDate], [2150, 2180, 75, "2027-02-09"]);
  const bulk = plan({ kind: "Bulk", changeKg: 2 });
  assert.deepEqual([bulk.goalKcal(2700), bulk.endKg], [2920, 82]);
});

test("no plan asks for less than 1,000 kcal", () => {
  const steep = plan({ weeks: 2 });
  assert.deepEqual([steep.isImpossible(2750), steep.goalKcal(2750), plan().isImpossible(2750)], [true, 1000, false]);
});

test("the plan is a straight line, and stays at the target afterwards", () => {
  [[-3, 80], [0, 80], [7, 79.5], [70, 75], [140, 75]].forEach(([days, kg]) => near(plan().expectedKg(plusDays(start, days)), kg));
  near(plan().kgAhead(79, plusDays(start, 7)), 0.5);
  near(plan({ kind: "Bulk" }).kgAhead(81, plusDays(start, 7)), 0.5);
});

test("a fast plan suggests more weeks", () => {
  assert.deepEqual([plan().isFast, plan({ weeks: 5 }).isFast, plan({ weeks: 4 }).isFast, plan({ weeks: 4 }).gentlerWeeks], [false, false, true, 5]);
  const bulk = plan({ kind: "Bulk", changeKg: 2.5, weeks: 4 });
  assert.deepEqual([bulk.isFast, bulk.gentlerWeeks], [true, 5]);
});

const today = "2026-12-25";
const ago = (days) => plusDays(today, -days);

test("the average uses the seven days before today and leaves out empty ones", () => {
  assert.equal(sevenDayAverage(new Map([[today, 500], [ago(1), 2000], [ago(3), 2301], [ago(7), 2600], [ago(8), 9000]]), today), 2300);
  assert.equal(sevenDayAverage(new Map([[today, 500], [ago(8), 9000]]), today), null);
});

test("a weight far from the closest entry is unlikely", () => {
  const others = new Map([[start, 80], [plusDays(start, 60), 72]]);
  assert.deepEqual([[76, 2], [72, 2], [72, 58]].map(([kg, days]) => isUnlikelyWeight(kg, plusDays(start, days), others)), [false, true, false]);
  assert.deepEqual([7.9, 798, 120].map((kg) => isUnlikelyWeight(kg, start, new Map())), [true, true, false]);
});

const lastDays = (days, value, withToday = false) =>
  new Map(Array.from({ length: days + (withToday ? 1 : 0) }, (_, i) => [ago(days - i), value(i)]));
const weights = (days, kcalPerDay, extraKg = () => 0) => lastDays(days, (i) => 80 + (kcalPerDay / KCAL_PER_KG) * i + extraKg(i), true);
const estimate = (weight, eatenDays, more = {}) =>
  estimateBurn({ today, weights: weight, eatenKcal: eatenDays instanceof Map ? eatenDays : lastDays(eatenDays, () => 2200), ...more });

test("the weight shows what is really burned", () => {
  const balance = estimate(weights(14, -500), 14, { trackedKcal: lastDays(14, () => 2900) });
  assert.deepEqual([balance.days, balance.surplusKcal, balance.burnedKcal, balance.trackedKcal], [14, -500, 2700, 2900]);
  near(balance.kgPerWeek, -0.4545, 0.001);
  assert.ok(balance.correctionKcal >= -120 && balance.correctionKcal <= -60);
});

test("more days make the range narrower and the correction stronger", () => {
  const all = [7, 14, 21, 28].map((days) => estimate(weights(days, -500), days, { typedBurnKcal: 2900 }));
  for (let i = 1; i < all.length; i++) {
    assert.ok(all[i].errorKcal < all[i - 1].errorKcal);
    assert.ok(all[i].correctionKcal < all[i - 1].correctionKcal);
  }
  assert.ok(all.at(-1).errorKcal < 150 && all.at(-1).correctionKcal < -150);
});

test("known water is taken out and makes the range wider", () => {
  const withCreatine = weights(14, -500, (day) => (1.5 * day) / 14);
  const fooled = estimate(withCreatine, 14);
  assert.equal(fooled.surplusKcal, 325);
  const corrected = estimate(withCreatine, 14, { water: { since: ago(14), fromKg: 1, toKg: 2 } });
  assert.equal(corrected.surplusKcal, -500);
  near(Math.sqrt(corrected.errorKcal ** 2 - fooled.errorKcal ** 2), 275, 2);
  assert.deepEqual(estimate(weights(14, -500), 14, { water: { since: ago(60), fromKg: 1, toKg: 2 } }), estimate(weights(14, -500), 14));
  const lost = weights(14, -300, (day) => (-1.5 * day) / 14);
  assert.equal(estimate(lost, 14, { water: { since: ago(14), fromKg: -1, toKg: -2 } }).surplusKcal, -300);
});

test("ten days are enough, a few are not", () => {
  assert.equal(estimate(lastDays(10, () => 80), 10).isEnough, true);
  const few = estimate(lastDays(5, () => 80, true), lastDays(5, () => 2200, true));
  assert.deepEqual(few, { isEnough: false, weights: 6, loggedDays: 5 });
});

test("an old weight without calories is left out, and today's calories don't count", () => {
  const balance = estimate(new Map([...weights(14, -500), [ago(27), 95]]), new Map([...lastDays(14, () => 2200), [today, 300]]));
  assert.deepEqual([balance.surplusKcal, balance.days, balance.eatenKcal], [-500, 14, 2200]);
});

test("the typed number stands in for too few tracked days, and an impossible one corrects nothing", () => {
  const tracked = (days, typedBurnKcal) => estimate(weights(14, -500), 14, { trackedKcal: lastDays(days, () => 2900), typedBurnKcal }).trackedKcal;
  assert.deepEqual([tracked(7, 2500), tracked(3, 2500), tracked(3, null)], [2900, 2500, null]);
  const typed = (typedBurnKcal) => estimate(weights(14, -500), 14, { typedBurnKcal });
  assert.equal(typed(null).correctionKcal, 0);
  assert.deepEqual([typed(2900).isImplausible, typed(4000).isImplausible, typed(4000).correctionKcal], [false, true, 0]);
});

test("the ticks of an axis are round numbers around the values", () => {
  assert.deepEqual(axisTicks(78.6, 79.9), [78.5, 79, 79.5, 80]);
  assert.deepEqual(axisTicks(75, 80), [74, 76, 78, 80]);
  assert.deepEqual(axisTicks(-840, 120), [-1000, -500, 0, 500]);
  assert.deepEqual(axisTicks(80, 80), [80, 80.5]);
  for (const low of [-9000, -432, 0, 48.7, 80]) {
    for (const size of [0, 0.3, 3, 17, 240, 9999]) {
      const ticks = axisTicks(low, low + size);
      assert.ok(ticks.length >= 2 && ticks.length <= 5 && ticks[0] <= low && ticks.at(-1) >= low + size, String(ticks));
    }
  }
});

test("days are counted across summer time and leap years", () => {
  assert.equal(daysBetween("2026-03-28", "2026-03-30"), 2);
  assert.equal(plusDays("2028-02-28", 2), "2028-03-01");
});
