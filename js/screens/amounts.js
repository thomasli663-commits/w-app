// Every screen with a number pad for food and calories.

import { formatKcal, plural, shortDay } from "../format.js";
import { entryKcal } from "../log.js";
import { displayedKcal, formatAmount, kcalInput, padInput, padValue } from "../nutrition.js";
import { Choice, Field, NumberPad, TextButton, html, useOnce, useState } from "../ui.js";

const USUAL_GRAMS = 100;

const perHundred = (kcalPer100g) => `${formatAmount(kcalPer100g)} kcal per 100 g`;

/** The day as part of a sentence: "today" or "Thu 24 Dec". */
export const dayInText = (earlierDay) => (earlierDay ? shortDay(earlierDay) : "today");

const KcalResult = ({ kcalPer100g, grams }) => html`
  <p><span class="medium-number gold-text">${formatKcal(displayedKcal(kcalPer100g, grams))}</span> <span class="quiet-text">kcal</span></p>
`;

const gramChoices = (input, setInput, { last, usual = [], whole }) =>
  [...new Set([last, ...usual, whole].filter((grams) => grams != null))].map((grams) => {
    const amount = `${formatAmount(grams)} g`;
    const label = grams === whole ? `Whole: ${amount}` : grams === last ? `Last: ${amount}` : amount;
    return html`<${Choice} selected=${padValue(input) === grams} onClick=${() => setInput(padInput(formatAmount(grams)))}>${label}<//>`;
  });

