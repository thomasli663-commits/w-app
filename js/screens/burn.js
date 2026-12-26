// The calories burned: where they come from, and what the weight says about them.

import { plusDays } from "../dates.js";
import { ErrorBars } from "../charts.js";
import { formatDate, formatKcal, formatKgChange, plural, shortDay } from "../format.js";
import { readActiveCalories } from "../health.js";
import { isPossibleRest } from "../log.js";
import { MIN_WEIGHTS, SHORTEST_DAYS, formatAmount, kcalInput, padValue } from "../nutrition.js";
import { Button, Notice, NumberPad, NumberWithUnit, SwitchRow, TextButton, TopBar, ValueRow, html, useOnce, useState } from "../ui.js";

/** The name the Shortcut has to have, so that the button can start it. */
export const SHORTCUT = "W app";

const inKcal = (kcal) => `${formatKcal(kcal)} kcal`;
/** An estimate isn't known to the last calorie, and shouldn't look like it. */
const rounded = (kcal) => formatKcal(Math.round(kcal / 10) * 10);

export function Burn({ app }) {
  const { log, nav } = app;
  const settings = log.settings();
  const estimate = log.estimate();
  const water = log.water();
  return html`
    <${TopBar} title="Calories burned" onBack=${nav.back}><${TextButton} onClick=${() => nav.open("PastDays")}>Past days<//><//>
    <div class="scroll stack">
      <${BurnPanel} log=${log} />
      <${FromHealth} app=${app} />
      ${settings.burnFromDays && html`<${LastDays} app=${app} />`}
      <h2>What your weight says</h2>
      ${estimate.isEnough
        ? html`<${Estimate} balance=${estimate} settings=${settings} hasWater=${water !== null} />`
        : html`
            <p class="quiet-text">
              With your calories and your weight, the app can estimate how much you really burn. It needs at least ${MIN_WEIGHTS} weights, and
              calories for most days, over ${SHORTEST_DAYS} days or more. Weights so far: ${estimate.weights}. Days with calories so far:
              ${" "}${estimate.loggedDays}.
            </p>
            <${Button} kind="outlined" wide onClick=${() => nav.open("PastDays")}>Fill in past days<//>
          `}
      <div>
        <${ValueRow}
          label="Water weight"
          note="From creatine, for example"
          value=${water
            ? `${water.toKg < 0 ? "−" : "+"}${formatAmount(Math.abs(water.fromKg))} to ${formatAmount(Math.abs(water.toKg))} kg since ${formatDate(water.since, log.today())}`
            : "None"}
          onClick=${() => nav.open("Water")}
        />
        <${SwitchRow}
          label="Correct my calories burned"
          note="Uses this estimate for the daily goal. The shorter the bar, the more it counts."
          isOn=${settings.correctBurn}
          onChange=${(correctBurn) => log.changeSettings({ correctBurn })}
        />
      </div>
    </div>
  `;
}

function BurnPanel({ log }) {
  const burn = log.burn();
  const source = !burn
    ? "Bring in Apple Health, or type a number."
    : !burn.isAverage
      ? `Your number: ${formatKcal(burn.trackedKcal)}.`
      : burn.until
        ? `Average of the last days there are, up to ${shortDay(burn.until)}: ${formatKcal(burn.trackedKcal)}.`
        : `Average of the last 7 days: ${formatKcal(burn.trackedKcal)}.`;
  const correction = burn?.correctionKcal
    ? ` Your weight ${burn.correctionKcal > 0 ? "adds" : "takes off"} ${formatKcal(Math.abs(burn.correctionKcal))}.`
    : "";
  return html`
    <section class="panel">
      <p class="small quiet-text">You burn per day</p>
      <${NumberWithUnit} number=${burn ? formatKcal(burn.kcal) : "–"} unit="kcal" />
      <p class="quiet-text">${source}${correction}</p>
    </section>
  `;
}

