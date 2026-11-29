import { friendlyDbError } from "./channels";
import { supabaseAdmin } from "./supabase-admin";
import type { UserRecord } from "./users";

/**
 * Admins are set with ADMIN_USERNAMES (comma-separated, without @) and/or ADMIN_TELEGRAM_IDS.
 * Telegram IDs are safer: a username can be changed or taken over by someone else.
 */
const DEFAULT_ADMIN_USERNAMES = "atmqv";

function list(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((v) => v.trim().replace(/^@/, "").toLowerCase())
    .filter(Boolean);
}

export function isAdmin(user: Pick<UserRecord, "telegram_id" | "username"> | null | undefined): boolean {
  if (!user) return false;
  const ids = list(process.env.ADMIN_TELEGRAM_IDS);
  if (ids.includes(String(user.telegram_id))) return true;
  const usernames = list(process.env.ADMIN_USERNAMES ?? DEFAULT_ADMIN_USERNAMES);
  return !!user.username && usernames.includes(user.username.toLowerCase());
}

/** Add (positive) or remove (negative) Stars; never below 0. Returns the new balance. */
export async function adjustBalance(userId: number, delta: number, adminId: number): Promise<number> {
  const { data, error } = await supabaseAdmin().rpc("admin_adjust_balance", {
    p_user: userId,
    p_delta: delta,
    p_admin: adminId,
  });
  if (error) throw new Error(friendlyDbError(error.message));
  return Number(data);
}
