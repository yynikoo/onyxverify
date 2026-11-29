import { supabaseAdmin } from "./supabase-admin";

/** State of a multi-step bot conversation (e.g. buying an ad). */
export interface BotSession<T = Record<string, unknown>> {
  state: string;
  data: T;
}

const TTL_MS = 60 * 60 * 1000; // abandon conversations after an hour

export async function getSession<T = Record<string, unknown>>(telegramId: number): Promise<BotSession<T> | null> {
  const { data, error } = await supabaseAdmin()
    .from("bot_sessions")
    .select("state, data, updated_at")
    .eq("telegram_id", telegramId)
    .maybeSingle();
  if (error) throw new Error(`Failed to load bot session: ${error.message}`);
  if (!data || Date.now() - new Date(data.updated_at).getTime() > TTL_MS) return null;
  return { state: data.state, data: data.data as T };
}

export async function setSession(telegramId: number, state: string, data: object = {}): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("bot_sessions")
    .upsert({ telegram_id: telegramId, state, data, updated_at: new Date().toISOString() });
  if (error) throw new Error(`Failed to save bot session: ${error.message}`);
}

export async function clearSession(telegramId: number): Promise<void> {
  const { error } = await supabaseAdmin().from("bot_sessions").delete().eq("telegram_id", telegramId);
  if (error) throw new Error(`Failed to clear bot session: ${error.message}`);
}
