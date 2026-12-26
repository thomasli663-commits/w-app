// Weight, the plan to lose or gain, and water weight.

import { plusDays } from "../dates.js";
import { Legend, WeightChart } from "../charts.js";
import { formatDate, formatKcal, formatKg, formatKgChange, longDay, plural } from "../format.js";
import { LOWEST_GOAL_KCAL, LOW_GOAL_KCAL, formatAmount, isUnlikelyWeight, parseNumber, weightPlan } from "../nutrition.js";
import {
  Button,
  Choice,
  DateField,
  Field,
  Labeled,
  Notice,
  NumberWithUnit,
  Stepper,
  SwitchRow,
  TextButton,
  TopBar,
  ValueRow,
  html,
  useOnce,
  useState,
} from "../ui.js";

/** Closer to the plan than a scale can tell. */
const ON_PLAN_KG = 0.15;

const weeksText = (weeks) => `${weeks} ${plural(weeks, "week", "weeks")}`;

export function Weight({ app }) {
  const { log, nav } = app;
  const today = log.today();
  const weights = log.weights();
  const latest = weights.at(-1);
  const plan = log.plan();
  const type = (date) => nav.open("DayNumber", { date, value: "Weight" });
  return html`
    <${TopBar} title="Weight" onBack=${nav.back}><${TextButton} onClick=${() => nav.open("PastDays")}>Past days<//><//>
    <div class="scroll stack">
      ${latest && html`<${LatestWeight} latest=${latest} plan=${plan} today=${today} />`}
      ${latest
        ? html`<${WeightHistory} weights=${weights} plan=${plan} today=${today} />`
        : html`<p class="quiet-text">
            Weigh yourself in the morning and enter it here. Your weight then shows as a line. For earlier days, tap Past days.
          </p>`}
      <div>
        <${ValueRow}
          label="Cut or bulk"
          value=${plan ? `${plan.kind === "Cut" ? "−" : "+"}${formatAmount(plan.changeKg)} kg in ${weeksText(plan.weeks)}` : "Set up"}
          onClick=${() => nav.open("Plan")}
        />
        <${ValueRow} label="Calories burned" note="From Apple Health or typed in, checked against your weight" value="Open" onClick=${() => nav.open("Burn")} />
      </div>
      ${latest &&
      html`<div>
        <h2>Entries</h2>
        ${weights
          .toReversed()
          .map(
            ({ date, kg }) => html`
              <button class="row" key=${date} onClick=${() => type(date)}>
                <span class="grow">${date === today ? "Today" : formatDate(date, today)}</span><span class="bold">${formatKg(kg)} kg</span>
              </button>
            `,
          )}
      </div>`}
    </div>
    <footer><${Button} wide onClick=${() => type(today)}>${latest?.date === today ? "Change today's weight" : "Enter today's weight"}<//></footer>
  `;
}

function LatestWeight({ latest, plan, today }) {
  const ahead = plan && latest.date >= plan.startDate ? plan.kgAhead(latest.kg, latest.date) : null;
  return html`
    <section class="panel">
      <p class="small quiet-text">${latest.date === today ? "Today" : longDay(latest.date)}</p>
      <${NumberWithUnit} number=${formatKg(latest.kg)} unit="kg" />
      ${ahead !== null &&
      html`<p class="quiet-text">
        ${Math.abs(ahead) < ON_PLAN_KG ? "Right on plan" : `${formatKg(Math.abs(ahead))} kg ${ahead > 0 ? "ahead of" : "behind"} your plan`}
      </p>`}
    </section>
  `;
}

const RANGES = { "30 days": 30, "90 days": 90, All: null, Plan: null };

