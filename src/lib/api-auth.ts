import { NextResponse } from "next/server";
import { isAdmin } from "./admin";
import { getCurrentUser } from "./current-user";
import type { UserRecord } from "./users";

type Result = { user: UserRecord; response?: never } | { user?: never; response: NextResponse };

/** Logged-in user for an API route, or a 401 response. */
export async function requireUser(): Promise<Result> {
  const user = await getCurrentUser();
  if (!user) return { response: NextResponse.json({ error: "Not logged in" }, { status: 401 }) };
  return { user };
}

/** Logged-in admin for an API route, or a 401/403 response. */
export async function requireAdmin(): Promise<Result> {
  const result = await requireUser();
  if (result.response) return result;
  if (!isAdmin(result.user)) {
    return { response: NextResponse.json({ error: "Admins only" }, { status: 403 }) };
  }
  return result;
}

export function errorResponse(err: unknown, status = 400): NextResponse {
  const message = err instanceof Error ? err.message : String(err);
  return NextResponse.json({ error: message }, { status });
}
