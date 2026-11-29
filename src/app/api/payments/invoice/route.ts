import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { createTopUpInvoice, isValidTopUpAmount, MAX_TOP_UP, MIN_TOP_UP } from "@/lib/payments";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/payments/invoice  { amount: number }
 * Creates a Telegram Stars invoice link for the logged-in user.
 */
export async function POST(request: NextRequest) {
  const session = await verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as { amount?: unknown };
  if (!isValidTopUpAmount(body.amount)) {
    return NextResponse.json(
      { error: `Amount must be a whole number from ${MIN_TOP_UP} to ${MAX_TOP_UP}` },
      { status: 400 },
    );
  }

  try {
    const invoiceLink = await createTopUpInvoice(session.telegramId, body.amount);
    return NextResponse.json({ invoiceLink });
  } catch (err) {
    console.error("[payments] invoice creation failed", err);
    const detail = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: `Could not create invoice: ${detail}` }, { status: 500 });
  }
}
