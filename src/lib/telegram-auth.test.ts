import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { test } from "node:test";
import { TelegramAuthError, verifyLoginWidget, verifyMiniAppInitData } from "./telegram-auth";

const TOKEN = "123456:TEST-token-for-unit-tests";
const now = Date.now();
const authDate = Math.floor(now / 1000) - 60;

function dataCheckString(entries: [string, string][]) {
  return entries
    .filter(([k]) => k !== "hash")
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
}

function signWidget(data: Record<string, string | number>) {
  const key = createHash("sha256").update(TOKEN).digest();
  const entries = Object.entries(data).map(([k, v]) => [k, String(v)] as [string, string]);
  return { ...data, hash: createHmac("sha256", key).update(dataCheckString(entries)).digest("hex") };
}

function signInitData(fields: Record<string, string>) {
  const key = createHmac("sha256", "WebAppData").update(TOKEN).digest();
  const hash = createHmac("sha256", key).update(dataCheckString(Object.entries(fields))).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}

test("accepts a valid Login Widget payload", () => {
  const data = signWidget({ id: 42, first_name: "Ann", username: "ann", auth_date: authDate });
  const user = verifyLoginWidget(data, TOKEN, now);
  assert.equal(user.id, 42);
  assert.equal(user.username, "ann");
});

test("rejects a tampered Login Widget payload", () => {
  const data = signWidget({ id: 42, first_name: "Ann", auth_date: authDate });
  assert.throws(() => verifyLoginWidget({ ...data, id: 43 }, TOKEN, now), TelegramAuthError);
});

test("rejects an expired Login Widget payload", () => {
  const data = signWidget({ id: 42, auth_date: authDate - 60 * 60 * 25 });
  assert.throws(() => verifyLoginWidget(data, TOKEN, now), /expired/);
});

test("rejects a Login Widget payload signed with another token", () => {
  const data = signWidget({ id: 42, auth_date: authDate });
  assert.throws(() => verifyLoginWidget(data, "999:other", now), /signature/);
});

test("accepts valid Mini App initData", () => {
  const initData = signInitData({
    auth_date: String(authDate),
    query_id: "AAE",
    user: JSON.stringify({ id: 7, first_name: "Bo", username: "bo", language_code: "en" }),
  });
  const user = verifyMiniAppInitData(initData, TOKEN, now);
  assert.equal(user.id, 7);
  assert.equal(user.language_code, "en");
});

test("rejects tampered Mini App initData", () => {
  const initData = signInitData({
    auth_date: String(authDate),
    user: JSON.stringify({ id: 7, first_name: "Bo" }),
  });
  const tampered = initData.replace("%22id%22%3A7", "%22id%22%3A8");
  assert.notEqual(tampered, initData);
  assert.throws(() => verifyMiniAppInitData(tampered, TOKEN, now), /signature/);
});

test("rejects Login Widget data passed as initData (different key derivation)", () => {
  const widget = signWidget({ id: 42, auth_date: authDate });
  const asInitData = new URLSearchParams(
    Object.entries(widget).map(([k, v]) => [k, String(v)] as [string, string]),
  ).toString();
  assert.throws(() => verifyMiniAppInitData(asInitData, TOKEN, now), /signature/);
});
