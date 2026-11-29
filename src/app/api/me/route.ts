import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { tryReconcile } from "@/lib/payments";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { getUserByTelegramId } from "@/lib/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/me: the logged-in user's balance and verification status (polled after paying).
 * Also credits any paid top-ups the bot missed.
 */
export async function GET() {
  const session = await verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  await tryReconcile(session.telegramId);
  const user = await getUserByTelegramId(session.telegramId);
  if (!user) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  return NextResponse.json(
    { balanceStars: user.balance_stars, isVerified: user.is_verified },
    { headers: { "Cache-Control": "no-store" } },
  );
}
