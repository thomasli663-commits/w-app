// The same checks as in the Android app's FoodLogTest and BodyLogTest, and what only the iPhone does.

import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { BackupError, allRows, countRows, readBackup, writeBackup } from "../js/backup.js";
import { plusDays } from "../js/dates.js";
import { basicFoodSearch } from "../js/food-search.js";
import { createLog, entryKcal, isQuick } from "../js/log.js";
import { openStore } from "../js/store.js";

const BARCODE = "20003166";
const OATS = { barcode: BARCODE, name: "Haferflocken", brand: "Crownfield", kcalPer100g: 372 };
const BASIC = "C352000\tWhite rice, raw\tReis poliert, roh\t351\t7.9\t77.1\t0.6\nC352032\tWhite rice, boiled\tReis poliert, gekocht\t117\t3.3\t24.8\t";
const TODAY = "2026-12-25";
const ago = (days) => plusDays(TODAY, -days);

let databases = 0;
let store, log, lookups, answer, now;
beforeEach(async () => {
  store = await openStore({ name: `test-${++databases}` });
  lookups = [];
  answer = { kind: "Found", food: OATS };
  now = new Date(2026, 11, 25, 12, 30, 20);
  const lookUp = async (barcode) => {
    lookups.push(barcode);
    return answer;
  };
  log = createLog(store, { lookUp, searchBasicFoods: basicFoodSearch(BASIC), now: () => now });
});

const entries = (date = log.today()) => log.entriesOn(date);
const oats = () => log.food(log.insertFood(OATS).id);

test("a product is only looked up once, also with a zero in front, and corrections stay", async () => {
  const { food } = await log.findByBarcode(BARCODE);
  assert.equal((await log.findByBarcode(`0${BARCODE}`)).food.id, food.id);
  assert.deepEqual(lookups, [BARCODE]);
  log.correctFood(food.id, "Oats", 360);
  assert.equal((await log.findByBarcode(BARCODE)).food.kcalPer100g, 360);
});

test("a product that isn't found is not saved", async () => {
  for (const kind of ["NotFound", "Unavailable", "WithoutCalories"]) {
    answer = { kind };
    assert.equal((await log.findByBarcode(BARCODE)).kind, kind);
  }
  assert.equal(store.all("foods").length, 0);
});

test("a basic food is saved once, and becomes one of your own foods when it's eaten", () => {
  const [raw, boiled] = log.search("rice").basic.map(({ food }) => food);
  assert.deepEqual([raw.name, boiled.name, boiled.kcalPer100g], ["White rice, raw", "White rice, boiled", 117]);
  const id = log.keep(boiled);
  assert.equal(log.keep(boiled), id);
  assert.equal(log.search("").own.length, 0);
  log.correctFood(id, boiled.name, 120);
  assert.equal(log.search("reis").basic.at(-1).food.kcalPer100g, 120);
  log.eat(log.food(id), 250);
  assert.deepEqual([log.search("").own[0].id, log.search("reis").own[0].id], [id, id]);
  assert.deepEqual(log.search("reis").basic.map(({ food }) => food.name), ["White rice, raw"]);
});

test("eating logs an entry for today and remembers the amount, undo keeps corrections", () => {
  const food = oats();
  const undo = log.eat(food, 50);
  const [entry] = entries();
  assert.deepEqual([entry.date, entry.time, entry.name, entry.kcalPer100g, entry.grams], [TODAY, "12:30", "Haferflocken", 372, 50]);
  assert.equal(log.food(food.id).lastGrams, 50);
  log.correctFood(food.id, "Haferflocken", 360);
  undo();
  assert.deepEqual([entries().length, log.food(food.id).lastGrams, log.food(food.id).kcalPer100g], [0, null, 360]);
});

test("changing or deleting a food never changes past entries", () => {
  const food = oats();
  log.eat(food, 50);
  const before = entries();
  log.correctFood(food.id, "Oats", 100);
  const undo = log.deleteFood(log.food(food.id));
  assert.deepEqual([entries(), log.food(food.id)], [before, null]);
  undo();
  assert.equal(log.food(food.id).name, "Oats");
});

test("an entry can be changed and deleted, both with undo", () => {
  log.eat(oats(), 50);
  const [entry] = entries();
  const undoChange = log.changeEntry(entry, { grams: 80 });
  assert.equal(entries()[0].grams, 80);
  undoChange();
  const undoDelete = log.deleteEntry(entry);
  assert.equal(entries().length, 0);
  undoDelete();
  assert.deepEqual(entries(), [entry]);
});

test("a new day starts empty at midnight", () => {
  now = new Date(2026, 11, 25, 23, 59);
  log.eat(oats(), 50);
  now = new Date(2026, 11, 26, 0, 1);
  assert.deepEqual([log.today(), entries().length, entries(TODAY).length], ["2026-12-26", 0, 1]);
});

