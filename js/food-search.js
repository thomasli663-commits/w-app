// Finds foods by their English and German names. Every word of the query has to match, in any order. The food
// itself comes before what is made of it: "rice" finds white rice first, and rice flour later. The same rules
// as in the Android app.

const INSIDE_A_WORD = 100;
const NO_MATCH = 1_000;
const endOfEnglishFood = /[,(0-9]| (?:with|without|from|made|in|of|for|min\.) /;
const withoutSomething = / \w+-(free|reduced)/g;
const endOfGermanFood = /[,(0-9]| (?:mit|ohne|aus|in|im|für|mind\.) /;

/** Words behind the food that say how it is, not what it is. */
const states = new Set(
  ("raw dry boiled steamed stewed braised poached fried baked grilled roasted toasted smoked dried canned drained " +
    "frozen deep peeled unpeeled ground blanched fresh sweetened unsweetened salted unsalted white red green yellow black").split(" "),
);

/** Words of an amount, as in "Quark 20 % fat in dry matter". */
const measures = new Set("min max fat in dry matter to".split(" "));

/** What is usually meant by "egg" or "milk". */
const everyday = new Set(
  // Oat flakes, wheat flour, white rice, egg, pasta, milk, yogurt, Gouda, cola, butter, beef mince, chicken, turkey
  ("C133000 C214100 C352000 C352032 E111100 E111132 E401000 E401032 M111200 M111300 M141100 M141300 M402600 N330000 " +
    "Q611000 U010100 U010182 V4A6100 V4A6182 V486100").split(" "),
);

/** What people call it, and what the database calls it. */
const synonyms = new Map();
const means = (words, alternatives) => words.split(" ").forEach((word) => synonyms.set(word, alternatives.split(" ")));
means("cooked gegart", "boiled steamed stewed braised poached baked fried grilled roasted");
means("dry dried uncooked trocken", "raw dry dried");
means("noodle noodles spaghetti macaroni penne fusilli nudel nudeln", "pasta");
means("oats oatmeal", "oat");
means("egg eggs ei eier", "huhnerei");
means("corn", "maize");
means("eggplant", "aubergine");
means("arugula", "rocket");
means("cilantro", "coriander");
means("prawn prawns", "shrimp");
means("minced ground", "mince minced");
means("yoghurt", "yogurt");
means("coke soda", "cola");
means("bun buns", "roll");
means("bell", "sweet");
means("wholegrain wholewheat", "wholemeal");

/** Lowercase words without accents and umlauts, so that "kase" finds "Käse". */
export const searchWords = (text) =>
  text
    .toLowerCase()
    .replaceAll("ß", "ss")
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== "");

function searchTerm(word) {
  const alternatives = [...(synonyms.get(word) ?? []), word.replaceAll("ae", "a").replaceAll("oe", "o").replaceAll("ue", "u")];
  if (word.length > 3) {
    if (word.endsWith("ies")) alternatives.push(`${word.slice(0, -3)}y`);
    for (const ending of ["s", "es", "n", "en"]) if (word.endsWith(ending)) alternatives.push(word.slice(0, -ending.length));
  }
  return { word, alternatives: new Set(alternatives.filter((other) => other !== word)) };
}

const isUpperCase = (letter) => letter !== undefined && letter !== letter.toLowerCase();
const isLetter = (letter) => letter >= "a" && letter <= "z";

function searchableName({ english, german, isDish, isEveryday }) {
  const englishFood = english.replace(withoutSomething, "").split(endOfEnglishFood)[0];
  const englishMain = new Set(
    englishFood.split("/").flatMap((part) => searchWords(part).findLast((word) => !states.has(word)) ?? []),
  );
  // In German, the first letter of every noun is a capital, and what a food is made of comes first.
  const germanFood = german.split(endOfGermanFood)[0];
  const germanNouns = germanFood.split("/").map((part) => part.split(/[ -]/).filter((word) => isUpperCase(word[0])));
  const germanMain = new Set(germanNouns.flatMap((nouns) => (nouns.length ? (searchWords(nouns.at(-1)).at(-1) ?? []) : [])));
  // "Haferflocken" is "Hafer Flocken" in the database.
  const joined = germanNouns.filter((nouns) => nouns.length > 1).flatMap((nouns) => searchWords(nouns.join("")));

  const englishWords = searchWords(english);
  const words = [
    ...englishWords.map((text, i) => ({ text, isMain: englishMain.has(text), isFirst: i === 0, isGerman: false })),
    ...searchWords(german).map((text, i) => ({ text, isMain: germanMain.has(text), isFirst: i === 0, isGerman: true })),
    ...joined.map((text) => ({ text, isMain: true, isFirst: true, isGerman: true })),
  ];
  const mainWords = searchWords(englishFood).filter((word) => !states.has(word)).length;
  const details = englishWords.filter((word) => !measures.has(word) && isLetter(word[0])).length - mainWords;
  // Raw, then boiled, then the rest.
  const state = englishWords.find((word) => states.has(word));
  const stateCost = state === undefined || state === "raw" || state === "dry" ? 0 : state === "boiled" ? 0.01 : 0.05;
  // Foods with a short, simple name come first.
  const length = 0.5 * mainWords + 0.15 * details + (isDish ? 1.5 : 0) - (isEveryday ? 1 : 0) + stateCost;
  return { words, length };
}

function costOf(term, word) {
  const place = word.isMain ? 0 : word.isFirst ? 2 : 3;
  if (word.text === term.word) return place;
  if (term.alternatives.has(word.text)) return place + 0.5;
  if (word.text.startsWith(term.word)) return place + 1;
  // "Brot" is the main part of "Vollkornbrot".
  if (word.isGerman && word.text.endsWith(term.word) && word.text.length - term.word.length >= 3) return place + 1;
  if (term.word.length >= 3 && word.text.includes(term.word)) return INSIDE_A_WORD;
  return NO_MATCH;
}

/** The lower, the better. Null if a term isn't in the name. */
function totalCost(name, terms) {
  let cost = name.length;
  for (const term of terms) {
    let best = NO_MATCH;
    for (const word of name.words) best = Math.min(best, costOf(term, word));
    if (best === NO_MATCH) return null;
    cost += best;
  }
  return cost;
}

const numberOrNull = (text) => (text === undefined || text.trim() === "" || Number.isNaN(Number(text)) ? null : Number(text));

/** Reads basic-foods.tsv. The result finds the best matches for a query. */
export function basicFoodSearch(tsv) {
  const foods = tsv.split("\n").filter(Boolean).map((line) => {
    const [basicCode, name, germanName, kcal, protein, carbs, fat] = line.replace("\r", "").split("\t");
    return {
      germanName,
      food: {
        basicCode,
        name,
        kcalPer100g: Number(kcal),
        proteinPer100g: numberOrNull(protein),
        carbsPer100g: numberOrNull(carbs),
        fatPer100g: numberOrNull(fat),
      },
    };
  });
  const names = foods.map(({ food, germanName }) =>
    searchableName({
      english: food.name,
      german: germanName,
      isDish: "XY".includes(food.basicCode[0]),
      isEveryday: everyday.has(food.basicCode),
    }),
  );
  return (query) => {
    const terms = searchWords(query).map(searchTerm);
    if (terms.length === 0) return [];
    const found = [];
    names.forEach((name, i) => {
      const cost = totalCost(name, terms);
      if (cost !== null) found.push([foods[i], cost]);
    });
    // "Cola" is also in "chocolate". That only counts if nothing else is found.
    const best = found.filter(([, cost]) => cost < INSIDE_A_WORD);
    return (best.length ? best : found).sort((a, b) => a[1] - b[1]).map(([food]) => food);
  };
}
