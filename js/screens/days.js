// Other days than today: the calendar, the last seven days, and filling in what is missing.

import { daysBetween, monthOf, plusDays, plusMonths, weekday } from "../dates.js";
import { DayBars, Legend } from "../charts.js";
import { formatKcal, formatKg, longDay, monthName, plural, shortDay, shortWeekday } from "../format.js";
import { isWholeDay } from "../log.js";
import {
  LONGEST_DAYS,
  formatAmount,
  isUnlikelyWeight,
  kcalInput,
  padInput,
  padValue,
  sevenDayAverage,
} from "../nutrition.js";
import { Button, IconButton, NumberPad, NumberWithUnit, TextButton, TopBar, html, useOnce, useState } from "../ui.js";

/** Shows a day on the first screen. */
function showDay(app, date) {
  app.log.show(date);
  app.nav.backTo("Today");
  app.refresh();
}

/** One month at a time, up to the current one. A dot marks the days with something logged. */
export function Calendar({ app }) {
  const { log, nav } = app;
  const today = log.today();
  const shown = log.earlierDay ?? today;
  const [month, setMonth] = useState(() => monthOf(shown));
  const logged = log.loggedDays();
  const first = `${month}-01`;
  const days = daysBetween(first, `${plusMonths(month, 1)}-01`);
  const monday = "2024-01-01";
  return html`
    <${TopBar} title="Calendar" onBack=${nav.back} />
    <div class="scroll padded">
      <div class="month">
        <h2 class="grow">${monthName(month)}</h2>
        <${IconButton} icon="back" label="One month back" onClick=${() => setMonth(plusMonths(month, -1))} />
        <${IconButton} icon="back" class="forward" label="One month forward" disabled=${month >= monthOf(today)} onClick=${() => setMonth(plusMonths(month, 1))} />
      </div>
      <div class="calendar" aria-hidden="true">
        ${[0, 1, 2, 3, 4, 5, 6].map((day) => html`<span class="weekday">${shortWeekday(plusDays(monday, day))}</span>`)}
      </div>
      <div class="calendar" key=${month}>
        ${Array.from({ length: days }, (_, i) => plusDays(first, i)).map((date, i) => {
          const isLogged = logged.has(date);
          return html`
            <button
              class="day ${date === today ? "is-today" : ""} ${isLogged ? "is-logged" : ""}"
              style=${i === 0 ? { gridColumnStart: weekday(date) + 1 } : undefined}
              aria-label=${longDay(date) + (isLogged ? ", logged" : "")}
              aria-pressed=${date === shown}
              disabled=${date > today}
              onClick=${() => showDay(app, date)}
            >
              ${Number(date.slice(8))}
            </button>
          `;
        })}
      </div>
    </div>
    <footer><${Button} wide onClick=${() => showDay(app, today)}>Go to today<//></footer>
  `;
}