function curry() {
  const id = log.createMeal();
  log.changeMeal(id, { name: "Curry" });
  log.addIngredient(id, log.insertFood({ name: "Rice", kcalPer100g: 350 }), 400);
  log.addIngredient(id, log.insertFood({ name: "Chicken", kcalPer100g: 110 }), 1000);
  log.changeMeal(id, { cookedGrams: 2000, portions: 4 });
  return id;
}

test("eating a meal logs its calories per 100 g of the cooked pot", () => {
  const id = curry();
  const undo = log.eatMeal(log.meal(id), 480);
  const [entry] = entries();
  assert.deepEqual([entry.name, entry.mealId, entry.kcalPer100g, entry.grams], ["Curry", id, 125, 480]);
  undo();
  assert.deepEqual([entries().length, log.meal(id).row.lastUsedAt], [0, 0]);
  assert.equal(log.search("rice").own[0].lastGrams, null);
});

test("a meal with typed calories needs no ingredients, and a blank one is used again", () => {
  const id = log.createMeal();
  assert.equal(log.createMeal(), id);
  log.changeMeal(id, { name: "Curry", typedKcalPer100g: 110 });
  const undo = log.eatMeal(log.meal(id), 430);
  assert.deepEqual([entryKcal(entries()[0]), log.meal(id).lastGrams], [473, 430]);
  undo();
  assert.deepEqual([entries().length, log.meal(id).lastGrams], [0, null]);
});

test("a corrected food also corrects its meals, a recipe never changes past entries, and undo brings all back", () => {
  const id = curry();
  log.eatMeal(log.meal(id), 500);
  const eaten = entries();
  const rice = log.meal(id).ingredients.find(({ name }) => name === "Rice");
  log.correctFood(rice.foodId, "Rice", 360);
  assert.equal(log.meal(id).kcalPer100g, 127);
  const before = log.meal(id);
  log.deleteIngredient(before.ingredients[0])();
  log.changeIngredient(before.ingredients[0], { grams: 500 })();
  const undo = log.deleteMeal(before);
  assert.deepEqual([log.meal(id), entries()], [null, eaten]);
  undo();
  assert.deepEqual(log.meal(id), before);
});

test("quick calories are separate from the calories of the whole day", () => {
  log.eatCalories("Cake", 500);
  assert.equal(log.wholeDay(TODAY), null);
  const undoFirst = log.setWholeDay(TODAY, 2310);
  const undoChange = log.setWholeDay(TODAY, 2130);
  assert.equal(log.eatenPerDay(TODAY, TODAY).get(TODAY), 2630);
  undoChange();
  assert.equal(log.wholeDay(TODAY).fixedKcal, 2310);
  undoFirst();
  assert.ok(entries().every(isQuick));
});

test("everything is logged to the day that is shown", () => {
  const food = oats();
  log.show(ago(1));
  log.eat(food, 50);
  log.show(TODAY);
  log.eat(food, 60);
  log.show(plusDays(TODAY, 1));
  assert.deepEqual([entries(ago(1))[0].grams, entries()[0].grams, log.earlierDay], [50, 60, null]);
});

const CUT = { kind: "Cut", startDate: TODAY, startKg: 80, changeKg: 5, weeks: 10 };

test("the plan sets the goal once the burned calories are known, and a typed goal takes over", () => {
  assert.equal(log.goal(), null);
  log.setDailyGoal(2000);
  log.setPlan(CUT, true);
  assert.deepEqual(log.goal(), { kcal: 2000, isFromPlan: false });
  log.setTypedBurn(2700);
  assert.deepEqual(log.goal(), { kcal: 2150, isFromPlan: true });
  const undo = log.setPlan(null, false);
  assert.equal(log.plan(), null);
  undo();
  assert.deepEqual(log.goal(), { kcal: 2150, isFromPlan: true });
  log.setDailyGoal(1900);
  assert.deepEqual([log.goal(), log.plan().weeks], [{ kcal: 1900, isFromPlan: false }, 10]);
});

test("a day has one weight, and every change can be undone", () => {
  const undoFirst = log.saveWeight(TODAY, 78);
  const undoChange = log.saveWeight(TODAY, 79.8);
  undoChange();
  log.deleteWeight(log.weights()[0])();
  log.saveWeight(ago(9), 80);
  assert.deepEqual(log.weights().map(({ kg }) => kg), [80, 78]);
  undoFirst();
  assert.deepEqual(log.weights().map(({ kg }) => kg), [80]);
});

test("days typed in count as an average, and undo goes back to the one number", () => {
  log.setTypedBurn(2500);
  const undo = log.saveBurned(ago(1), 2900);
  assert.deepEqual([log.burn().kcal, log.burn().isAverage], [2900, true]);
  undo();
  assert.deepEqual([log.burn().kcal, log.burn().isAverage], [2500, false]);
});

