// The parts that the screens are made of. Colors and text sizes are only in style.css.

import { html, useRef, useState } from "../vendor/htm-preact.js";
import { shortDay } from "./format.js";
import { padDelete, padDigit, padPoint, padValue } from "./nutrition.js";

export { html, useEffect, useRef, useState } from "../vendor/htm-preact.js";

const ICONS = {
  back: ["0 0 24 24", html`<path d="M15,5l-7,7 7,7" stroke-width="2.2" />`],
  barcode: ["0 0 26 24", html`<path d="M2,2v20 M6.5,2v20 M10,2v20 M15.5,2v20 M19,2v20 M24,2v20" stroke-width="2.2" stroke-linecap="butt" />`],
  calendar: ["0 0 24 24", html`<path d="M6,5h12a2,2 0 0 1 2,2v11a2,2 0 0 1 -2,2h-12a2,2 0 0 1 -2,-2v-11a2,2 0 0 1 2,-2zM4,10h16M8,3v4M16,3v4" stroke-width="2" />`],
  deleteDigit: ["0 0 30 24", html`<path d="M10,3h15a2,2 0,0 1,2 2v14a2,2 0,0 1,-2 2h-15l-7,-9z M14,9l6,6 M20,9l-6,6" stroke-width="2.2" />`],
  flame: ["14 20.5 78 66", html`<path fill="currentColor" stroke="none" d="M55,25C57,36 73,44 73,62C73,73.5 64.5,82 54,82C43.5,82 35,73.5 35,62C35,54.5 38.5,49.5 42.5,45.5C43.2,50.5 45.5,53.6 48.8,54.6C47.6,43.5 49,33 55,25Z" />`],
  add: ["0 0 32 32", html`<circle cx="16" cy="16" r="16" class="add-circle" /><path d="M16,9v14 M9,16h14" stroke-width="2.4" class="add-plus" />`],
  share: ["0 0 24 24", html`<path d="M12,15V3M8,6.5L12,2.5L16,6.5M7,10H5.5V21H18.5V10H17" stroke-width="1.8" />`],
};

export function Icon({ name, width = 24, height = 24 }) {
  const [viewBox, shape] = ICONS[name];
  return html`<svg class="icon" viewBox=${viewBox} width=${width} height=${height} aria-hidden="true">${shape}</svg>`;
}

export const IconButton = ({ icon, label, onClick, disabled, class: name = "" }) => html`
  <button class="icon-button ${name}" aria-label=${label} disabled=${disabled} onClick=${onClick}><${Icon} name=${icon} /></button>
`;

export const TextButton = ({ onClick, danger, quiet, children }) => html`
  <button class="text-button ${danger ? "danger" : ""} ${quiet ? "quiet" : ""}" onClick=${onClick}>${children}</button>
`;

/** The kind is "gold" for the one main action of a screen, "quiet" or "outlined". */
export const Button = ({ kind = "gold", icon, wide, disabled, onClick, children }) => html`
  <button class="button ${kind} ${wide ? "wide" : ""}" disabled=${disabled} onClick=${onClick}>
    ${icon && html`<${Icon} name=${icon} width=${26} />`}${children}
  </button>
`;

/** Back arrow, title, and room for one action on the right. */
export const TopBar = ({ title, subtitle, onBack, children }) => html`
  <header class="top-bar">
    <${IconButton} icon="back" label="Back" onClick=${onBack} />
    <div class="grow">
      <h1>${title}</h1>
      ${subtitle && html`<p class="small quiet-text">${subtitle}</p>`}
    </div>
    ${children}
  </header>
`;

/** A choice among a few, such as "Last: 20 g". */
export const Choice = ({ selected, onClick, children }) => html`
  <button class="choice" aria-pressed=${Boolean(selected)} onClick=${onClick}>${children}</button>
`;

/** A text field. onInput gets the text. */
export function Field({ label, value, onInput, placeholder, suffix, isNumber, autofocus, onEnter, isSearch }) {
  return html`
    <label class="field">
      <input
        aria-label=${label}
        value=${value}
        placeholder=${placeholder}
        type="text"
        inputmode=${isNumber ? "decimal" : isSearch ? "search" : "text"}
        enterkeyhint=${isSearch ? "search" : "done"}
        autocomplete="off"
        autocorrect=${isNumber || isSearch ? "off" : "on"}
        autocapitalize=${isNumber ? "off" : "sentences"}
        ref=${(input) => {
          if (input && autofocus && !input.wasFocused) {
            input.wasFocused = true;
            input.focus();
          }
        }}
        onInput=${(event) => onInput(event.target.value)}
        onKeyDown=${(event) => {
          if (event.key !== "Enter") return;
          event.target.blur();
          onEnter?.();
        }}
      />
      ${suffix && html`<span class="quiet-text">${suffix}</span>`}
    </label>
  `;
}

