// Reads what the Shortcut copied from Apple Health: a date and the active calories for each day. The iPhone
// writes both in the language and region it is set to, so this accepts many ways to write them.

import { isDate } from "./dates.js";

const MONTHS = ["jan", "feb", "mar|mär|mrz", "apr", "may|mai", "jun", "jul", "aug", "sep", "oct|okt", "nov", "dec|dez"];
const MONTH = `(${MONTHS.join("|")})[a-zä]*\\.?`;
const DATES = new RegExp(
  [
    "(\\d{4})-(\\d{2})-(\\d{2})(?:T[\\d:.]+(?:Z|[+-]\\d{2}:?\\d{2})?)?",
    "(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4}|\\d{2})(?!\\d)",
    "(\\d{1,2})/(\\d{1,2})/(\\d{4}|\\d{2})(?!\\d)",
    `(\\d{1,2})\\.?\\s+${MONTH}\\s+(\\d{4})`,
    `${MONTH}\\s+(\\d{1,2}),?\\s+(\\d{4})`,
  ].join("|"),
  "gi",
);
const TIMES = /\d{1,2}[:.]\d{2}(?::\d{2})?\s*(?:[ap]\.?m\.?|uhr)|\d{1,2}:\d{2}(?::\d{2})?/gi;
const NUMBERS = /\d[\d.,'’\u00a0\u202f]*\d|\d/g;

const isoDate = (year, month, day) => {
  const date = `${String(year).length === 2 ? `20${year}` : year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return isDate(date) ? date : null;
};
const monthNumber = (name) => MONTHS.findIndex((names) => names.split("|").includes(name.toLowerCase())) + 1;

/** 24/12/2026, or 12/24/2026 if the days say so. Later days than today can't be meant either. */
function withSlashes(found, today) {
  const read = (isMonthFirst) =>
    found.map(([, first, second, year]) => (isMonthFirst ? isoDate(year, first, second) : isoDate(year, second, first)));
  const isPossible = (dates) => dates.every((date) => date !== null && date <= today);
  const daysFirst = read(false);
  return isPossible(daysFirst) ? daysFirst : read(true);
}

function readDates(text, today) {
  const found = [...text.matchAll(DATES)];
  const slashed = withSlashes(found.filter((match) => match[7]).map((match) => [null, match[7], match[8], match[9]]), today);
  return found.map((match) => {
    if (match[1]) return isoDate(match[1], match[2], match[3]);
    if (match[4]) return isoDate(match[6], match[5], match[4]);
    if (match[7]) return slashed.shift();
    if (match[10]) return isoDate(match[12], monthNumber(match[11]), match[10]);
    return isoDate(match[15], monthNumber(match[13]), match[14]);
  });
}

/** Whether 1.234 is one or a thousand can only be told from the other numbers. */
function readNumbers(texts) {
  const cleaned = texts.map((text) => text.replace(/['’\u00a0\u202f]/g, ""));
  const decimalMarks = new Set();
  for (const text of cleaned) {
    const marks = text.match(/[.,]/g) ?? [];
    const last = marks.at(-1);
    if (!last) continue;
    const digitsAfter = text.length - text.lastIndexOf(last) - 1;
    if (digitsAfter !== 3 || new Set(marks).size === 2 || /^0[.,]/.test(text)) {
      if (marks.filter((mark) => mark === last).length === 1) decimalMarks.add(last);
    }
  }
  return cleaned.map((text) => {
    const last = text.match(/[.,]/g)?.at(-1);
    if (!last || !decimalMarks.has(last)) return Number(text.replace(/[.,]/g, ""));
    const at = text.lastIndexOf(last);
    return Number(`${text.slice(0, at).replace(/[.,]/g, "")}.${text.slice(at + 1)}`);
  });
}

/**
 * The active calories of each day before today, as a Map. Null if the text isn't from the Shortcut. A day that
 * is in there more than once is added up.
 */
export function readActiveCalories(text, today) {
  const dates = readDates(text, today);
  const rest = text.replace(DATES, " \n ").replace(TIMES, " ");
  const numbers = readNumbers([...rest.matchAll(NUMBERS)].map(([number]) => number));
  if (dates.length === 0 || dates.length !== numbers.length || dates.includes(null)) return null;
  const perDay = new Map();
  dates.forEach((date, i) => {
    if (date < today) perDay.set(date, (perDay.get(date) ?? 0) + numbers[i]);
  });
  return new Map([...perDay].map(([date, kcal]) => [date, Math.round(kcal)]).filter(([, kcal]) => kcal > 0 && kcal < 10_000));
}
