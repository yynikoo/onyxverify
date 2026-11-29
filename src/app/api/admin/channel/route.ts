import { NextResponse, type NextRequest } from "next/server";
import { errorResponse, requireAdmin } from "@/lib/api-auth";
import {
  adminSetChannelTier,
  ChannelError,
  channelPageUrl,
  findOrFetchChannel,
  getChannelBySlug,
  type OwnedChannel,
} from "@/lib/channels";
import { isTierId } from "@/lib/tiers";
import { getUserByTelegramId } from "@/lib/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function describe(channel: OwnedChannel) {
  const owner = channel.owner_telegram_id ? await getUserByTelegramId(channel.owner_telegram_id) : null;
  return {
    chatId: channel.chat_id,
    title: channel.title,
    username: channel.username,
    tier: channel.tier,
    ownerUsername: owner?.username ?? null,
    pageUrl: channelPageUrl(channel),
  };
}

/** GET /api/admin/channel?q=@channel */
export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const q = (request.nextUrl.searchParams.get("q") ?? "").trim();
  if (!q) return NextResponse.json({ error: "Enter a channel username" }, { status: 400 });
  try {
    const channel = await findOrFetchChannel(q);
    if (!channel) {
      return NextResponse.json(
        { error: "Channel not found. Use a public @username, or add the bot to the channel." },
        { status: 404 },
      );
    }
    return NextResponse.json({ channel: await describe(channel) });
  } catch (err) {
    return errorResponse(err, 500);
  }
}

/** POST /api/admin/channel  { chatId, tier | null }: give or remove a badge. */
export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const body = (await request.json().catch(() => ({}))) as { chatId?: unknown; tier?: unknown };
  if (typeof body.chatId !== "number" || !(body.tier === null || isTierId(body.tier))) {
    return NextResponse.json({ error: "chatId and a valid tier (or null) are required" }, { status: 400 });
  }
  try {
    await adminSetChannelTier(body.chatId, body.tier, auth.user.telegram_id);
    const channel = await getChannelBySlug(String(body.chatId));
    return NextResponse.json({ ok: true, channel: channel ? await describe(channel) : null });
  } catch (err) {
    return errorResponse(err, err instanceof ChannelError ? 400 : 500);
  }
}
