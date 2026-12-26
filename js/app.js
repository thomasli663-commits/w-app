// Starts the app and connects its screens.

import { basicFoodSearch } from "./food-search.js";
import { createLog } from "./log.js";
import { createMotivation } from "./motivation.js";
import { createNavigation } from "./nav.js";
import { formatAmount } from "./nutrition.js";
import { lookUpProduct } from "./products.js";
import { loadReader } from "./scanner.js";
import { openStore } from "./store.js";
import { html, useEffect, useState } from "./ui.js";
import { render } from "../vendor/htm-preact.js";
import { AddFood, ChangeAmount, EatMeal, Goal, QuickCalories, TypedBurn } from "./screens/amounts.js";
import { Plan, Water, Weight } from "./screens/body.js";
import { Burn, HealthSetup, Resting } from "./screens/burn.js";
import { Data, lastBackup } from "./screens/data.js";
import { Calendar, DayNumber, History, PastDays } from "./screens/days.js";
import { FoodForm, Search } from "./screens/foods.js";
import { Install } from "./screens/install.js";
import { Meal, Meals } from "./screens/meals.js";
import { Greeting, Motivation, Photo } from "./screens/motivation.js";
import { Scan } from "./screens/scan.js";
import { Today } from "./screens/today.js";

const SCREENS = {
  AddFood,
  Burn,
  Calendar,
  ChangeAmount,
  Data,
  DayNumber,
  EatMeal,
  FoodForm,
  Goal,
  HealthSetup,
  History,
  Meal,
  Meals,
  Motivation,
  PastDays,
  Photo,
  Plan,
  QuickCalories,
  Resting,
  Scan,
  Search,
  Today,
  TypedBurn,
  Water,
  Weight,
};

const MESSAGE_MS = 10_000;
const LONG_BREAK_MS = 30 * 60_000;

function App({ app }) {
  const [, setTurn] = useState(0);
  useEffect(() => {
    app.refresh = () => setTurn((turn) => turn + 1);
    app.refresh();
  }, []);
  const { stack } = app.nav;
  return html`
    ${stack.map(({ key, name, params }, i) => {
      const isTop = i === stack.length - 1;
      // The screens below stay as they are, so that going back finds them where they were.
      return html`<main class="screen" key=${key} data-screen=${name} hidden=${!isTop} inert=${!isTop}><${SCREENS[name]} app=${app} ...${params} /></main>`;
    })}
    ${app.message &&
    html`
      <div class="message" role="status" key=${app.message.key}>
        <span class="grow">${app.message.text}</span>
        ${app.message.undo &&
        html`<button
          class="text-button"
          onClick=${() => {
            const { undo } = app.message;
            app.dismiss();
            undo();
          }}
        >
          Undo
        </button>`}
      </div>
    `}
    ${app.greeting && html`<${Greeting} photo=${app.greeting.photo} onClose=${app.closeGreeting} onManage=${app.greeting.wasAskedFor ? app.managePhotos : null} />`}
  `;
}

function createApp(store, searchBasicFoods) {
  let timer = null;
  const log = createLog(store, { lookUp: lookUpProduct, searchBasicFoods });
  const app = {
    store,
    log,
    motivation: createMotivation(store, log.today),
    message: null,
    greeting: null,
    refresh() {},

    /** One message at a time, with a way to undo what it says. */
    show(text, undo) {
      clearTimeout(timer);
      app.message = { key: performance.now(), text, undo };
      timer = setTimeout(app.dismiss, MESSAGE_MS);
      app.refresh();
    },
    dismiss() {
      clearTimeout(timer);
      app.message = null;
      app.refresh();
    },

    addPortion(meal) {
      const grams = meal.pot.portionGrams;
      app.show(`${meal.name} added, ${formatAmount(grams)} g`, log.eatMeal(meal, grams));
    },
    isEmpty: () => ["foods", "entries", "meals", "weights", "burned_days"].every((table) => store.all(table).length === 0),
    lastBackup: () => lastBackup(store, log.today()),

    motivate() {
      const photo = app.motivation.next();
      if (photo) {
        app.greeting = { photo, wasAskedFor: true };
        app.refresh();
      } else app.nav.open("Motivation");
    },
    greet() {
      const photo = app.nav.stack.at(-1).name === "Today" && !app.greeting ? app.motivation.unseenToday() : null;
      if (photo) app.greeting = { photo, wasAskedFor: false };
    },
    closeGreeting() {
      app.greeting = null;
      app.motivation.seen();
      app.refresh();
    },
    managePhotos() {
      app.closeGreeting();
      app.nav.open("Motivation");
    },
  };
  app.nav = createNavigation("Today", () => {
    // Undo stays possible on the screen it leads back to, but not three screens later.
    if (app.message && app.nav.stack.length > 1) {
      clearTimeout(timer);
      app.message = null;
    }
    app.refresh();
  });
  return app;
}

