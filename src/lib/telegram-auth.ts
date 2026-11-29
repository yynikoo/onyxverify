import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/** Telegram user fields we keep, normalized from either login method. */
export interface TelegramUser {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
  photo_url?: string;
  language_code?: string;
}

/** Reject logins whose auth_date is older than this (seconds). */
const MAX_AUTH_AGE_SECONDS = 60 * 60 * 24;

export class TelegramAuthError extends Error {}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  return bufA.length === bufB.length && bufA.length > 0 && timingSafeEqual(bufA, bufB);
}

function checkAuthDate(authDate: unknown, now: number): void {
  const ts = Number(authDate);
  if (!Number.isFinite(ts) || ts <= 0) throw new TelegramAuthError("Missing auth_date");
  const age = now / 1000 - ts;
  if (age > MAX_AUTH_AGE_SECONDS) throw new TelegramAuthError("Login data expired");
  if (age < -300) throw new TelegramAuthError("auth_date is in the future");
}

function buildDataCheckString(entries: Iterable<[string, string]>): string {
  return [...entries]
    .filter(([key]) => key !== "hash")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * Telegram Login Widget.
 * secret_key = SHA256(bot_token); hash = HMAC_SHA256(data_check_string, secret_key)
 * https://core.telegram.org/widgets/login#checking-authorization
 */
export function verifyLoginWidget(
  data: Record<string, unknown>,
  botToken: string,
  now = Date.now(),
): TelegramUser {
  const hash = typeof data.hash === "string" ? data.hash : "";
  if (!hash) throw new TelegramAuthError("Missing hash");

  const entries: [string, string][] = Object.entries(data)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => [key, String(value)]);

  const secretKey = createHash("sha256").update(botToken).digest();
  const expected = createHmac("sha256", secretKey).update(buildDataCheckString(entries)).digest("hex");
  if (!safeEqualHex(expected, hash)) throw new TelegramAuthError("Invalid signature");

  checkAuthDate(data.auth_date, now);

  const id = Number(data.id);
  if (!Number.isSafeInteger(id)) throw new TelegramAuthError("Invalid user id");

  return {
    id,
    username: optionalString(data.username),
    first_name: optionalString(data.first_name),
    last_name: optionalString(data.last_name),
    photo_url: optionalString(data.photo_url),
  };
}

/**
 * Telegram Mini App initData.
 * secret_key = HMAC_SHA256(bot_token, key="WebAppData"); hash = HMAC_SHA256(data_check_string, secret_key)
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export function verifyMiniAppInitData(initData: string, botToken: string, now = Date.now()): TelegramUser {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash") ?? "";
  if (!hash) throw new TelegramAuthError("Missing hash");

  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secretKey).update(buildDataCheckString(params.entries())).digest("hex");
  if (!safeEqualHex(expected, hash)) throw new TelegramAuthError("Invalid signature");

  checkAuthDate(params.get("auth_date"), now);

  const rawUser = params.get("user");
  if (!rawUser) throw new TelegramAuthError("initData has no user");
  let user: Record<string, unknown>;
  try {
    user = JSON.parse(rawUser);
  } catch {
    throw new TelegramAuthError("Malformed user field");
  }

  const id = Number(user.id);
  if (!Number.isSafeInteger(id)) throw new TelegramAuthError("Invalid user id");

  return {
    id,
    username: optionalString(user.username),
    first_name: optionalString(user.first_name),
    last_name: optionalString(user.last_name),
    photo_url: optionalString(user.photo_url),
    language_code: optionalString(user.language_code),
  };
}
