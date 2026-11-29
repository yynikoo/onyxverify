import { timingSafeEqual } from "node:crypto";
import { webhookCallback } from "grammy";
import { after } from "next/server";
import { createBot, webhookSecret } from "@/bot/bot";
import { ensureBotSynced } from "@/bot/ensure";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Ads are posted to channels after the webhook answers (via after()); allow time for that.
export const maxDuration = 60;

let handler: ((req: Request) => Promise<Response>) | undefined;

function hasValidSecret(request: Request): boolean {
  const given = Buffer.from(request.headers.get("x-telegram-bot-api-secret-token") ?? "");
  const expected = Buffer.from(webhookSecret());
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Telegram webhook endpoint. Register it with `npm run bot:setup`.
 * Requests without the matching X-Telegram-Bot-Api-Secret-Token header are rejected
 * before the bot is touched.
 */
export async function POST(request: Request) {
  if (!hasValidSecret(request)) {
    return new Response("unauthorized", { status: 401 });
  }
  after(ensureBotSynced);
  handler ??= webhookCallback(createBot(), "std/http", { secretToken: webhookSecret() });
  return handler(request);
}
