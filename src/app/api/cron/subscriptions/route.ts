import { NextResponse, type NextRequest } from "next/server";
import { expireBadges } from "@/lib/channels";
import { sendRenewalReminders } from "@/lib/subscriptions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily job (vercel.json "crons"): end badges whose subscription ran out (owners are told) and
 * remind owners 3 days before the end. Safe to run more than once: each notice is sent once.
 * Vercel sends "Authorization: Bearer <CRON_SECRET>" when CRON_SECRET is set.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  const fromVercelCron = (request.headers.get("user-agent") ?? "").includes("vercel-cron");
  if (secret ? auth !== `Bearer ${secret}` : !fromVercelCron) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const expired = await expireBadges();
  const reminded = await sendRenewalReminders();
  return NextResponse.json({ ok: true, expired: expired.length, reminded });
}
