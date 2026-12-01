import { NextResponse, type NextRequest } from "next/server";
import { errorResponse, requireAdmin } from "@/lib/api-auth";
import { adminResetSubscriptions } from "@/lib/channels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/admin/reset-subscriptions  { confirm: "RESET" }
 * Ends every bought badge and deletes all subscription IDs. Admin-given permanent badges stay.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const body = (await request.json().catch(() => ({}))) as { confirm?: unknown };
  if (body.confirm !== "RESET") {
    return NextResponse.json({ error: 'Send { "confirm": "RESET" } to confirm.' }, { status: 400 });
  }
  try {
    const channels = await adminResetSubscriptions(auth.user.telegram_id);
    console.warn(`[admin] ${auth.user.telegram_id} reset all subscriptions (${channels} channels)`);
    return NextResponse.json({ ok: true, channels });
  } catch (err) {
    return errorResponse(err, 500);
  }
}
