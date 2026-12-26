// The same checks as in the Android app's FoodSearchTest and ParseProductTest.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { basicFoodSearch } from "../js/food-search.js";
import { parseProduct } from "../js/products.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const search = basicFoodSearch(read("../data/basic-foods.tsv"));
const names = (query) => search(query).map(({ food }) => food.name);

test("rice comes before what is made of it, raw first", () => {
  for (const query of ["rice", "Rice ", "ric", "Reis", "reis"]) {
    assert.deepEqual(names(query).slice(0, 2), ["White rice, raw", "White rice, boiled"], query);
  }
});

test("everyday foods are found the way people call them", () => {
  const expected = {
    "cooked rice": "White rice, boiled",
    "reis gekocht": "White rice, boiled",
    eggs: "Chicken egg, raw",
    Ei: "Chicken egg, raw",
    "boiled egg": "Chicken egg, boiled",
    "chicken breast": "Chicken breast, without skin, raw",
    Hähnchenbrust: "Chicken breast, without skin, raw",
    hahnchenbrust: "Chicken breast, without skin, raw",
    haehnchenbrust: "Chicken breast, without skin, raw",
    "ground beef": "Beef mince, raw",
    Hackfleisch: "Beef mince, raw",
    oats: "Oat flakes",
    Haferflocken: "Oat flakes",
    spaghetti: "Pasta egg-free, raw",
    nudeln: "Pasta egg-free, raw",
    potatoes: "Potato peeled, raw",
    Kartoffeln: "Potato peeled, raw",
    banana: "Banana, raw",
    tomato: "Tomato, raw",
    lentils: "Lentil, dry",
    chickpeas: "Chickpea, dry",
    "olive oil": "Olive oil",
    "peanut butter": "Peanut butter",
    milk: "Whole milk, fresh, 3.5 % fat, pasteurised",
    butter: "Best quality butter",
    zucchini: "Courgette, raw",
  };
  for (const [query, name] of Object.entries(expected)) assert.equal(names(query)[0], name, query);
});

test("every word has to match, and letters inside a word only count when nothing else is found", () => {
  assert.deepEqual([names("rice bicycle"), names(" "), names("olive oil")], [[], [], ["Olive oil"]]);
  assert.ok(names("cola").every((name) => !name.includes("Chocolate")));
  assert.ok(names("hocolat").length > 0);
});

const parse = (barcode) => parseProduct(barcode, read(`products/${barcode}.json`));
const parseOnly = (product) => parseProduct("123", JSON.stringify({ product }));

test("reads real answers from Open Food Facts", () => {
  assert.deepEqual(parse("20003166").food, {
    barcode: "20003166",
    name: "Haferflocken",
    brand: "Crownfield",
    kcalPer100g: 372,
    proteinPer100g: 13.5,
    carbsPer100g: 58.7,
    fatPer100g: 7,
  });
  assert.deepEqual([parse("4000417025005").food.name, parse("4000417025005").food.kcalPer100g], ["Marzipan", 496]);
  assert.equal(parse("4061458010139").kind, "NotFound");
});

test("missing or impossible calories are never zero, and a real zero stays", () => {
  const oats = (nutriments) => parseOnly({ product_name: "Oats", nutriments });
  for (const nutriments of [undefined, {}, { "energy-kcal_100g": "" }, { "energy-kcal_100g": 1566 }]) {
    assert.deepEqual(oats(nutriments), { kind: "WithoutCalories", name: "Oats" });
  }
  assert.ok(Math.abs(oats({ "energy-kj_100g": 1566 }).food.kcalPer100g - 374.28) < 0.01);
  assert.equal(oats({ "energy-kcal_100g": 0 }).food.kcalPer100g, 0);
  const brandOnly = parseOnly({ product_name: " ", brands: "Crownfield, Lidl", nutriments: { "energy-kcal_100g": "372" } }).food;
  assert.deepEqual([brandOnly.name, brandOnly.brand, brandOnly.kcalPer100g], ["Crownfield", null, 372]);
  assert.equal(parseProduct("123", "<html>Too many requests</html>").kind, "Unavailable");
});
