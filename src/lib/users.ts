import { supabaseAdmin } from "./supabase-admin";
import type { TelegramUser } from "./telegram-auth";

export interface UserRecord {
  telegram_id: number;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  photo_url: string | null;
  language_code: string | null;
  is_verified: boolean;
  verified_at: string | null;
  balance_stars: number;
  created_at: string;
  last_login_at: string | null;
}

const TABLE = "telegram_users";

/**
 * Insert or update a Telegram user's profile. Verification fields are never
 * written here, so logging in cannot change anyone's verification status.
 */
export async function upsertTelegramUser(
  user: TelegramUser,
  opts: { markLogin?: boolean } = {},
): Promise<UserRecord> {
  const row: Record<string, unknown> = {
    telegram_id: user.id,
    username: user.username ?? null,
    first_name: user.first_name ?? null,
    last_name: user.last_name ?? null,
  };
  // Only overwrite optional fields when this source actually provided them.
  if (user.photo_url !== undefined) row.photo_url = user.photo_url;
  if (user.language_code !== undefined) row.language_code = user.language_code;
  if (opts.markLogin) row.last_login_at = new Date().toISOString();

  const { data, error } = await supabaseAdmin()
    .from(TABLE)
    .upsert(row, { onConflict: "telegram_id" })
    .select()
    .single();
  if (error) throw new Error(`Failed to upsert Telegram user: ${error.message}`);
  return data as UserRecord;
}

export async function getUserByTelegramId(telegramId: number): Promise<UserRecord | null> {
  const { data, error } = await supabaseAdmin()
    .from(TABLE)
    .select("*")
    .eq("telegram_id", telegramId)
    .maybeSingle();
  if (error) throw new Error(`Failed to load Telegram user: ${error.message}`);
  return (data as UserRecord | null) ?? null;
}
