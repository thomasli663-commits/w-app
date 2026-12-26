// Everything the app knows: foods, meals and what was eaten, body weight, the plan, and the daily goal that
// follows from them. Every change returns a function that undoes it.

import { dayOf, plusDays, timeOf } from "./dates.js";
import { searchWords } from "./food-search.js";
import {
  LONGEST_DAYS,
  displayedKcal,
  estimateBurn,
  kcalFor,
  pot,
  sevenDayAverage,
  weightPlan,
} from "./nutrition.js";

const NEW_SETTINGS = { id: 1, burnFromDays: false, correctBurn: true, planSetsGoal: false, mealsOnToday: true };
const LAST_DAYS_KEPT = 7;

/** What a body burns at rest in a day. Anything else is a mistake. */
export const isPossibleRest = (kcal) => kcal >= 800 && kcal <= 4_000;

/** Scanners write the same code with 12 or 13 digits, depending on the leading zero. */
const sameBarcode = (barcode) => barcode.replace(/^0+/, "");

export const entryKcal = (entry) => entry.fixedKcal ?? displayedKcal(entry.kcalPer100g, entry.grams);
export const isQuick = (entry) => entry.fixedKcal != null && Boolean(entry.isQuick);
export const isWholeDay = (entry) => entry.fixedKcal != null && !entry.isQuick;

const byLastUse = (a, b) => b.lastUsedAt - a.lastUsedAt;

/** A basic food that was only looked at is saved, but not one of your own foods. */
const isOwn = (food) => food.basicCode == null || food.lastUsedAt > 0;

/** Every word has to be somewhere in the name or brand, in any order. */
function matches(food, query) {
  const text = searchWords(`${food.name} ${food.brand ?? ""}`).join(" ");
  return searchWords(query).every((word) => text.includes(word));
}

