// The app is in English on every phone, so numbers and dates are too: 2,150 and Friday 25 December.

import { epochDay, plusDays } from "./dates.js";

const LANGUAGE = "en-GB";
const dates = (options) => {
  const format = new Intl.DateTimeFormat(LANGUAGE, { timeZone: "UTC", ...options });
  return (date) => {
    const parts = Object.fromEntries(format.formatToParts(new Date(epochDay(date) * 86_400_000)).map((p) => [p.type, p.value]));
    // "Sept" is the only month that iOS and Android write differently.
    const month = parts.month === "Sept" ? "Sep" : parts.month;
    return [parts.weekday, parts.day, month, parts.year].filter(Boolean).join(" ");
  };
};

/** Friday 25 December */
export const longDay = dates({ weekday: "long", day: "numeric", month: "long" });
/** Fri 25 Dec */
export const shortDay = dates({ weekday: "short", day: "numeric", month: "short" });
export const dayAndMonth = dates({ day: "numeric", month: "short" });
export const shortWeekday = dates({ weekday: "short" });
export const longWeekday = dates({ weekday: "long" });
const month = dates({ month: "long", year: "numeric" });
export const monthName = (yearAndMonth) => month(`${yearAndMonth}-01`);

const isSameYear = (date, today) => date.slice(0, 4) === today.slice(0, 4);

/** With the year if it isn't the one of today. */
export const formatDate = (date, today) => dayAndMonth(date) + (isSameYear(date, today) ? "" : ` ${date.slice(0, 4)}`);

const longDate = dates({ day: "numeric", month: "long" });
/** The date below a weekday: with the weekday for today and yesterday, which don't have it above. */
export const dateBelow = (date, today) =>
  (date >= plusDays(today, -1) ? longDay(date) : longDate(date)) + (isSameYear(date, today) ? "" : ` ${date.slice(0, 4)}`);

const whole = new Intl.NumberFormat(LANGUAGE, { maximumFractionDigits: 0 });
export const formatKcal = (kcal) => whole.format(kcal);

/** Always with one decimal, so that weights line up: 80.0. */
export const formatKg = (kg) => (Math.round(kg * 10) / 10).toFixed(1);

/** With its sign: +0.4 or −0.4. */
export function formatKgChange(kg, decimals = 1) {
  const size = Math.abs(kg).toFixed(decimals);
  return Number(size) === 0 ? size : (kg < 0 ? "−" : "+") + size;
}

export const plural = (count, one, other) => (count === 1 ? one : other);