/** Run the Shortcut, come back, and tap Paste. The iPhone lets no web app read Apple Health by itself. */
function FromHealth({ app }) {
  const { log, nav } = app;
  const [problem, setProblem] = useState(null);
  const [isTyping, setIsTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const { restingKcal } = log.settings();

  function use(text) {
    const active = readActiveCalories(text, log.today());
    if (active === null || active.size === 0) {
      setProblem(
        active === null
          ? "That isn't what the shortcut copies. Tap Read first, then come back and paste."
          : "Apple Health has no active calories before today yet. Open the app of your watch or band first, so that it shares them.",
      );
      return;
    }
    setProblem(null);
    setIsTyping(false);
    setTyped("");
    const resting = restingKcal ?? log.restingFrom(active);
    if (resting == null) nav.open("Resting", { active: [...active] });
    else showSaved(app, active, log.saveActive(active, resting));
  }
  async function paste() {
    let text;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      setIsTyping(true);
      return;
    }
    use(text);
  }
  return html`
    <section class="card">
      <p class="bold">From Apple Health</p>
      <div class="buttons">
        <a class="button quiet wide" href=${`shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT)}`}>1. Read</a>
        <${Button} wide onClick=${paste}>2. Paste<//>
      </div>
      ${isTyping &&
      html`
        <textarea
          class="paste-field"
          aria-label="Paste here"
          placeholder="Hold here and choose Paste"
          value=${typed}
          onInput=${(event) => {
            setTyped(event.target.value);
            if (event.target.value.trim()) use(event.target.value);
          }}
        ></textarea>
      `}
      ${problem && html`<${Notice}>${problem}<//>`}
      <p class="small quiet-text">
        Read starts the shortcut, which copies your active calories. Come back here and tap Paste. Once a week is enough.
      </p>
      <div class="link-line">
        <${TextButton} onClick=${() => nav.open("HealthSetup")}>Set up the shortcut<//>
        <${TextButton} onClick=${() => nav.open("TypedBurn")}>Type a number<//>
      </div>
    </section>
    ${restingKcal != null && html`<${ValueRow} label="Burned at rest" note="Added to the active calories" value=${inKcal(restingKcal)} onClick=${() => nav.open("Resting", {})} />`}
  `;
}

const showSaved = (app, active, undo) => app.show(`${active.size} ${plural(active.size, "day", "days")} read from Apple Health`, undo);

/** Asks once for the calories burned at rest, or changes them. */
export function Resting({ app, active = [] }) {
  const { log, nav } = app;
  const [input, setInput] = useState(() => kcalInput(log.settings().restingKcal ?? 0));
  const once = useOnce();
  const kcal = Math.round(padValue(input));
  const isPossible = isPossibleRest(kcal);
  const save = once(() => {
    const days = new Map(active);
    const undo = log.saveActive(days, kcal);
    nav.back();
    if (days.size > 0) showSaved(app, days, undo);
    else app.show(`Burned at rest changed to ${inKcal(kcal)}`, undo);
  });
  return html`
    <${NumberPad}
      title="Burned at rest"
      subtitle="Per day, without any activity"
      onBack=${nav.back}
      input=${input}
      onInput=${setInput}
      unit="kcal"
      result=${kcal > 0 && !isPossible
        ? html`<p class="danger">That can't be right. For most people it's between 1,300 and 2,200.</p>`
        : html`<p class="quiet-text">
            Apple Health only gets the active calories, so this is added to them. Take the total of a full day in your watch's app and subtract its
            active calories.
          </p>`}
      confirm="Save"
      onConfirm=${() => isPossible && save()}
    />
  `;
}

const LastDays = ({ app }) => {
  const { log, nav } = app;
  const today = log.today();
  return html`
    <div>
      <h2>Day by day</h2>
      ${[1, 2, 3, 4, 5, 6, 7].map((ago) => {
        const date = plusDays(today, -ago);
        const day = log.burnedDay(date);
        return html`
          <${ValueRow}
            key=${date}
            label=${shortDay(date)}
            note=${!day ? "Nothing yet" : day.isTyped ? "Typed in by you" : day.activeKcal != null ? `${formatKcal(day.activeKcal)} of it active` : null}
            value=${day ? inKcal(day.kcal) : "–"}
            onClick=${() => nav.open("DayNumber", { date, value: "Burned" })}
          />
        `;
      })}
    </div>
  `;
};

function Estimate({ balance, settings, hasWater }) {
  const { surplusKcal, errorKcal, burnedKcal, eatenKcal, trackedKcal } = balance;
  const headline = `You eat about ${rounded(Math.abs(surplusKcal))} kcal a day ${surplusKcal > 0 ? "more" : "less"} than you burn, give or take ${rounded(errorKcal)}.`;
  const tracker = settings.burnFromDays ? "Your watch" : "Your number";
  const bars = [{ label: "Your weight", value: surplusKcal, error: errorKcal, isMain: true }];
  if (trackedKcal !== null) bars.push({ label: tracker, value: eatenKcal - trackedKcal, error: 0 });
  return html`
    <section class="card">
      <p class="bold">${headline}</p>
      <${ErrorBars} bars=${bars} zeroLabel="as burned" description=${headline} />
      <p class="small quiet-text">
        Estimated from ${balance.days} days. The real number is inside the bar in about 2 of 3 cases. More days make the bar shorter.
      </p>
    </section>
    ${balance.isImplausible &&
    html`<${Notice}>
      That's too far from ${tracker.toLowerCase()} to be right, so it isn't used. Check the past days for missing food or a mistyped number. If you
      started creatine or a cut, set the water weight below.
    <//>`}
    <div>
      <${ValueRow} label="Eaten per day" value=${inKcal(eatenKcal)} />
      <${ValueRow}
        label="Burned per day, by your weight"
        note=${`Between ${rounded(burnedKcal - errorKcal)} and ${rounded(burnedKcal + errorKcal)}`}
        value=${`${rounded(burnedKcal)} kcal`}
      />
      ${trackedKcal !== null && html`<${ValueRow} label=${`Burned per day, ${tracker.toLowerCase()}`} value=${inKcal(trackedKcal)} />`}
      <${ValueRow} label="Weight per week" note=${hasWater ? "Without the water below" : null} value=${`${formatKgChange(balance.kgPerWeek, 2)} kg`} />
    </div>
  `;
}

const STEPS = [
  html`Open the <b>Shortcuts</b> app and tap <b>+</b>. Tap the name at the top, choose <b>Rename</b>, and call it <b>${SHORTCUT}</b>.`,
  html`Search for <b>Find Health Samples</b> and add it. Set the type to <b>Active Energy</b>.`,
  html`Tap <b>Add Filter</b>: <b>Start Date</b>, <b>is in the last</b>, <b>14 days</b>. If more than one device counts your calories, add a second filter: <b>Source</b> is the app of your watch.`,
  html`Set <b>Group by</b> to <b>Day</b> and the unit to <b>kcal</b>.`,
  html`Add the action <b>Text</b>. Put in the variable <b>Health Samples</b> twice, on two lines. Tap the first one and choose <b>Start Date</b>, the second one and choose <b>Value</b>.`,
  html`Add the action <b>Copy to Clipboard</b>. It takes the text by itself.`,
  html`Tap the play button once and allow the access to Apple Health.`,
];

export const HealthSetup = ({ app }) => html`
  <${TopBar} title="Set up the shortcut" onBack=${app.nav.back} />
  <div class="scroll stack">
    <p class="quiet-text">You do this once. The iPhone lets no web app read Apple Health, but a shortcut may.</p>
    <ol class="steps">${STEPS.map((step) => html`<li>${step}</li>`)}</ol>
    <p class="quiet-text">After that, tap <b>Read</b> under Calories burned, come back, and tap <b>Paste</b>.</p>
  </div>
`;