export function createLog(store, { lookUp, searchBasicFoods, now = () => new Date() }) {
  const today = () => dayOf(now());

  // ---- Foods

  const allFoods = () => store.all("foods").sort((a, b) => byLastUse(a, b) || a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  const food = (id) => store.get("foods", id) ?? null;

  const insertFood = (values) =>
    store.put("foods", {
      barcode: null,
      brand: null,
      proteinPer100g: null,
      carbsPer100g: null,
      fatPer100g: null,
      lastGrams: null,
      lastUsedAt: 0,
      basicCode: null,
      ...values,
      id: store.nextId("foods"),
    });

  /** Saved foods come first, so each product is only looked up once and corrections are kept. */
  async function findByBarcode(barcode) {
    const find = () => store.all("foods").find((saved) => saved.barcode && sameBarcode(saved.barcode) === sameBarcode(barcode));
    const saved = find();
    if (saved) return { kind: "Found", food: saved };
    const result = await lookUp(barcode);
    return result.kind === "Found" ? { kind: "Found", food: find() ?? insertFood(result.food) } : result;
  }

  /**
   * Your own foods first, last used first. Then the basic foods that aren't among them yet. If you have
   * corrected one of those, it has your values.
   */
  function search(query) {
    const saved = allFoods();
    if (searchWords(query).length === 0) return { own: saved.filter(isOwn), basic: [] };
    const basic = searchBasicFoods(query);
    const basicCodes = new Set(basic.map((found) => found.food.basicCode));
    const found = saved.filter((mine) => matches(mine, query) || basicCodes.has(mine.basicCode));
    const isOnlyLookedAt = (mine) => !isOwn(mine) && basicCodes.has(mine.basicCode);
    const own = found.filter((mine) => !isOnlyLookedAt(mine));
    const ownCodes = new Set(own.map((mine) => mine.basicCode));
    const corrected = new Map(found.filter(isOnlyLookedAt).map((mine) => [mine.basicCode, mine]));
    return {
      own,
      basic: basic
        .filter((other) => !ownCodes.has(other.food.basicCode))
        .map((other) => ({ ...other, food: corrected.get(other.food.basicCode) ?? other.food })),
    };
  }

  /** Saves a basic food when it's picked, so that it can be corrected and remembers its last amount. */
  function keep(picked) {
    if (picked.id) return picked.id;
    return (store.all("foods").find((saved) => saved.basicCode === picked.basicCode) ?? insertFood(picked)).id;
  }

  /** A correction also reaches the meals with this food in them, but never what was already eaten. */
  function correctFood(id, name, kcalPer100g) {
    store.together(() => {
      store.put("foods", { ...food(id), name, kcalPer100g });
      for (const ingredient of store.all("ingredients")) {
        if (ingredient.foodId === id) store.put("ingredients", { ...ingredient, name, kcalPer100g });
      }
    });
  }

  /** Past entries and meals stay, because they have their own copy of the values. */
  function deleteFood(deleted) {
    store.remove("foods", deleted.id);
    return () => store.put("foods", deleted);
  }

  // ---- What was eaten

  /** Everything is logged to this day. Null is today, so that a new day starts by itself at midnight. */
  let earlierDay = null;

  const entriesOn = (date) =>
    store
      .all("entries")
      .filter((entry) => entry.date === date)
      .sort((a, b) => (a.time < b.time ? 1 : a.time > b.time ? -1 : b.id - a.id));

  /** The calories of each day with something logged, as a Map. */
  function eatenPerDay(first, last) {
    const days = new Map();
    for (const entry of store.all("entries")) {
      if (entry.date >= first && entry.date <= last) days.set(entry.date, (days.get(entry.date) ?? 0) + entryKcal(entry));
    }
    return days;
  }

  const insertEntry = (values) =>
    store.put("entries", {
      date: earlierDay ?? today(),
      time: timeOf(now()),
      foodId: null,
      mealId: null,
      kcalPer100g: 0,
      grams: 0,
      fixedKcal: null,
      isQuick: false,
      ...values,
      id: store.nextId("entries"),
    });

  /** Logs an amount and remembers it for the next time. */
  const eatFrom = (table, eaten, values) =>
    store.together(() => {
      store.put(table, { ...eaten, lastGrams: values.grams, lastUsedAt: now().getTime() });
      const entry = insertEntry(values);
      return () =>
        store.together(() => {
          store.remove("entries", entry.id);
          const latest = store.get(table, eaten.id);
          if (latest) store.put(table, { ...latest, lastGrams: eaten.lastGrams, lastUsedAt: eaten.lastUsedAt });
        });
    });

  const eat = (eaten, grams) =>
    eatFrom("foods", eaten, { foodId: eaten.id, name: eaten.name, kcalPer100g: eaten.kcalPer100g, grams });

  const eatMeal = (eaten, grams) =>
    eatFrom("meals", store.get("meals", eaten.id), {
      mealId: eaten.id,
      name: eaten.name,
      kcalPer100g: eaten.kcalPer100g,
      grams,
    });

  /** Logs a number without a food or a weight. */
  function eatCalories(name, kcal) {
    const entry = insertEntry({ name, fixedKcal: kcal, isQuick: true });
    return () => store.remove("entries", entry.id);
  }

  function change(table, before, values) {
    store.put(table, { ...before, ...values });
    return () => store.put(table, before);
  }

  function remove(table, row) {
    store.remove(table, row.id ?? row.date);
    return () => store.put(table, row);
  }

  const wholeDay = (date) => entriesOn(date).find(isWholeDay) ?? null;

  /** Logs the calories of a whole day at once, or changes them. A day has at most one such entry. */
  function setWholeDay(date, kcal) {
    const before = wholeDay(date);
    if (before) return change("entries", before, { fixedKcal: kcal });
    const entry = insertEntry({ date, time: "12:00", name: "Whole day", fixedKcal: kcal });
    return () => store.remove("entries", entry.id);
  }

  // ---- Preset meals

  /** A meal with its ingredients and what follows from them. */
  function mealWith(row) {
    const ingredients = store.all("ingredients").filter((ingredient) => ingredient.mealId === row.id).sort((a, b) => a.id - b.id);
    const whole = pot({
      kcal: ingredients.reduce((total, { kcalPer100g, grams }) => total + kcalFor(kcalPer100g, grams), 0),
      rawGrams: ingredients.reduce((total, { grams }) => total + grams, 0),
      cookedGrams: row.cookedGrams,
      portions: row.portions,
    });
    const isTyped = row.typedKcalPer100g != null;
    return {
      id: row.id,
      name: row.name || "Unnamed meal",
      row,
      ingredients,
      pot: whole,
      isTyped,
      isBlank: row.name === "" && ingredients.length === 0 && !isTyped,
      /** A meal can be eaten once there is something in it, or its calories are typed in. */
      isReady: isTyped || whole.portionGrams > 0,
      /** A meal that isn't split into portions is weighed every time. */
      isWeighed: isTyped || whole.portions === 1,
      kcalPer100g: row.typedKcalPer100g ?? whole.kcalPer100g,
      portionKcal: displayedKcal(whole.kcalPer100g, whole.portionGrams),
      lastGrams: row.lastGrams,
    };
  }

  const allMeals = () => store.all("meals").sort((a, b) => byLastUse(a, b) || b.id - a.id).map(mealWith);

  /** Uses the blank meal from last time if nothing was put in it, so that no blank ones pile up. */
  const createMeal = () =>
    allMeals().find((meal) => meal.isBlank)?.id ??
    store.put("meals", {
      id: store.nextId("meals"),
      name: "",
      cookedGrams: null,
      portions: 1,
      lastUsedAt: 0,
      typedKcalPer100g: null,
      lastGrams: null,
    }).id;

  function changeMeal(id, values) {
    const row = store.get("meals", id);
    if (row && Object.entries(values).some(([key, value]) => row[key] !== value)) store.put("meals", { ...row, ...values });
  }

  function deleteMeal(meal) {
    store.together(() => {
      store.remove("meals", meal.id);
      for (const ingredient of meal.ingredients) store.remove("ingredients", ingredient.id);
    });
    return () =>
      store.together(() => {
        store.put("meals", meal.row);
        for (const ingredient of meal.ingredients) store.put("ingredients", ingredient);
      });
  }

  const addIngredient = (mealId, added, grams) =>
    store.together(() => {
      // The amount in a pot says nothing about the next time this food is eaten on its own.
      store.put("foods", { ...added, lastUsedAt: now().getTime() });
      const id = store.nextId("ingredients");
      store.put("ingredients", { id, mealId, foodId: added.id, name: added.name, kcalPer100g: added.kcalPer100g, grams });
      return () => store.remove("ingredients", id);
    });

  // ---- Weight, plan and goal

  const settings = () => ({ ...NEW_SETTINGS, ...store.get("settings", 1) });
  const changeSettings = (values) => {
    const before = settings();
    store.put("settings", { ...before, ...values });
    return () => store.put("settings", { ...settings(), ...Object.fromEntries(Object.keys(values).map((key) => [key, before[key] ?? null])) });
  };

  const plan = () => {
    const row = settings();
    if (row.plan_kind == null) return null;
    return weightPlan({
      kind: row.plan_kind,
      startDate: row.plan_startDate,
      startKg: row.plan_startKg,
      changeKg: row.plan_changeKg,
      weeks: row.plan_weeks,
    });
  };
  const setPlan = (chosen, planSetsGoal) =>
    changeSettings({
      plan_kind: chosen?.kind ?? null,
      plan_startDate: chosen?.startDate ?? null,
      plan_startKg: chosen?.startKg ?? null,
      plan_changeKg: chosen?.changeKg ?? null,
      plan_weeks: chosen?.weeks ?? null,
      planSetsGoal,
    });

  const water = () => {
    const row = settings();
    return row.water_since == null ? null : { since: row.water_since, fromKg: row.water_fromKg, toKg: row.water_toKg };
  };
  const setWater = (chosen) =>
    changeSettings({
      water_since: chosen?.since ?? null,
      water_fromKg: chosen?.fromKg ?? null,
      water_toKg: chosen?.toKg ?? null,
    });

  /** Oldest first. */
  const weights = () => store.all("weights").sort((a, b) => (a.date < b.date ? -1 : 1));
  const weightPerDay = () => new Map(weights().map(({ date, kg }) => [date, kg]));
  function saveWeight(date, kg) {
    const before = store.get("weights", date);
    store.put("weights", { date, kg });
    return () => (before ? store.put("weights", before) : store.remove("weights", date));
  }

  const burnedPerDay = () => new Map(store.all("burned_days").map(({ date, kcal }) => [date, kcal]));

  /** From now on, the average of the days counts instead of one number for every day. */
  const saveBurned = (date, kcal) =>
    store.together(() => {
      const before = store.get("burned_days", date);
      store.put("burned_days", { date, kcal, isTyped: true });
      const undoSettings = changeSettings({ burnFromDays: true });
      return () =>
        store.together(() => {
          if (before) store.put("burned_days", before);
          else store.remove("burned_days", date);
          undoSettings();
        });
    });

  // Apple Health has only the active calories from most watches. Together with the ones at rest, which hardly
  // change, they are the total of a day.

  const median = (numbers) => numbers.sort((a, b) => a - b)[Math.floor(numbers.length / 2)];

  /** The days that came over from the Pixel have the total, so the same day in Apple Health gives the rest. */
  function restingFrom(activePerDay) {
    const known = [...activePerDay].flatMap(([date, active]) => {
      const day = store.get("burned_days", date);
      return day && day.activeKcal == null && isPossibleRest(day.kcal - active) ? [day.kcal - active] : [];
    });
    return known.length === 0 ? null : median(known);
  }

  /** Never changes a day that was typed in, or came over as a total. */
  function saveActive(activePerDay, restingKcal) {
    return store.together(() => {
      const undoSettings = changeSettings({ restingKcal, burnFromDays: true });
      const before = store.all("burned_days").filter((day) => day.activeKcal != null || activePerDay.has(day.date));
      const isOpen = (date) => store.get("burned_days", date)?.activeKcal != null || !store.get("burned_days", date);
      const active = new Map(store.all("burned_days").filter((day) => day.activeKcal != null).map((day) => [day.date, day.activeKcal]));
      for (const [date, kcal] of activePerDay) if (isOpen(date)) active.set(date, kcal);
      for (const [date, activeKcal] of active) {
        store.put("burned_days", { date, kcal: activeKcal + restingKcal, isTyped: false, activeKcal });
      }
      return () =>
        store.together(() => {
          for (const date of active.keys()) store.remove("burned_days", date);
          for (const day of before) store.put("burned_days", day);
          undoSettings();
        });
    });
  }

  /**
   * The average of the last seven days. Nothing fills in the days by itself on the iPhone, so without a number
   * for this week, the last ones there are stand in. "until" is the last of them.
   */
  function averageBurned() {
    const perDay = burnedPerDay();
    const average = sevenDayAverage(perDay, today());
    if (average !== null) return { kcal: average, until: null };
    const last = [...perDay].filter(([date]) => date < today()).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, LAST_DAYS_KEPT);
    if (last.length === 0) return null;
    return { kcal: Math.round(last.reduce((total, [, kcal]) => total + kcal, 0) / last.length), until: last[0][0] };
  }

  /** What the weight says about the calories really burned. */
  function estimate() {
    const { burnFromDays, typedBurnKcal } = settings();
    return estimateBurn({
      today: today(),
      weights: weightPerDay(),
      eatenKcal: eatenPerDay(plusDays(today(), -LONGEST_DAYS), plusDays(today(), -1)),
      trackedKcal: burnFromDays ? burnedPerDay() : new Map(),
      typedBurnKcal: (burnFromDays ? averageBurned()?.kcal : typedBurnKcal) ?? null,
      water: water(),
    });
  }

  /** Calories burned per day, as used for the goal. */
  function burn() {
    const { burnFromDays, typedBurnKcal, correctBurn } = settings();
    const average = burnFromDays ? averageBurned() : null;
    const trackedKcal = average?.kcal ?? typedBurnKcal ?? null;
    if (trackedKcal === null) return null;
    // A correction only fits the source that the weight was compared with.
    const isCompared = Boolean(burnFromDays) === (average !== null);
    const balance = correctBurn && isCompared ? estimate() : null;
    const correctionKcal = balance?.isEnough ? balance.correctionKcal : 0;
    return { trackedKcal, isAverage: average !== null, until: average?.until ?? null, correctionKcal, kcal: trackedKcal + correctionKcal };
  }

  /** Calculated from the plan if it sets the goal, otherwise the number typed in by hand. */
  function goal() {
    const { planSetsGoal, dailyGoalKcal } = settings();
    if (planSetsGoal && plan()) {
      const burned = burn();
      if (burned) return { kcal: plan().goalKcal(burned.kcal), isFromPlan: true };
    }
    return dailyGoalKcal == null ? null : { kcal: dailyGoalKcal, isFromPlan: false };
  }

  return {
    now,
    today,
    get earlierDay() {
      return earlierDay;
    },
    show(date) {
      earlierDay = date < today() ? date : null;
    },

    food,
    insertFood,
    findByBarcode,
    search,
    keep,
    correctFood,
    deleteFood,

    entry: (id) => store.get("entries", id) ?? null,
    entriesOn,
    eatenPerDay,
    loggedDays: () => new Set(store.all("entries").map((entry) => entry.date)),
    eat,
    eatMeal,
    eatCalories,
    changeEntry: (entry, values) => change("entries", entry, values),
    deleteEntry: (entry) => remove("entries", entry),
    wholeDay,
    setWholeDay,

    meal: (id) => (store.get("meals", id) ? mealWith(store.get("meals", id)) : null),
    allMeals,
    createMeal,
    changeMeal,
    deleteMeal,
    ingredient: (id) => store.get("ingredients", id) ?? null,
    addIngredient,
    changeIngredient: (ingredient, values) => change("ingredients", ingredient, values),
    deleteIngredient: (ingredient) => remove("ingredients", ingredient),

    settings,
    changeSettings,
    plan,
    setPlan,
    water,
    setWater,
    /** A goal typed in by hand takes over from the plan. */
    setDailyGoal: (kcal) => changeSettings({ dailyGoalKcal: kcal, planSetsGoal: false }),
    setTypedBurn: (kcal) => changeSettings({ typedBurnKcal: kcal, burnFromDays: false }),
    weights,
    weightPerDay,
    saveWeight,
    deleteWeight: (weight) => remove("weights", weight),
    burnedDay: (date) => store.get("burned_days", date) ?? null,
    burnedPerDay,
    saveBurned,
    restingFrom,
    saveActive,
    deleteBurned: (day) => remove("burned_days", day),
    estimate,
    burn,
    goal,
  };
}
