import assert from "node:assert/strict";
import { test } from "node:test";
import { isPlanMonths, planPrice, TIERS } from "./tiers";

test("1 month costs the badge price", () => {
  for (const t of TIERS) assert.equal(planPrice(t.id, 1), t.price);
});

test("longer plans are discounted and rounded", () => {
  assert.equal(planPrice("gold", 3), Math.round(123 * 3 * 0.9)); // 332
  assert.equal(planPrice("gold", 6), Math.round(123 * 6 * 0.85)); // 627
  assert.equal(planPrice("gold", 12), Math.round(123 * 12 * 0.75)); // 1107
  assert.equal(planPrice("bronze", 12), 90);
});

test("longer plans are never more per month than shorter ones", () => {
  for (const t of TIERS) {
    const perMonth = [1, 3, 6, 12].map((m) => planPrice(t.id, m as 1 | 3 | 6 | 12) / m);
    for (let i = 1; i < perMonth.length; i++) assert.ok(perMonth[i] <= perMonth[i - 1]);
  }
});

test("only 1, 3, 6 and 12 months are valid plans", () => {
  assert.ok([1, 3, 6, 12].every(isPlanMonths));
  assert.ok(![0, 2, 24, "1", null].some(isPlanMonths));
});
