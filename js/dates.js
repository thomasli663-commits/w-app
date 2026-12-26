// A day is a text such as "2026-12-25", so days can be compared with < and used as keys.

const DAY_MS = 86_400_000;

export const epochDay = (date) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
export const fromEpochDay = (day) => new Date(day * DAY_MS).toISOString().slice(0, 10);
export const plusDays = (date, days) => fromEpochDay(epochDay(date) + days);
export const daysBetween = (first, last) => epochDay(last) - epochDay(first);

/** The days from first to last, both included. */
export function daysFrom(first, last) {
  const days = [];
  for (let day = epochDay(first); day <= epochDay(last); day++) days.push(fromEpochDay(day));
  return days;
}

const two = (number) => String(number).padStart(2, "0");

/** The day it is where the phone is. */
export const dayOf = (now) => `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
export const timeOf = (now) => `${two(now.getHours())}:${two(now.getMinutes())}`;

export const isDate = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(epochDay(text)) && fromEpochDay(epochDay(text)) === text;

/** 0 is Monday. */
export const weekday = (date) => (epochDay(date) + 3) % 7;

export const monthOf = (date) => date.slice(0, 7);
export function plusMonths(month, months) {
  const [year, number] = month.split("-").map(Number);
  const count = year * 12 + number - 1 + months;
  return `${Math.floor(count / 12)}-${two((count % 12) + 1)}`;
}
