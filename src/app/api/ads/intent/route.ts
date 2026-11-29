import { NextResponse } from "next/server";
import { markAdsIntent } from "@/lib/ads";
import { errorResponse, requireUser } from "@/lib/api-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/ads/intent: the next channel this user adds the bot to (within 30 min) shows ads. */
export async function POST() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  try {
    await markAdsIntent(auth.user.telegram_id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err, 500);
  }
}
