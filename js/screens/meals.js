import { formatKcal, shortDay } from "../format.js";
import { MAX_KCAL_PER_100G, displayedKcal, formatAmount, parseNumber } from "../nutrition.js";
import { Button, Choice, Field, Labeled, Stepper, SwitchRow, TextButton, TopBar, html, useOnce, useState } from "../ui.js";

const NO_MEALS = "Save something you eat often: type its calories per 100 g, or scan its ingredients.";

export function Meals({ app }) {
  const { log, nav } = app;
  const once = useOnce();
  const meals = log.allMeals().filter((meal) => !meal.isBlank);
  const addPortion = (meal) =>
    once(() => {
      nav.backTo("Today");
      app.addPortion(meal);
    });
  return html`
    <${TopBar} title="Preset meals" subtitle=${log.earlierDay && `Adding to ${shortDay(log.earlierDay)}`} onBack=${nav.back} />
    <div class="scroll stack">
      ${meals.length === 0 && html`<p class="quiet-text">${NO_MEALS}</p>`}
      ${meals.map(
        (meal) => html`
          <section class="card" key=${meal.id}>
            <div class="card-line">
              <div class="grow">
                <p class="button-text">${meal.name}</p>
                <p class="small quiet-text">
                  ${!meal.isReady
                    ? "Nothing in here yet. Tap Edit to add its calories or ingredients."
                    : meal.isWeighed
                      ? "per 100 g"
                      : `1 portion, ${formatAmount(meal.pot.portionGrams)} g`}
                </p>
              </div>
              ${meal.isReady &&
              html`<div class="right">
                <p class="key-number">${meal.isWeighed ? formatAmount(meal.kcalPer100g) : formatKcal(meal.portionKcal)}</p>
                <p class="small quiet-text">kcal</p>
              </div>`}
            </div>
            <div class="buttons">
              ${meal.isReady && meal.isWeighed && html`<${Button} wide onClick=${() => nav.open("EatMeal", { mealId: meal.id })}>Enter weight<//>`}
              ${meal.isReady &&
              !meal.isWeighed &&
              html`
                <${Button} wide onClick=${addPortion(meal)}>Add portion<//>
                <${Button} kind="quiet" onClick=${() => nav.open("EatMeal", { mealId: meal.id })}>Amount<//>
              `}
              <${Button} kind="quiet" onClick=${() => nav.open("Meal", { mealId: meal.id })}>Edit<//>
            </div>
          </section>
        `,
      )}
      <${SwitchRow}
        label="Show on the Today screen"
        note="The last four you ate. Turned off, your meals are only in this list."
        isOn=${log.settings().mealsOnToday}
        onChange=${(mealsOnToday) => log.changeSettings({ mealsOnToday })}
      />
    </div>
    <footer><${Button} kind="outlined" wide onClick=${() => nav.open("Meal", { mealId: log.createMeal() })}>Add a preset meal<//></footer>
  `;
}

/** One preset meal: its calories per 100 g, or its ingredients. Everything is saved as soon as it is typed. */
export function Meal({ app, mealId }) {
  const { log, nav } = app;
  const meal = log.meal(mealId);
  const [name, setName] = useState(meal?.row.name ?? "");
  const [isTyped, setIsTyped] = useState(() => Boolean(meal && (meal.isTyped || meal.ingredients.length === 0)));
  const shown = (value) => (value == null ? "" : formatAmount(value));
  const [kcal, setKcal] = useState(() => shown(meal?.row.typedKcalPer100g));
  const [cookedGrams, setCookedGrams] = useState(() => shown(meal?.row.cookedGrams));
  const once = useOnce();
  if (!meal) return null;

  const possibleKcal = (typed) => {
    const number = parseNumber(typed);
    return number !== null && number <= MAX_KCAL_PER_100G ? number : null;
  };
  const chooseKind = (typed) => {
    setIsTyped(typed);
    log.changeMeal(mealId, { typedKcalPer100g: typed ? possibleKcal(kcal) : null });
  };
  const remove = once(() => {
    const undo = log.deleteMeal(meal);
    nav.back();
    app.show(`${meal.name} deleted`, undo);
  });
  const eat = () => nav.open("EatMeal", { mealId });

  return html`
    <${TopBar} title="Preset meal" onBack=${nav.back}><${TextButton} danger onClick=${remove}>Delete<//><//>
    <div class="scroll stack">
      <${Field}
        label="Name this meal"
        placeholder="Name this meal"
        value=${name}
        onInput=${(typed) => {
          setName(typed);
          log.changeMeal(mealId, { name: typed.trim() });
        }}
      />
      <div class="choices plain">
        <${Choice} selected=${isTyped} onClick=${() => chooseKind(true)}>Just calories<//>
        <${Choice} selected=${!isTyped} onClick=${() => chooseKind(false)}>Scan ingredients<//>
      </div>
      ${isTyped
        ? html`<${TypedCalories}
            kcal=${kcal}
            onKcal=${(typed) => {
              setKcal(typed);
              log.changeMeal(mealId, { typedKcalPer100g: possibleKcal(typed) });
            }}
          />`
        : meal.ingredients.length === 0
          ? html`<p class="quiet-text">Scan each ingredient and type its weight. Then weigh the finished meal, and you get its calories per 100 g.</p>`
          : html`<${Ingredients}
              app=${app}
              meal=${meal}
              cookedGrams=${cookedGrams}
              onCookedGrams=${(typed) => {
                setCookedGrams(typed);
                log.changeMeal(mealId, { cookedGrams: parseNumber(typed) });
              }}
            />`}
    </div>
    <footer>
      ${isTyped
        ? html`
            ${meal.isReady && html`<${Button} kind="quiet" onClick=${eat}>Eat this<//>`}
            <${Button} wide disabled=${!meal.isReady} onClick=${nav.back}>Save<//>
          `
        : html`
            <${Button} icon="barcode" wide onClick=${() => nav.open("Scan", { mealId })}>Scan<//>
            <${Button} kind="quiet" onClick=${() => nav.open("Search", { mealId })}>Search<//>
            ${meal.isReady &&
            html`
              <${Button} kind="quiet" onClick=${eat}>Eat<//>
              <${Button} kind="quiet" onClick=${nav.back}>Save<//>
            `}
          `}
    </footer>
  `;
}

