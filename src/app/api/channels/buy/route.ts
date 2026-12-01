import { NextResponse, type NextRequest } from "next/server";
import { errorResponse, requireUser } from "@/lib/api-auth";
import { buyChannelTier, ChannelError, channelPageUrl, getChannelBySlug } from "@/lib/channels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/channels/buy  { chatId, tier, months }: buy (renew/upgrade) a badge subscription with the balance. */
export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const body = (await request.json().catch(() => ({}))) as { chatId?: unknown; tier?: unknown; months?: unknown };
  if (typeof body.chatId !== "number" || typeof body.tier !== "string") {
    return NextResponse.json({ error: "chatId and tier are required" }, { status: 400 });
  }

  try {
    const { balance, subscriptionId } = await buyChannelTier(auth.user.telegram_id, body.chatId, body.tier, body.months);
    const channel = await getChannelBySlug(String(body.chatId));
    return NextResponse.json({ ok: true, balance, subscriptionId, pageUrl: channel ? channelPageUrl(channel) : null });
  } catch (err) {
    if (err instanceof ChannelError) return errorResponse(err, 400);
    console.error("[channels] purchase failed", err);
    return errorResponse(err, 500);
  }
}
