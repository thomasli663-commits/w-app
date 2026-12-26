import { plusDays } from "../dates.js";
import { dateBelow, formatKcal, formatKg, longWeekday } from "../format.js";
import { entryKcal, isQuick, isWholeDay } from "../log.js";
import { formatAmount, sevenDayAverage } from "../nutrition.js";
import { Button, Icon, IconButton, NumberWithUnit, TextButton, html } from "../ui.js";

const QUICK_MEALS = 4;

export function Today({ app }) {
  const { log, nav } = app;
  const today = log.today();
  const date = log.earlierDay ?? today;
  const entries = log.entriesOn(date);
  const eaten = entries.reduce((total, entry) => total + entryKcal(entry), 0);
  const average = sevenDayAverage(log.eatenPerDay(plusDays(today, -7), plusDays(today, -1)), today);
  const weight = log.weights().at(-1);
  const meals = log.settings().mealsOnToday ? log.allMeals().filter((meal) => meal.isReady).slice(0, QUICK_MEALS) : null;

  const show = (day) => {
    log.show(day);
    app.refresh();
  };
  const openEntry = (entry) => {
    if (isQuick(entry)) nav.open("QuickCalories", { entryId: entry.id });
    else if (isWholeDay(entry)) nav.open("DayNumber", { date: entry.date, value: "Eaten" });
    else nav.open("ChangeAmount", { entryId: entry.id });
  };

  return html`
    <div class="scroll">
      <header class="day-header">
        <button class="day-name" onClick=${() => nav.open("Calendar")}>
          <h1>${date === today ? "Today" : date === plusDays(today, -1) ? "Yesterday" : longWeekday(date)}</h1>
          <p class="small quiet-text">${dateBelow(date, today)}</p>
        </button>
        ${date === today
          ? html`<${IconButton} icon="flame" class="flame" label="Motivation" onClick=${app.motivate} />`
          : html`<${TextButton} onClick=${() => show(today)}>Today<//>`}
        <${IconButton} icon="calendar" label="Calendar" onClick=${() => nav.open("Calendar")} />
        <${IconButton} icon="back" label="One day back" onClick=${() => show(plusDays(date, -1))} />
        <${IconButton} icon="back" class="forward" label="One day forward" disabled=${date >= today} onClick=${() => show(plusDays(date, 1))} />
      </header>
      <${GoalPanel} eaten=${eaten} goal=${log.goal()?.kcal} onGoal=${() => nav.open("Goal")} />
      <div class="tiles">
        <${Tile} label="7-day average" number=${average === null ? null : formatKcal(average)} unit="kcal" onClick=${() => nav.open("History")} />
        <${Tile} label="Weight" number=${weight ? formatKg(weight.kg) : null} unit="kg" onClick=${() => nav.open("Weight")} />
      </div>
      ${meals && html`<${PresetMeals} app=${app} meals=${meals} />`}
      <h2 class="section">Eaten</h2>
      ${entries.length === 0 && html`<${NothingEaten} app=${app} date=${date} isToday=${date === today} />`}
      ${entries.map(
        (entry) => html`
          <button class="row entry" key=${entry.id} onClick=${() => openEntry(entry)}>
            <span class="time small quiet-text">${isWholeDay(entry) ? "" : entry.time.slice(0, 5)}</span>
            <span class="grow">
              ${entry.name}
              ${entry.fixedKcal == null && html`<span class="small quiet-text block">${formatAmount(entry.grams)} g</span>`}
            </span>
            <span class="bold">${formatKcal(entryKcal(entry))}</span>
          </button>
        `,
      )}
      ${app.isEmpty()
        ? html`<div class="padded"><${Button} kind="outlined" wide onClick=${() => nav.open("Data")}>Bring my data from the Pixel<//></div>`
        : html`<button class="row your-data" onClick=${() => nav.open("Data")}><span class="grow quiet-text">Backup</span><span class="small quiet-text">${app.lastBackup()}</span></button>`}
    </div>
    <footer class="today-actions">
      <${Button} kind="quiet" onClick=${() => nav.open("Meals")}>Meals<//>
      <${Button} icon="barcode" wide onClick=${() => nav.open("Scan", {})}>Scan<//>
      <${Button} kind="quiet" onClick=${() => nav.open("Search", {})}>Search<//>
      <${Button} kind="quiet" onClick=${() => nav.open("QuickCalories", {})}>+ kcal<//>
    </footer>
  `;
}

const GoalPanel = ({ eaten, goal, onGoal }) => html`
  <section class="panel goal-panel">
    <div class="goal-line">
      <${NumberWithUnit} number=${formatKcal(eaten)} unit="kcal" />
      <button class="goal" aria-label=${goal == null ? undefined : "Change daily goal"} onClick=${onGoal}>
        ${goal == null
          ? html`<span class="bold gold-text">Set daily goal</span>`
          : html`
              <span class="button-text gold-text block">${formatKcal(Math.abs(goal - eaten))}</span>
              <span class="small quiet-text">${eaten <= goal ? "left of" : "over"} ${formatKcal(goal)}</span>
            `}
      </button>
    </div>
    ${goal != null && html`<div class="track"><div style=${{ width: `${goal > 0 ? Math.min(eaten / goal, 1) * 100 : 0}%` }}></div></div>`}
  </section>
`;

const Tile = ({ label, number, unit, onClick }) => html`
  <button class="tile" onClick=${onClick}>
    <span class="small quiet-text block">${label}</span>
    ${number === null ? html`<span class="bold gold-text">Add</span>` : html`<${NumberWithUnit} number=${number} unit=${unit} size="medium-number" />`}
  </button>
`;

function PresetMeals({ app, meals }) {
  const add = (meal) => (meal.isWeighed ? app.nav.open("EatMeal", { mealId: meal.id }) : app.addPortion(meal));
  return html`
    <div class="section-line">
      <h2 class="section">Preset meals</h2>
      <${TextButton} onClick=${() => app.nav.open("Meal", { mealId: app.log.createMeal() })}>+ New<//>
    </div>
    ${meals.length === 0
      ? html`<p class="quiet-text padded">Save something you eat often: type its calories per 100 g, or scan its ingredients.</p>`
      : html`
          <div class="meal-tiles">
            ${meals.map(
              (meal) => html`
                <button class="meal-tile" key=${meal.id} onClick=${() => add(meal)}>
                  <span class="grow">
                    <span class="bold two-lines">${meal.name}</span>
                    <span class="small quiet-text block">
                      ${meal.isWeighed
                        ? `${formatAmount(meal.kcalPer100g)} kcal per 100\u00a0g`
                        : `${formatAmount(meal.pot.portionGrams)} g, ${formatKcal(meal.portionKcal)} kcal`}
                    </span>
                  </span>
                  <${Icon} name="add" width=${32} height=${32} />
                </button>
              `,
            )}
          </div>
        `}
  `;
}

const NothingEaten = ({ app, date, isToday }) => html`
  <p class="quiet-text padded">
    ${isToday
      ? "Nothing yet today. Scan a product, search for a food, or tap + kcal to type just a number."
      : "Nothing logged on this day."}
  </p>
  ${!isToday &&
  html`<div class="padded">
    <${Button} kind="quiet" wide onClick=${() => app.nav.open("DayNumber", { date, value: "Eaten" })}>Type the calories of the whole day<//>
  </div>`}
`;
