import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { seasonAt } from "../assets/season.js";
import { seasonAt as appSeasonAt } from "../../src/features/season/seasons.ts";

test("schaltet an den vorgegebenen Grenzen um", () => {
  const cases = [
    ["2026-11-30T23:59:59", null], ["2026-12-01T00:00:00", "christmas"], ["2026-12-26T23:59:59", "christmas"], ["2026-12-27T00:00:00", null],
    ["2026-12-30T23:59:59", null], ["2026-12-31T00:00:00", "newyear"], ["2027-01-01T23:59:59", "newyear"], ["2027-01-02T00:00:00", null],
    ["2027-03-25T23:59:59", null], ["2027-03-26T00:00:00", "easter"], ["2027-03-29T23:59:59", "easter"], ["2027-03-30T00:00:00", null],
    ["2027-10-29T23:59:59", null], ["2027-10-30T00:00:00", "halloween"], ["2027-11-01T23:59:59", "halloween"], ["2027-11-02T00:00:00", null],
  ];
  for (const [date, expected] of cases) assert.equal(seasonAt(new Date(date)), expected, date);
});

test("stimmt an jedem Tag bis 2060 mit der App überein", () => {
  for (let day = new Date(2026, 0, 1); day.getFullYear() < 2061; day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)) {
    const end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59);
    for (const at of [day, end]) assert.equal(seasonAt(at), appSeasonAt(at)?.id ?? null, String(at));
  }
});

test("jede Seite lädt die Saison-Deko, das Skript speichert und sendet nichts", () => {
  const root = new URL("..", import.meta.url);
  const pages = [...readdirSync(root).map((f) => f), ...readdirSync(new URL("en/", root)).map((f) => `en/${f}`)].filter((f) => f.endsWith(".html"));
  assert.ok(pages.length >= 9);
  for (const page of pages) assert.match(readFileSync(new URL(page, root), "utf8"), /<script type="module" src="[^"]*season\.js">/, page);
  assert.doesNotMatch(readFileSync(new URL("assets/season.js", root), "utf8"), /localStorage|sessionStorage|cookie|fetch\(|sendBeacon|XMLHttp/);
});