test("without a day in the last week, the last ones there are stand in", () => {
  for (let day = 10; day < 20; day++) log.saveBurned(ago(day), day < 17 ? 2600 : 4000);
  assert.deepEqual([log.burn().kcal, log.burn().until], [2600, ago(10)]);
});

test("two weeks filled in correct the goal", () => {
  for (let day = 0; day <= 14; day++) {
    log.saveWeight(ago(day), 79 + (day * 500) / 7700);
    if (day === 0) continue;
    log.setWholeDay(ago(day), 2200);
    log.saveBurned(ago(day), 2900);
  }
  log.setPlan(CUT, true);
  assert.deepEqual([log.estimate().burnedKcal, log.estimate().trackedKcal], [2700, 2900]);
  assert.ok(log.burn().correctionKcal < -50 && log.goal().kcal < 2350);
  log.changeSettings({ correctBurn: false });
  assert.equal(log.goal().kcal, 2350);
});

test("active calories and the ones at rest are the total, and full days stay", () => {
  store.put("burned_days", { date: ago(3), kcal: 2700, isTyped: false });
  store.put("burned_days", { date: ago(2), kcal: 2600, isTyped: false });
  log.saveBurned(ago(1), 3000);
  const active = new Map([[ago(4), 500], [ago(3), 800], [ago(2), 690]]);
  assert.equal(log.restingFrom(active), 1910);
  assert.equal(log.restingFrom(new Map([[ago(4), 500]])), null);

  const before = store.all("burned_days").sort((a, b) => (a.date < b.date ? -1 : 1));
  const undo = log.saveActive(active, 1900);
  assert.deepEqual([4, 3, 2, 1].map((day) => log.burnedDay(ago(day)).kcal), [2400, 2700, 2600, 3000]);
  assert.equal(log.settings().burnFromDays, true);
  log.saveActive(new Map([[ago(4), 520]]), 1900);
  assert.equal(log.burnedDay(ago(4)).kcal, 2420);
  log.saveActive(new Map(), 2000);
  assert.deepEqual([4, 3].map((day) => log.burnedDay(ago(day)).kcal), [2520, 2700]);
  undo();
  assert.deepEqual(store.all("burned_days").sort((a, b) => (a.date < b.date ? -1 : 1)), before);
});

const fixture = () => readFileSync(new URL("android-backup.json", import.meta.url), "utf8");

test("a file from the Android app is read completely", async () => {
  const { rows, savedBy } = readBackup(fixture());
  assert.equal(savedBy, "Android 0.11");
  store.replaceAll(rows);
  await store.saved();
  assert.deepEqual(countRows(rows).map(([, count]) => count), [4, 2, 3, 2, 1, 2, 1]);
  assert.deepEqual(entries().map((entry) => [entry.name, entryKcal(entry)]).sort(), [["Cake", 300], ["Curry", 473], ["Haferflocken", 186]]);
  assert.equal(log.food(8).name, 'Soße "süß"');
  assert.deepEqual([...new Uint8Array(rows.photos[0].bytes)], [255, 216, 255, 0, 127]);
  assert.deepEqual([log.plan().changeKg, log.water().toKg, log.burn().trackedKcal], [5, 2, 2650]);
  assert.equal(log.meal(1).ingredients.length, 1);
  // New rows must not take the place of the ones that came over.
  assert.ok(log.insertFood(OATS).id > 9);
});

test("a backup brings everything back, also after a restart", async () => {
  store.replaceAll(readBackup(fixture()).rows);
  log.saveActive(new Map([[ago(5), 600]]), 1900);
  const inOrder = (rows) => Object.fromEntries(Object.entries(rows).map(([table, list]) => [table, list.toSorted((a, b) => ((a.id ?? a.date) < (b.id ?? b.date) ? -1 : 1))]));
  const before = inOrder(readBackup(writeBackup(store, { savedAt: "", savedBy: "test" })).rows);
  await store.saved();
  store.close();
  const again = await openStore({ name: `test-${databases}` });
  assert.deepEqual(inOrder(allRows(again)), before);

  const other = await openStore({ name: `test-${databases}-other` });
  other.replaceAll(readBackup(writeBackup(again, { savedAt: "", savedBy: "test" })).rows);
  assert.deepEqual(inOrder(allRows(other)), before);
  assert.deepEqual([other.get("burned_days", ago(5)).activeKcal, other.get("settings", 1).restingKcal], [600, 1900]);
});

test("a damaged or wrong file changes nothing and says so", () => {
  const damaged = JSON.parse(fixture());
  damaged.tables.weights[0].kg = "heavy";
  const missing = JSON.parse(fixture());
  delete missing.tables.entries;
  for (const content of ["", "{}", "null", fixture().slice(0, 500), JSON.stringify(damaged), JSON.stringify(missing)]) {
    assert.throws(() => readBackup(content), BackupError);
  }
});
