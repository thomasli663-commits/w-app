import { formatAmount, parseNumber } from "../nutrition.js";
import { Button, Field, IconButton, Labeled, Notice, TextButton, TopBar, html, useOnce, useState } from "../ui.js";
import { kcalProblem } from "./meals.js";

/** Rows on one page. A short word is in the names of more than a thousand foods. */
const PAGE = 60;

export function Search({ app, mealId }) {
  const { log, nav } = app;
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const { own, basic } = log.search(query);
  const isSearching = query.trim() !== "";
  const pick = (food) => nav.open("AddFood", { foodId: log.keep(food), mealId });

  return html`
    <header class="top-bar">
      <${IconButton} icon="back" label="Back" onClick=${nav.back} />
      <div class="grow">
        <${Field}
          label="Search foods"
          placeholder="Search foods"
          isSearch
          autofocus
          value=${query}
          onInput=${(typed) => {
            setQuery(typed);
            setShown(PAGE);
          }}
        />
      </div>
    </header>
    <div class="scroll padded">
      ${own.length > 0 &&
      html`
        <h2 class="list-title">${isSearching ? "Your foods" : "Your foods, last used first"}</h2>
        ${own
          .slice(0, shown)
          .map(
            (food) => html`<${FoodRow}
              key=${food.id}
              food=${food}
              details=${[food.brand, food.lastGrams != null && `Last time ${formatAmount(food.lastGrams)} g`].filter(Boolean).join(" · ")}
              onClick=${() => pick(food)}
            />`,
          )}
      `}
      ${basic.length > 0 &&
      html`
        <h2 class="list-title">Basic foods</h2>
        ${basic
          .slice(0, shown)
          .map(({ food, germanName }) => html`<${FoodRow} key=${food.basicCode} food=${food} details=${germanName} onClick=${() => pick(food)} />`)}
      `}
      ${Math.max(own.length, basic.length) > shown &&
      html`<div class="more"><${Button} kind="quiet" wide onClick=${() => setShown(shown + PAGE)}>Show more<//></div>`}
      ${basic.length > 0 &&
      html`<p class="small quiet-text source">
        Basic foods: Max Rubner-Institut (2025), Bundeslebensmittelschlüssel (BLS) 4.0, CC BY 4.0, shortened for this app.
      </p>`}
      ${own.length + basic.length === 0 &&
      html`<p class="quiet-text">
        ${isSearching
          ? "No food with that name. You can add it below."
          : "Search for foods such as rice, chicken breast or Haferflocken. What you've eaten or scanned shows up here."}
      </p>`}
    </div>
    <footer>
      <${Button} kind="outlined" wide onClick=${() => nav.open("FoodForm", { mealId, name: query.trim(), reason: "ByHand" })}>Add a food by hand<//>
    </footer>
  `;
}

const FoodRow = ({ food, details, onClick }) => html`
  <button class="row" onClick=${onClick}>
    <span class="grow">${food.name}${details && html`<span class="small quiet-text block">${details}</span>`}</span>
    <span class="right"><span class="bold block">${formatAmount(food.kcalPer100g)}</span><span class="small quiet-text">kcal per 100 g</span></span>
  </button>
`;

const NOTES = {
  NotFound: (barcode) => `Barcode ${barcode} isn't in the database. Copy the calories from the label once. Next time, the scan finds it.`,
  WithoutCalories: () =>
    "The database has no usable calories for this product. Copy them from the label once. Next time, the scan finds them.",
  Unavailable: () => "Couldn't reach the food database. Go back and scan again when you're online, or copy the calories from the label.",
};

/** Adds a food by hand, or changes one. The reason decides the title and the note at the top. */
export function FoodForm({ app, foodId, mealId, barcode, name: startName, reason }) {
  const { log, nav } = app;
  const food = foodId ? log.food(foodId) : null;
  const [name, setName] = useState(food?.name ?? startName ?? "");
  const [kcal, setKcal] = useState(() => (food ? formatAmount(food.kcalPer100g) : ""));
  const once = useOnce();
  const isEdit = reason === "Edit";
  if (isEdit && !food) return null;

  const problem = kcalProblem(kcal);
  const canSave = name.trim() !== "" && kcal.trim() !== "" && !problem;
  const saveOnce = once(() => {
    const values = { name: name.trim(), kcalPer100g: parseNumber(kcal) };
    if (isEdit) {
      log.correctFood(foodId, values.name, values.kcalPer100g);
      nav.back();
    } else {
      nav.replace("AddFood", { foodId: log.insertFood({ ...values, barcode: barcode ?? null }).id, mealId });
    }
  });
  const save = () => canSave && saveOnce();
  const remove = once(() => {
    const undo = log.deleteFood(food);
    nav.close("AddFood");
    app.show(`${food.name} deleted`, undo);
  });

  return html`
    <${TopBar} title=${isEdit ? "Edit food" : "Add a food"} onBack=${nav.back}>
      ${isEdit && html`<${TextButton} danger onClick=${remove}>Delete<//>`}
    <//>
    <div class="scroll stack">
      ${NOTES[reason] && html`<${Notice}>${NOTES[reason](barcode)}<//>`}
      <${Labeled} label="Name"><${Field} label="Name" autofocus=${!isEdit && !startName} value=${name} onInput=${setName} /><//>
      <${Labeled} label="Calories">
        <${Field}
          label="Calories"
          suffix="kcal per 100 g"
          isNumber
          autofocus=${!isEdit && Boolean(startName)}
          value=${kcal}
          onInput=${setKcal}
          onEnter=${save}
        />
        ${problem && html`<p class="small danger">${problem}</p>`}
      <//>
      ${isEdit && html`<p class="small quiet-text">Days you've already logged keep the old values.</p>`}
    </div>
    <footer><${Button} wide disabled=${!canSave} onClick=${save}>${isEdit ? "Save" : "Save and enter weight"}<//></footer>
  `;
}