function TypedCalories({ kcal, onKcal }) {
  const problem = kcalProblem(kcal);
  return html`
    <${Labeled} label="Calories">
      <${Field} label="Calories" suffix="kcal per 100 g" isNumber value=${kcal} onInput=${onKcal} />
      <p class="small ${problem ? "danger" : "quiet-text"}">${problem ?? "When you eat it, you only type how many grams you have."}</p>
    <//>
  `;
}

export function kcalProblem(typed) {
  if (typed.trim() === "") return null;
  const number = parseNumber(typed);
  if (number === null) return "That isn't a number.";
  return number > MAX_KCAL_PER_100G ? "More than 900 kcal per 100 g isn't possible. Is it the kJ number?" : null;
}

function Ingredients({ app, meal, cookedGrams, onCookedGrams }) {
  const { log, nav } = app;
  const { pot } = meal;
  const changePortions = (change) => log.changeMeal(meal.id, { portions: Math.min(Math.max(pot.portions + change, 1), 99) });
  return html`
    <section class="panel goal-line">
      <div>
        <p class="small quiet-text">kcal per 100 g</p>
        <p class="big-number">${formatAmount(pot.kcalPer100g)}</p>
      </div>
      <div class="right bottom">
        <p class="bold">${formatKcal(displayedKcal(pot.kcalPer100g, pot.portionGrams))} kcal</p>
        <p class="small quiet-text">${pot.portions === 1 ? "Whole:" : "1 portion,"} ${formatAmount(pot.portionGrams)} g</p>
      </div>
    </section>
    <div class="two-columns">
      <${Labeled} label="Total weight (g)">
        <${Field} label="Total weight (g)" placeholder=${formatAmount(pot.rawGrams)} isNumber value=${cookedGrams} onInput=${onCookedGrams} />
      <//>
      <${Labeled} label="Portions">
        <${Stepper} value=${pot.portions} less="Fewer portions" more="More portions" onLess=${() => changePortions(-1)} onMore=${() => changePortions(1)} />
      <//>
    </div>
    <p class="small ${pot.isTooLight ? "danger" : "quiet-text"}">
      ${pot.isTooLight
        ? "That can't be right: the meal would have more than 900 kcal per 100 g. Check the total weight."
        : "Weigh the finished meal once, without the pot. That gives its calories per 100 g. Left empty, the weights of the ingredients are added up."}
    </p>
    <div>
      <h2>Ingredients</h2>
      ${meal.ingredients.map(
        (ingredient) => html`
          <button class="row" key=${ingredient.id} onClick=${() => nav.open("ChangeAmount", { ingredientId: ingredient.id })}>
            <span class="grow">${ingredient.name}</span>
            <span class="small quiet-text">${formatAmount(ingredient.grams)} g</span>
            <span class="bold">${formatKcal(displayedKcal(ingredient.kcalPer100g, ingredient.grams))}</span>
          </button>
        `,
      )}
    </div>
  `;
}
