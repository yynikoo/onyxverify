import { NextResponse, type NextRequest } from "next/server";
import { setAdsEnabled } from "@/lib/ads";
import { errorResponse, requireUser } from "@/lib/api-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/ads/channel  { chatId, enabled }: owner turns ads on/off for their channel. */
export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const body = (await request.json().catch(() => ({}))) as { chatId?: unknown; enabled?: unknown };
  if (typeof body.chatId !== "number" || typeof body.enabled !== "boolean") {
    return NextResponse.json({ error: "chatId and enabled are required" }, { status: 400 });
  }
  try {
    await setAdsEnabled(auth.user.telegram_id, body.chatId, body.enabled);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err, 400);
  }
}
