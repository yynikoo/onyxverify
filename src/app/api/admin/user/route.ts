import { NextResponse, type NextRequest } from "next/server";
import { adjustBalance } from "@/lib/admin";
import { errorResponse, requireAdmin } from "@/lib/api-auth";
import { listOwnedChannels, listOwnerSubscriptions } from "@/lib/channels";
import { publicSubscription } from "@/lib/subscription-view";
import { getUserByTelegramId, getUserByUsername, type UserRecord } from "@/lib/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function publicUser(u: UserRecord) {
  return {
    telegramId: u.telegram_id,
    username: u.username,
    name: [u.first_name, u.last_name].filter(Boolean).join(" ") || null,
    balance: u.balance_stars ?? 0,
  };
}

/** GET /api/admin/user?q=@username or numeric id */
export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const q = (request.nextUrl.searchParams.get("q") ?? "").trim();
  if (!q) return NextResponse.json({ error: "Enter a username" }, { status: 400 });
  try {
    const user = /^\d+$/.test(q) ? await getUserByTelegramId(Number(q)) : await getUserByUsername(q);
    if (!user) {
      return NextResponse.json(
        { error: "User not found. They need to open the bot or the site once first." },
        { status: 404 },
      );
    }
    // Their channels and active subscription IDs, for the admin panel.
    const [channels, subscriptions] = await Promise.all([
      listOwnedChannels(user.telegram_id),
      listOwnerSubscriptions(user.telegram_id),
    ]);
    const titles = new Map(channels.map((c) => [c.chat_id, c.title]));
    return NextResponse.json({
      user: publicUser(user),
      channels: channels.map((c) => ({
        chatId: c.chat_id,
        title: c.title,
        username: c.username,
        tier: c.tier,
        expiresAt: c.tier ? c.tier_expires_at : null,
      })),
      subscriptions: subscriptions.map((s) => ({ ...publicSubscription(s), channelTitle: titles.get(s.chat_id) ?? null })),
    });
  } catch (err) {
    return errorResponse(err, 500);
  }
}

/** POST /api/admin/user  { telegramId, delta }: give (positive) or remove (negative) Stars. */
export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const body = (await request.json().catch(() => ({}))) as { telegramId?: unknown; delta?: unknown };
  const { telegramId, delta } = body;
  if (typeof telegramId !== "number" || typeof delta !== "number" || !Number.isInteger(delta) || delta === 0) {
    return NextResponse.json({ error: "telegramId and a non-zero whole delta are required" }, { status: 400 });
  }
  if (Math.abs(delta) > 1_000_000) {
    return NextResponse.json({ error: "Amount too large" }, { status: 400 });
  }
  try {
    const balance = await adjustBalance(telegramId, delta, auth.user.telegram_id);
    return NextResponse.json({ ok: true, balance });
  } catch (err) {
    return errorResponse(err, 400);
  }
}
