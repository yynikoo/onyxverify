import { randomUUID } from "node:crypto";
import { Api } from "grammy";
import { runInBackground } from "../bot/background";
import { deliverAdCampaign, payAdWithStars } from "./ads";
import { env } from "./env";
import { supabaseAdmin } from "./supabase-admin";

/** Telegram Stars currency code. */
export const STARS_CURRENCY = "XTR";
export const MIN_TOP_UP = 1;
export const MAX_TOP_UP = 10_000;
export const TOP_UP_PRESETS = [50, 100, 250, 500, 1000] as const;

export interface StarPayment {
  id: string;
  telegram_id: number;
  amount: number;
  status: "pending" | "paid" | "refunded";
  purpose: "topup" | "ad";
  ad_draft: { sourceChatId: number; sourceMessageId: number; preview: string; count: number } | null;
  invoice_payload: string;
  telegram_payment_charge_id: string | null;
  created_at: string;
  paid_at: string | null;
}

export function isValidTopUpAmount(amount: unknown): amount is number {
  return typeof amount === "number" && Number.isInteger(amount) && amount >= MIN_TOP_UP && amount <= MAX_TOP_UP;
}

/**
 * Record a pending top-up and create a Telegram Stars invoice link for it.
 * The payload is a random id that the bot later matches against this row.
 */
export async function createTopUpInvoice(telegramId: number, amount: number): Promise<string> {
  if (!isValidTopUpAmount(amount)) throw new Error("Invalid amount");
  const payload = randomUUID();

  const { error } = await supabaseAdmin()
    .from("star_payments")
    .insert({ telegram_id: telegramId, amount, invoice_payload: payload });
  if (error) throw new Error(`Failed to create payment: ${error.message}`);

  const api = new Api(env.telegramBotToken);
  return api.createInvoiceLink(
    `${amount} Stars balance`,
    `Top up your OnyxVerify balance with ${amount} Telegram Stars.`,
    payload,
    "", // provider_token must be empty for Telegram Stars
    STARS_CURRENCY,
    [{ label: `${amount} Stars`, amount }],
  );
}

export async function getPaymentByPayload(payload: string): Promise<StarPayment | null> {
  const { data, error } = await supabaseAdmin()
    .from("star_payments")
    .select("*")
    .eq("invoice_payload", payload)
    .maybeSingle();
  if (error) throw new Error(`Failed to load payment: ${error.message}`);
  return (data as StarPayment | null) ?? null;
}

/** Mark paid and credit the balance atomically. Returns false if already applied. */
export async function creditPayment(args: {
  payload: string;
  chargeId: string;
  telegramId: number;
  amount: number;
}): Promise<boolean> {
  const { data, error } = await supabaseAdmin().rpc("credit_star_payment", {
    p_payload: args.payload,
    p_charge_id: args.chargeId,
    p_telegram_id: args.telegramId,
    p_amount: args.amount,
  });
  if (error) throw new Error(`Failed to credit payment: ${error.message}`);
  return data === true;
}

/**
 * Safety net for missed bot updates: compare this user's pending top-ups with the bot's
 * Star transactions on Telegram and credit any that were actually paid.
 * Returns how many payments were credited.
 */
export async function reconcilePendingPayments(telegramId: number): Promise<number> {
  // Recent only: unpaid invoices (e.g. ad invoices never paid) stay "pending" forever.
  const since = new Date(Date.now() - 1000 * 60 * 60 * 24 * 3).toISOString();
  const { data, error } = await supabaseAdmin()
    .from("star_payments")
    .select("*")
    .eq("telegram_id", telegramId)
    .eq("status", "pending")
    .gte("created_at", since);
  if (error) throw new Error(`Failed to load pending payments: ${error.message}`);
  const pending = new Map(((data as StarPayment[]) ?? []).map((p) => [p.invoice_payload, p]));
  if (pending.size === 0) return 0;

  const api = new Api(env.telegramBotToken);
  let credited = 0;
  // Transactions come oldest first; page through (up to 2,000) looking for our payloads.
  for (let offset = 0; offset < 2000 && pending.size > 0; offset += 100) {
    const { transactions } = await api.getStarTransactions({ offset, limit: 100 });
    for (const tx of transactions) {
      const source = tx.source;
      if (source?.type !== "user" || !source.invoice_payload) continue;
      const payment = pending.get(source.invoice_payload);
      if (!payment || source.user.id !== telegramId || tx.amount !== payment.amount) continue;
      const args = { payload: payment.invoice_payload, chargeId: tx.id, telegramId, amount: payment.amount };
      if (payment.purpose === "ad") {
        // A paid ad the bot missed: create the campaign and post it.
        const campaignId = await payAdWithStars(args);
        if (campaignId !== null) {
          credited++;
          runInBackground(() => deliverAdCampaign(campaignId));
        }
      } else if (await creditPayment(args)) {
        credited++;
      }
      pending.delete(payment.invoice_payload);
    }
    if (transactions.length < 100) break;
  }
  return credited;
}

/** Run reconciliation without ever breaking the caller. */
export async function tryReconcile(telegramId: number): Promise<void> {
  try {
    const n = await reconcilePendingPayments(telegramId);
    if (n > 0) console.log(`[payments] reconciled ${n} missed payment(s) for ${telegramId}`);
  } catch (err) {
    console.error("[payments] reconcile failed", err);
  }
}

export async function listRecentPayments(telegramId: number, limit = 10): Promise<StarPayment[]> {
  const { data, error } = await supabaseAdmin()
    .from("star_payments")
    .select("*")
    .eq("telegram_id", telegramId)
    .eq("status", "paid")
    .eq("purpose", "topup") // ad payments show in the Ads tab, not as top-ups
    .order("paid_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Failed to load payments: ${error.message}`);
  return (data as StarPayment[]) ?? [];
}