/** A setting with its name above it. */
export const Labeled = ({ label, children }) => html`<div class="labeled"><h2>${label}</h2>${children}</div>`;

export const NumberWithUnit = ({ number, unit, size = "big-number" }) => html`
  <p class="number"><span class=${size}>${number}</span> <span class="quiet-text">${unit}</span></p>
`;

/** A line with a name on the left and its value on the right. With onClick, the value can be changed. */
export function ValueRow({ label, value, note, onClick }) {
  const content = html`
    <span class="grow">${label}${note && html`<span class="small quiet-text block">${note}</span>`}</span>
    <span class="bold ${onClick ? "gold-text" : ""}">${value}</span>
  `;
  return onClick ? html`<button class="row" onClick=${onClick}>${content}</button>` : html`<div class="row">${content}</div>`;
}

export const SwitchRow = ({ label, note, isOn, onChange }) => html`
  <button class="switch-row" role="switch" aria-checked=${Boolean(isOn)} onClick=${() => onChange(!isOn)}>
    <span class="grow"><span class="bold block">${label}</span><span class="small quiet-text block">${note}</span></span>
    <span class="switch"></span>
  </button>
`;

/** A value between a minus and a plus button. */
export const Stepper = ({ value, less, more, onLess, onMore }) => html`
  <div class="stepper">
    <button aria-label=${less} onClick=${onLess}>−</button>
    <span class="button-text">${value}</span>
    <button aria-label=${more} onClick=${onMore}>+</button>
  </div>
`;

/** Shows a date and opens the phone's own calendar. Later days can't be chosen. */
export const DateField = ({ label, date, latest, onDate }) => html`
  <label class="field">
    <span>${date === latest ? "Today" : shortDay(date)}</span>
    <input
      class="date-input"
      type="date"
      aria-label=${label}
      value=${date}
      max=${latest}
      onChange=${(event) => event.target.value && event.target.value <= latest && onDate(event.target.value)}
    />
  </label>
`;

export const Notice = ({ children }) => html`<p class="notice">${children}</p>`;

/** Runs a save or delete once, however often its button is tapped. */
export function useOnce() {
  const wasUsed = useRef(false);
  return (action) => () => {
    if (wasUsed.current) return;
    wasUsed.current = true;
    action();
  };
}

/** A screen for typing one number with big keys, for use next to a kitchen scale. */
export function NumberPad({ title, subtitle, onBack, action, input, onInput, unit, choices, result, confirm, onConfirm, otherConfirm, onOtherConfirm }) {
  const key = (label, next, name) => html`<button class="key" aria-label=${name} onClick=${() => onInput(next(input))}>${label}</button>`;
  const isEmpty = !(padValue(input) > 0);
  return html`
    <${TopBar} title=${title} subtitle=${subtitle} onBack=${onBack}>${action}<//>
    <section class="panel pad-panel">
      <p class="typed ${input.isSuggestion ? "quiet-text" : ""}">
        <span class="huge-number">${input.text}</span> <span class="medium-number quiet-text">${unit}</span>
      </p>
      <div class="pad-result">${result}</div>
    </section>
    ${choices && html`<div class="choices">${choices}</div>`}
    <div class="keys">
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => key(digit, (typed) => padDigit(typed, digit)))}
      ${input.hasPoint ? key(".", padPoint) : html`<span></span>`}
      ${key("0", (typed) => padDigit(typed, 0))}
      ${key(html`<${Icon} name="deleteDigit" width=${30} />`, padDelete, "Delete last digit")}
    </div>
    <footer>
      ${otherConfirm && html`<${Button} kind="quiet" disabled=${isEmpty} onClick=${onOtherConfirm}>${otherConfirm}<//>`}
      <${Button} wide disabled=${isEmpty} onClick=${onConfirm}>${confirm}<//>
    </footer>
  `;
}