function WeightHistory({ weights, plan, today }) {
  const [chosen, setChosen] = useState(null);
  const range = chosen && (chosen !== "Plan" || plan) ? chosen : plan ? "Plan" : "30 days";
  const first = range === "All" ? weights[0].date : range === "Plan" ? plan.startDate : plusDays(today, -RANGES[range]);
  const last = range === "Plan" && plan.endDate > today ? plan.endDate : today;
  const inRange = weights.filter(({ date }) => date >= first && date <= last).map(({ date, kg }) => [date, kg]);
  const expected = plan ? expectedBetween(plan, first, last) : [];
  const summary =
    inRange.length < 2 ? null : `${formatKgChange(inRange.at(-1)[1] - inRange[0][1])} kg since ${formatDate(inRange[0][0], today)}`;
  return html`
    <div class="choices plain">
      ${Object.keys(RANGES)
        .filter((name) => name !== "Plan" || plan)
        .map((name) => html`<${Choice} selected=${name === range} onClick=${() => setChosen(name)}>${name}<//>`)}
    </div>
    ${inRange.length + expected.length === 0
      ? html`<p class="quiet-text">No weight in this time.</p>`
      : html`
          <${WeightChart}
            weights=${inRange}
            expected=${expected}
            first=${first}
            last=${last}
            dateLabel=${(date) => formatDate(date, today)}
            description=${summary ?? "Weight"}
          />
          <div class="legends">
            <${Legend} kind="weight">Your weight<//>
            ${expected.length > 1 && html`<${Legend} kind="plan">The plan<//>`}
          </div>
          ${summary && html`<p>${summary}</p>`}
        `}
  `;
}

/** The corners of the plan's line in this range: straight until its end, then flat. */
function expectedBetween(plan, first, last) {
  const from = first > plan.startDate ? first : plan.startDate;
  if (from > last) return [];
  const corner = plan.endDate < from ? from : plan.endDate > last ? last : plan.endDate;
  return [...new Set([from, corner, last])].map((date) => [date, plan.expectedKg(date)]);
}

const clamp = (number, low, high) => Math.min(Math.max(number, low), high);

export function Plan({ app }) {
  const { log, nav } = app;
  const today = log.today();
  const [saved] = useState(log.plan);
  const [kind, setKind] = useState(saved?.kind ?? "Cut");
  const [startDate, setStartDate] = useState(saved?.startDate ?? today);
  const [startKg, setStartKg] = useState(() => {
    const kg = saved?.startKg ?? log.weights().at(-1)?.kg;
    return kg === undefined ? "" : formatAmount(kg);
  });
  const [changeKg, setChangeKg] = useState(saved?.changeKg ?? 5);
  const [weeks, setWeeks] = useState(saved?.weeks ?? 10);
  const [setsGoal, setSetsGoal] = useState(saved ? Boolean(log.settings().planSetsGoal) : true);
  const once = useOnce();

  const kg = parseNumber(startKg);
  const plan = kg === null || isUnlikelyWeight(kg, startDate, new Map()) ? null : weightPlan({ kind, startDate, startKg: kg, changeKg, weeks });
  const burned = log.burn()?.kcal ?? null;
  const finish = (message, undo) => {
    nav.back();
    app.show(message, undo);
  };
  return html`
    <${TopBar} title="Cut or bulk" onBack=${nav.back}>
      ${saved && html`<${TextButton} danger onClick=${once(() => finish("Plan ended", log.setPlan(null, false)))}>End plan<//>`}
    <//>
    <div class="scroll stack">
      <div class="choices plain">
        ${["Cut", "Bulk"].map((name) => html`<${Choice} selected=${kind === name} onClick=${() => setKind(name)}>${name}<//>`)}
      </div>
      <div class="two-columns">
        <${Labeled} label="Start"><${DateField} label="Start" date=${startDate} latest=${today} onDate=${setStartDate} /><//>
        <${Labeled} label="Starting weight"><${Field} label="Starting weight" isNumber suffix="kg" value=${startKg} onInput=${setStartKg} /><//>
      </div>
      <${Labeled} label=${kind === "Cut" ? "Lose" : "Gain"}>
        <${Stepper}
          value=${`${formatAmount(changeKg)} kg`}
          less="Less"
          more="More"
          onLess=${() => setChangeKg(clamp(changeKg - 0.5, 0.5, 50))}
          onMore=${() => setChangeKg(clamp(changeKg + 0.5, 0.5, 50))}
        />
      <//>
      <${Labeled} label="In">
        <${Stepper}
          value=${weeksText(weeks)}
          less="Fewer weeks"
          more="More weeks"
          onLess=${() => setWeeks(clamp(weeks - 1, 1, 104))}
          onMore=${() => setWeeks(clamp(weeks + 1, 1, 104))}
        />
      <//>
      ${plan
        ? html`
            <${PlanResult} plan=${plan} burned=${burned} today=${today} onBurn=${() => nav.open("Burn")} />
            <${SwitchRow} label="Use as daily goal" note="The goal then follows the calories you burn." isOn=${setsGoal} onChange=${setSetsGoal} />
          `
        : html`<p class="quiet-text">Enter your starting weight to see the plan.</p>`}
    </div>
    <footer>
      <${Button}
        wide
        disabled=${!plan || (burned !== null && plan.isImpossible(burned))}
        onClick=${once(() => finish("Plan saved", log.setPlan(plan, setsGoal)))}
      >
        ${saved ? "Save" : "Start plan"}
      <//>
    </footer>
  `;
}

function PlanResult({ plan, burned, today, onBurn }) {
  const isCut = plan.kind === "Cut";
  const isImpossible = burned !== null && plan.isImpossible(burned);
  const goal = burned === null || isImpossible ? null : plan.goalKcal(burned);
  const change = formatKcal(Math.abs(Math.round(plan.dailyChangeKcal)));
  const warning = isImpossible
    ? `This would leave you less than ${formatKcal(LOWEST_GOAL_KCAL)} kcal a day. Take more weeks.`
    : goal !== null && goal < LOW_GOAL_KCAL
      ? `That's less than ${formatKcal(LOW_GOAL_KCAL)} kcal a day. Take more weeks, or ask a doctor first.`
      : plan.isFast
        ? `That's fast. ${weeksText(plan.gentlerWeeks)} would be easier to keep up.`
        : null;
  return html`
    <section class="panel">
      <p class="small quiet-text">${goal === null ? "Compared with what you burn, per day" : "You can eat per day"}</p>
      <${NumberWithUnit} number=${goal === null ? (isCut ? "−" : "+") + change : formatKcal(goal)} unit="kcal" />
      <p class="quiet-text">${change} kcal ${isCut ? "less" : "more"} than you burn. That's ${plan.kgPerWeek.toFixed(2)} kg a week.</p>
    </section>
    <div>
      <${ValueRow} label="You burn per day" value=${burned === null ? "Set up" : `${formatKcal(burned)} kcal`} onClick=${onBurn} />
      <${ValueRow} label="Weight at the end" note=${formatDate(plan.endDate, today)} value=${`${formatKg(plan.endKg)} kg`} />
    </div>
    ${warning && html`<${Notice}>${warning}<//>`}
  `;
}

const MOST_WATER_KG = 5;

/** Water gained or lost for a known reason, which would otherwise look like fat. */
export function Water({ app }) {
  const { log, nav } = app;
  const today = log.today();
  const [saved] = useState(log.water);
  const [isMore, setIsMore] = useState(!saved || saved.toKg >= 0);
  const [since, setSince] = useState(saved?.since ?? today);
  const [[from, to], setRange] = useState(saved ? [Math.abs(saved.fromKg), Math.abs(saved.toKg)] : [1, 2]);
  const once = useOnce();
  const finish = (water) =>
    once(() => {
      log.setWater(water);
      nav.back();
    });
  const changeFrom = (step) => {
    const kg = clamp(from + step, 0, MOST_WATER_KG);
    setRange([kg, Math.max(to, kg)]);
  };
  const changeTo = (step) => {
    const kg = clamp(to + step, 0.5, MOST_WATER_KG);
    setRange([Math.min(from, kg), kg]);
  };
  const stepper = (label, kg, change) => html`
    <${Labeled} label=${label}>
      <${Stepper} value=${`${formatAmount(kg)} kg`} less=${`${label}, less`} more=${`${label}, more`} onLess=${() => change(-0.5)} onMore=${() => change(0.5)} />
    <//>
  `;
  const sign = isMore ? 1 : -1;
  return html`
    <${TopBar} title="Water weight" onBack=${nav.back}>${saved && html`<${TextButton} danger onClick=${finish(null)}>Remove<//>`}<//>
    <div class="scroll stack">
      <p class="quiet-text">
        Water isn't fat, but the scale can't tell. Creatine often adds 1 to 2 kg. The first days of a cut often take some off. The app takes this
        out of your weight, spread over the first two weeks. The wider the range, the longer the error bar.
      </p>
      <div class="choices plain">
        <${Choice} selected=${isMore} onClick=${() => setIsMore(true)}>More water<//>
        <${Choice} selected=${!isMore} onClick=${() => setIsMore(false)}>Less water<//>
      </div>
      <${Labeled} label="Since"><${DateField} label="Since" date=${since} latest=${today} onDate=${setSince} /><//>
      <div class="two-columns">${stepper("At least", from, changeFrom)} ${stepper("At most", to, changeTo)}</div>
    </div>
    <footer><${Button} wide onClick=${finish({ since, fromKg: sign * from, toKg: sign * to })}>Save<//></footer>
  `;
}