/** Weighs a food to log it, or for a meal. */
export function AddFood({ app, foodId, mealId }) {
  const { log, nav } = app;
  const food = log.food(foodId);
  const [input, setInput] = useState(() => padInput(formatAmount(food?.lastGrams ?? USUAL_GRAMS)));
  const once = useOnce();
  if (!food) return null;

  const add = (scanNext) =>
    once(() => {
      const grams = padValue(input);
      const undo = mealId ? log.addIngredient(mealId, food, grams) : log.eat(food, grams);
      nav.backTo(mealId ? "Meal" : "Today");
      app.show(`${food.name} added, ${formatAmount(grams)} g`, undo);
      if (scanNext) nav.open("Scan", { mealId });
    });
  return html`
    <${NumberPad}
      title=${food.name}
      subtitle=${[food.brand, perHundred(food.kcalPer100g)].filter(Boolean).join(" · ")}
      onBack=${nav.back}
      action=${html`<${TextButton} onClick=${() => nav.open("FoodForm", { foodId, mealId, reason: "Edit" })}>Edit<//>`}
      input=${input}
      onInput=${setInput}
      unit="g"
      choices=${gramChoices(input, setInput, { last: food.lastGrams, usual: [50, 100] })}
      result=${html`<${KcalResult} kcalPer100g=${food.kcalPer100g} grams=${padValue(input)} />`}
      confirm=${mealId ? "Add, scan next" : `Add to ${dayInText(log.earlierDay)}`}
      onConfirm=${add(Boolean(mealId))}
      otherConfirm=${mealId && "Add to meal"}
      onOtherConfirm=${add(false)}
    />
  `;
}

/** Changes or deletes something that was weighed before: a log entry or an ingredient. */
export function ChangeAmount({ app, entryId, ingredientId }) {
  const { log, nav } = app;
  const item = entryId ? log.entry(entryId) : log.ingredient(ingredientId);
  const [input, setInput] = useState(() => padInput(formatAmount(item?.grams ?? 0)));
  const once = useOnce();
  if (!item) return null;

  const finish = (message, undo) => {
    nav.back();
    app.show(message, undo);
  };
  const save = once(() => {
    const grams = padValue(input);
    finish(`Amount changed to ${formatAmount(grams)} g`, entryId ? log.changeEntry(item, { grams }) : log.changeIngredient(item, { grams }));
  });
  const remove = once(() => finish(`${item.name} deleted`, entryId ? log.deleteEntry(item) : log.deleteIngredient(item)));
  return html`
    <${NumberPad}
      title=${item.name}
      subtitle=${perHundred(item.kcalPer100g)}
      onBack=${nav.back}
      action=${html`<${TextButton} danger onClick=${remove}>Delete<//>`}
      input=${input}
      onInput=${setInput}
      unit="g"
      result=${html`<${KcalResult} kcalPer100g=${item.kcalPer100g} grams=${padValue(input)} />`}
      confirm="Save"
      onConfirm=${save}
    />
  `;
}

/** Logs any amount of a meal, in portions or in grams. */
export function EatMeal({ app, mealId }) {
  const { log, nav } = app;
  const meal = log.meal(mealId);
  const [inPortions, setInPortions] = useState(() => !meal?.isWeighed);
  const [input, setInput] = useState(() => padInput(meal?.isWeighed ? formatAmount(meal.lastGrams ?? USUAL_GRAMS) : "1"));
  const once = useOnce();
  if (!meal) return null;

  const { portionGrams } = meal.pot;
  const grams = inPortions ? padValue(input) * portionGrams : padValue(input);
  /** Keeps the amount and only changes how it is typed. */
  const switchUnit = (toPortions) => {
    if (toPortions === inPortions) return;
    setInput(padInput(formatAmount(toPortions ? grams / portionGrams : grams)));
    setInPortions(toPortions);
  };
  const add = once(() => {
    const undo = log.eatMeal(meal, grams);
    nav.backTo("Today");
    app.show(`${meal.name} added, ${formatAmount(grams)} g`, undo);
  });
  const choices = meal.isTyped
    ? gramChoices(input, setInput, { last: meal.lastGrams, usual: [200, 300] })
    : meal.isWeighed
      ? gramChoices(input, setInput, { last: meal.lastGrams, whole: portionGrams })
      : html`
          <${Choice} selected=${inPortions} onClick=${() => switchUnit(true)}>Portions<//>
          <${Choice} selected=${!inPortions} onClick=${() => switchUnit(false)}>Grams<//>
        `;
  return html`
    <${NumberPad}
      title=${meal.name}
      subtitle=${perHundred(meal.kcalPer100g)}
      onBack=${nav.back}
      input=${input}
      onInput=${setInput}
      unit=${inPortions ? plural(padValue(input), "portion", "portions") : "g"}
      choices=${choices}
      result=${html`<${KcalResult} kcalPer100g=${meal.kcalPer100g} grams=${grams} />`}
      confirm=${`Add ${formatAmount(grams)} g to ${dayInText(log.earlierDay)}`}
      onConfirm=${add}
    />
  `;
}

const QUICK_NAME = "Quick calories";

/** Logs a number of calories without a food, or changes one that was logged. */
export function QuickCalories({ app, entryId }) {
  const { log, nav } = app;
  const entry = entryId ? log.entry(entryId) : null;
  const [input, setInput] = useState(() => kcalInput(entry ? entryKcal(entry) : 0));
  const [name, setName] = useState(() => (entry && entry.name !== QUICK_NAME ? entry.name : ""));
  const once = useOnce();

  const finish = (message, undo) => {
    nav.back();
    app.show(message, undo);
  };
  const save = once(() => {
    const kcal = Math.round(padValue(input));
    const chosen = name.trim() || QUICK_NAME;
    if (entry) finish(`${chosen} changed to ${formatKcal(kcal)} kcal`, log.changeEntry(entry, { name: chosen, fixedKcal: kcal }));
    else finish(`${chosen} added, ${formatKcal(kcal)} kcal`, log.eatCalories(chosen, kcal));
  });
  return html`
    <${NumberPad}
      title=${QUICK_NAME}
      onBack=${nav.back}
      action=${entry && html`<${TextButton} danger onClick=${once(() => finish(`${entry.name} deleted`, log.deleteEntry(entry)))}>Delete<//>`}
      input=${input}
      onInput=${setInput}
      unit="kcal"
      result=${html`<${Field} label="Name" placeholder="What was it? (optional)" value=${name} onInput=${setName} />`}
      confirm=${entry ? "Save" : `Add to ${dayInText(log.earlierDay)}`}
      onConfirm=${save}
    />
  `;
}

/** One number of calories that is a setting. */
function KcalSetting({ title, note, start, onBack, onSave }) {
  const [input, setInput] = useState(() => kcalInput(start ?? 0));
  const once = useOnce();
  return html`
    <${NumberPad}
      title=${title}
      onBack=${onBack}
      input=${input}
      onInput=${setInput}
      unit="kcal"
      result=${html`<p class="quiet-text">${note}</p>`}
      confirm="Save"
      onConfirm=${once(() => {
        onSave(Math.round(padValue(input)));
        onBack();
      })}
    />
  `;
}

export function Goal({ app }) {
  const goal = app.log.goal();
  return html`
    <${KcalSetting}
      title="Daily goal"
      note=${goal?.isFromPlan ? "Your plan calculates this now. A number typed here takes over." : "How much you want to eat in a day."}
      start=${goal?.kcal}
      onBack=${app.nav.back}
      onSave=${app.log.setDailyGoal}
    />
  `;
}

/** One number for the calories burned every day. */
export const TypedBurn = ({ app }) => html`
  <${KcalSetting}
    title="Calories burned"
    note="What your body burns on a normal day, including at rest. It's used for every day."
    start=${app.log.settings().typedBurnKcal}
    onBack=${app.nav.back}
    onSave=${app.log.setTypedBurn}
  />
`;
