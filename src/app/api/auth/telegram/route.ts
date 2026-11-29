import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { SESSION_COOKIE, createSessionToken, sessionCookieOptions } from "@/lib/session";
import {
  TelegramAuthError,
  verifyLoginWidget,
  verifyMiniAppInitData,
  type TelegramUser,
} from "@/lib/telegram-auth";
import { upsertTelegramUser } from "@/lib/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/telegram
 * Body: { type: "widget", data: {...Login Widget fields} }
 *    or { type: "webapp", initData: "<Telegram.WebApp.initData>" }
 */
export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  let telegramUser: TelegramUser;
  try {
    const payload = body as { type?: string; data?: unknown; initData?: unknown };
    if (payload.type === "widget" && payload.data && typeof payload.data === "object") {
      telegramUser = verifyLoginWidget(payload.data as Record<string, unknown>, env.telegramBotToken);
    } else if (payload.type === "webapp" && typeof payload.initData === "string") {
      telegramUser = verifyMiniAppInitData(payload.initData, env.telegramBotToken);
    } else {
      return NextResponse.json({ error: "Unsupported login payload" }, { status: 400 });
    }
  } catch (err) {
    if (err instanceof TelegramAuthError) {
      console.warn(`[auth] rejected login: ${err.message}`);
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    throw err;
  }

  let user: Awaited<ReturnType<typeof upsertTelegramUser>>;
  let token: string;
  try {
    user = await upsertTelegramUser(telegramUser, { markLogin: true });
    token = await createSessionToken({
      telegramId: user.telegram_id,
      username: user.username ?? undefined,
    });
  } catch (err) {
    // These messages name a missing variable or a database problem, never a secret value.
    const detail = err instanceof Error ? err.message : String(err);
    console.error("[auth] login failed after signature check", err);
    return NextResponse.json({ error: `Server setup problem: ${detail}` }, { status: 500 });
  }

  const response = NextResponse.json({
    ok: true,
    user: {
      telegramId: user.telegram_id,
      username: user.username,
      firstName: user.first_name,
      isVerified: user.is_verified,
    },
  });
  response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
  return response;
}