export function History({ app }) {
  const { log, nav } = app;
  const today = log.today();
  const perDay = log.eatenPerDay(plusDays(today, -7), today);
  const average = sevenDayAverage(perDay, today);
  const goal = log.goal()?.kcal ?? null;
  const days = [7, 6, 5, 4, 3, 2, 1, 0].map((ago) => plusDays(today, -ago));
  const empty = days.filter((day) => day !== today && !perDay.has(day)).length;
  const bars = days.map((day) => {
    const kcal = perDay.get(day);
    return {
      value: kcal ?? 0,
      label: day === today ? "Today" : shortWeekday(day),
      description: kcal === undefined ? `${longDay(day)}: nothing logged` : `${longDay(day)}: ${formatKcal(kcal)} kcal`,
      isHighlighted: day !== today,
      onClick: () => showDay(app, day),
    };
  });
  return html`
    <${TopBar} title="Last 7 days" onBack=${nav.back}>
      <${TextButton} onClick=${() => nav.open("Goal")}>${goal === null ? "Set daily goal" : "Change daily goal"}<//>
    <//>
    <div class="scroll stack">
      <section class="panel">
        <p class="small quiet-text">Average per day</p>
        <${NumberWithUnit} number=${average === null ? "–" : formatKcal(average)} unit="kcal" />
        ${average !== null &&
        goal !== null &&
        html`<p class="quiet-text">${formatKcal(Math.abs(average - goal))} ${average > goal ? "over" : "under"} your goal of ${formatKcal(goal)}</p>`}
      </section>
      <${DayBars} bars=${bars} goal=${goal} />
      ${goal !== null && html`<${Legend} kind="goal">Your goal, ${formatKcal(goal)} kcal<//>`}
      <p class="small quiet-text">
        Today isn't in the average, because it isn't over yet.
        ${empty > 0 && ` ${empty} ${plural(empty, "empty day is", "empty days are")} left out.`} Tap a day to open it.
      </p>
    </div>
    <footer><${Button} kind="outlined" wide onClick=${() => nav.open("PastDays")}>Fill in past days<//></footer>
  `;
}

const VALUES = ["Eaten", "Weight", "Burned"];
const NOTES = {
  Eaten: "Everything you ate on this day.",
  Weight: "Best weighed in the morning, before eating.",
  Burned: "The total for this day, with what you burn at rest.",
};

/** The last four weeks in one table, to fill in what isn't known yet. */
export function PastDays({ app }) {
  const { log, nav } = app;
  const today = log.today();
  const eaten = log.eatenPerDay(plusDays(today, -LONGEST_DAYS), plusDays(today, -1));
  const weights = log.weightPerDay();
  const burned = log.burnedPerDay();
  const days = Array.from({ length: LONGEST_DAYS }, (_, i) => plusDays(today, -1 - i));
  const cell = (date, value, number, onClick) => html`
    <button
      class="cell ${number === null ? "" : "is-filled"}"
      aria-label=${`${value}, ${longDay(date)}: ${number ?? "empty"}`}
      onClick=${onClick ?? (() => nav.open("DayNumber", { date, value, fillIn: true }))}
    >
      ${number ?? "+"}
    </button>
  `;
  const format = (number, write) => (number === undefined ? null : write(number));
  return html`
    <${TopBar} title="Past days" onBack=${nav.back} />
    <p class="small quiet-text padded">Tap an empty field and type the number. The app then goes on to the next empty day.</p>
    <div class="table table-head small"><span>Day</span>${VALUES.map((value) => html`<span class="center">${value}</span>`)}</div>
    <div class="scroll">
      ${days.map((date) => {
        // Single foods are changed there and not as one number.
        const hasFoods = log.entriesOn(date).some((entry) => !isWholeDay(entry));
        return html`
          <div class="table" key=${date}>
            <span>${shortDay(date)}</span>
            ${cell(date, "Eaten", format(eaten.get(date), formatKcal), hasFoods ? () => showDay(app, date) : null)}
            ${cell(date, "Weight", format(weights.get(date), formatKg))}
            ${cell(date, "Burned", format(burned.get(date), formatKcal))}
          </div>
        `;
      })}
    </div>
  `;
}

/** What is known about a day: the number to start with, whether it can be deleted, and all filled days. */
function startOf(log, date, value) {
  if (value === "Eaten") {
    const saved = log.wholeDay(date);
    return {
      input: kcalInput(saved?.fixedKcal ?? 0),
      canDelete: saved !== null,
      filled: log.loggedDays(),
      last: plusDays(log.today(), -1),
    };
  }
  if (value === "Weight") {
    const weights = log.weightPerDay();
    // An empty day suggests the weight before it, because it is close and shows the format.
    const before = [...weights].filter(([day]) => day < date).at(-1)?.[1];
    const kg = weights.get(date) ?? before;
    return { input: padInput(kg === undefined ? "0" : formatAmount(kg)), canDelete: weights.has(date), filled: weights, last: log.today() };
  }
  const saved = log.burnedDay(date);
  return { input: kcalInput(saved?.kcal ?? 0), canDelete: saved !== null, filled: log.burnedPerDay(), last: plusDays(log.today(), -1) };
}

/** Types in one value of a day. With fillIn, it goes on to the next day that is still empty. */
export function DayNumber({ app, date, value, fillIn }) {
  const { log, nav } = app;
  // As it was when the screen opened. Saving must not change the button on the way out.
  const [{ input: start, canDelete, next }] = useState(() => {
    const { filled, last, ...known } = startOf(log, date, value);
    let day = null;
    if (fillIn && !filled.has(date)) {
      day = plusDays(date, 1);
      while (day <= last && filled.has(day)) day = plusDays(day, 1);
      if (day > last) day = null;
    }
    return { ...known, next: day };
  });
  const [input, setInput] = useState(start);
  const [isUnlikely, setIsUnlikely] = useState(false);
  const once = useOnce();

  const goOn = () => nav.replace("DayNumber", { date: next, value, fillIn });
  const save = once(() => {
    const number = padValue(input);
    const undo =
      value === "Eaten"
        ? log.setWholeDay(date, Math.round(number))
        : value === "Weight"
          ? log.saveWeight(date, number)
          : log.saveBurned(date, Math.round(number));
    if (next) return goOn();
    nav.back();
    app.show(`${value} saved`, undo);
  });
  const saveIfLikely = () => {
    const others = new Map(log.weightPerDay());
    others.delete(date);
    // Asks once before saving a weight that is probably a typing mistake.
    if (value === "Weight" && !isUnlikely && isUnlikelyWeight(padValue(input), date, others)) setIsUnlikely(true);
    else save();
  };
  const remove = once(() => {
    const undo =
      value === "Eaten"
        ? log.deleteEntry(log.wholeDay(date))
        : value === "Weight"
          ? log.deleteWeight(log.weights().find((weight) => weight.date === date))
          : log.deleteBurned(log.burnedDay(date));
    nav.back();
    app.show(`${value} deleted`, undo);
  });

  return html`
    <${NumberPad}
      title=${value}
      subtitle=${date === log.today() ? "Today" : longDay(date)}
      onBack=${nav.back}
      action=${canDelete
        ? html`<${TextButton} danger onClick=${remove}>Delete<//>`
        : next && html`<${TextButton} onClick=${goOn}>Skip<//>`}
      input=${input}
      onInput=${(typed) => {
        setInput(typed);
        setIsUnlikely(false);
      }}
      unit=${value === "Weight" ? "kg" : "kcal"}
      result=${isUnlikely
        ? html`<p class="danger">That's far from your other entries. Is it right?</p>`
        : html`<p class="quiet-text">${NOTES[value]}</p>`}
      confirm=${isUnlikely ? "Yes, save it" : next ? `Save, then ${shortDay(next)}` : "Save"}
      onConfirm=${saveIfLikely}
    />
  `;
}
