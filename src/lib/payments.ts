import { randomUUID } from "node:crypto";
import { Api } from "grammy";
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

export async function listRecentPayments(telegramId: number, limit = 10): Promise<StarPayment[]> {
  const { data, error } = await supabaseAdmin()
    .from("star_payments")
    .select("*")
    .eq("telegram_id", telegramId)
    .eq("status", "paid")
    .order("paid_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Failed to load payments: ${error.message}`);
  return (data as StarPayment[]) ?? [];
}
