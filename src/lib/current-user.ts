import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySessionToken } from "./session";
import { getUserByTelegramId, type UserRecord } from "./users";

/**
 * Resolve the logged-in user from the signed session cookie. The profile and
 * verification status are read fresh from Supabase on every request.
 */
export async function getCurrentUser(): Promise<UserRecord | null> {
  const store = await cookies();
  const session = await verifySessionToken(store.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  return getUserByTelegramId(session.telegramId);
}
