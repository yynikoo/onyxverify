import { NextResponse, type NextRequest } from "next/server";
import { errorResponse, requireAdmin } from "@/lib/api-auth";
import { adminCancelSubscription, ChannelError, getChannelBySlug, getSubscription } from "@/lib/channels";
import { publicSubscription } from "@/lib/subscription-view";
import { getUserByTelegramId } from "@/lib/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/admin/subscription?id=OV-XXXXXXXX: look up an active subscription by its ID. */
export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const id = (request.nextUrl.searchParams.get("id") ?? "").trim();
  if (!id) return NextResponse.json({ error: "Enter a purchase ID" }, { status: 400 });
  try {
    const sub = await getSubscription(id);
    if (!sub) {
      return NextResponse.json({ error: "No active subscription with this ID (it may have ended)." }, { status: 404 });
    }
    const [channel, owner] = await Promise.all([
      getChannelBySlug(String(sub.chat_id)),
      sub.owner_telegram_id ? getUserByTelegramId(sub.owner_telegram_id) : Promise.resolve(null),
    ]);
    return NextResponse.json({
      subscription: {
        ...publicSubscription(sub),
        channelTitle: channel?.title ?? null,
        channelUsername: channel?.username ?? null,
        ownerUsername: owner?.username ?? null,
      },
    });
  } catch (err) {
    return errorResponse(err, 500);
  }
}

/** DELETE /api/admin/subscription?id=OV-XXXXXXXX: cancel one subscription period. */
export async function DELETE(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const id = (request.nextUrl.searchParams.get("id") ?? "").trim();
  if (!id) return NextResponse.json({ error: "Missing ID" }, { status: 400 });
  try {
    await adminCancelSubscription(id, auth.user.telegram_id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err, err instanceof ChannelError ? 400 : 500);
  }
}
