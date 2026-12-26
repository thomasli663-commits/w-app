import assert from "node:assert/strict";
import { test } from "node:test";
import { readActiveCalories } from "../js/health.js";

const TODAY = "2026-12-26";
const read = (text) => {
  const days = readActiveCalories(text, TODAY);
  return days && Object.fromEntries(days);
};
const EXPECTED = { "2026-12-24": 1235, "2026-12-25": 523 };

test("dates and numbers are read however the iPhone writes them", () => {
  const texts = {
    iso: "2026-12-24T00:00:00+01:00\n2026-12-25T00:00:00+01:00\n1234.567\n523.4",
    "German region": "24.12.2026, 00:00\n25.12.2026, 00:00\n1.234,567\n523,4",
    "German words": "24. Dez. 2026 um 00:00\n25. Dezember 2026 um 00:00\n1234,567 kcal\n523,4 kcal",
    "English in Germany": "24 Dec 2026 at 00:00\n25 Dec 2026 at 00:00\n1234,567\n523,4",
    American: "Dec 24, 2026 at 12:00 AM\nDec 25, 2026 at 12:00 AM\n1,234.567\n523.4",
    "American, short": "12/24/2026, 12:00 AM\n12/25/2026, 12:00 AM\n1,234.567 kcal\n523.4 kcal",
    British: "24/12/2026, 00:00\n25/12/2026, 00:00\n1234.567\n523.4",
    "in pairs": "24.12.26 1234,567\n25.12.26 523,4",
    "whole numbers": "24.12.2026\n25.12.2026\n1235\n523",
    "with points for thousands only": "24.12.2026\n25.12.2026\n1.235\n523",
  };
  for (const [name, text] of Object.entries(texts)) assert.deepEqual(read(text), EXPECTED, name);
});

test("days in March and May", () => {
  const days = readActiveCalories("1. März 2027\n2. Mai 2027\n400\n500", "2027-06-01");
  assert.deepEqual([...days], [["2027-03-01", 400], ["2027-05-02", 500]]);
});

test("today is left out, and single samples of a day are added up", () => {
  assert.deepEqual(read("2026-12-25\n2026-12-26\n500\n80"), { "2026-12-25": 500 });
  assert.deepEqual(read("2026-12-25 08:00\n2026-12-25 09:00\n0.52\n300.6"), { "2026-12-25": 301 });
});

test("anything else is not taken for calories", () => {
  for (const text of ["", "hello", "https://example.com", "500", "24.12.2026", "24.12.2026\n25.12.2026\n500", "31.02.2026\n500"]) {
    assert.equal(read(text), null, text);
  }
});