/** Screens from yesterday, or for an earlier day, would log to the wrong day by mistake. */
function followTheDay(app) {
  let date = app.log.today();
  let leftAt = Infinity;
  const comeBack = () => {
    const today = app.log.today();
    if (today !== date || (Date.now() - leftAt > LONG_BREAK_MS && app.log.earlierDay)) {
      app.log.show(today);
      app.nav.backTo("Today");
      date = today;
    }
    app.greet();
    app.refresh();
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") leftAt = Date.now();
    else comeBack();
  });
}

/** The keyboard covers the page without making it smaller, so the buttons at the bottom would be hidden. */
function followTheKeyboard() {
  const view = globalThis.visualViewport;
  if (!view) return;
  const fit = () => {
    const style = document.documentElement.style;
    const isOpen = innerHeight - view.height > 100;
    style.setProperty("--view-height", isOpen ? `${view.height}px` : "100%");
    style.setProperty("--view-top", isOpen ? `${view.offsetTop}px` : "0px");
    document.documentElement.classList.toggle("has-keyboard", isOpen);
  };
  view.addEventListener("resize", fit);
  view.addEventListener("scroll", fit);
}

/** A new version is loaded in the background and used once nothing is open. */
async function followUpdates(app) {
  if (!("serviceWorker" in navigator)) return;
  const wasControlled = Boolean(navigator.serviceWorker.controller);
  let isReloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", async () => {
    if (!wasControlled || isReloading) return;
    isReloading = true;
    await app.store.saved();
    location.reload();
  });
  const registration = await navigator.serviceWorker.register("sw.js", { updateViaCache: "none" });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") registration.update().catch(() => {});
    else if (app.nav.stack.length === 1) registration.waiting?.postMessage("use now");
  });
}

const isIPhone = /iPhone|iPad/.test(navigator.userAgent);
const isInstalled = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;

async function start() {
  const root = document.getElementById("app");
  if (isIPhone && !isInstalled) {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
    root.textContent = "";
    render(html`<${Install} />`, root);
    return;
  }
  let app = null;
  const store = await openStore({
    onChange: () => app?.refresh(),
    onError: () => app?.show("This couldn't be saved. Is the iPhone's storage full? Close W app and open it again."),
  });
  const foods = await fetch(new URL("../data/basic-foods.tsv", import.meta.url)).then((answer) => answer.text());
  app = createApp(store, basicFoodSearch(foods));
  // For the tests, and to look into a problem.
  globalThis.wApp = app;
  navigator.storage?.persist?.().catch(() => {});
  followTheDay(app);
  followTheKeyboard();
  app.greet();
  root.textContent = "";
  render(html`<${App} app=${app} />`, root);
  followUpdates(app).catch(() => {});
  // Ready before the first scan.
  setTimeout(() => loadReader().catch(() => {}), 1_500);
}

start().catch((error) => {
  console.error(error);
  document.getElementById("app").innerHTML =
    '<p class="failed">W app couldn’t start. Close it completely and open it again. Your data is still there.</p>';
});
