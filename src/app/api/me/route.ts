import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/current-user";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/me: the logged-in user's balance and verification status (used to refresh after paying). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  return NextResponse.json(
    { balanceStars: user.balance_stars, isVerified: user.is_verified },
    { headers: { "Cache-Control": "no-store" } },
  );
}
