import { SignJWT, jwtVerify } from "jose";
import { env } from "./env";

export const SESSION_COOKIE = "onyx_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export interface SessionPayload {
  telegramId: number;
  username?: string;
}

function key(): Uint8Array {
  return new TextEncoder().encode(env.sessionSecret);
}

/** Create an HS256-signed session token. */
export async function createSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ username: payload.username })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(payload.telegramId))
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .setIssuer("onyxverify")
    .sign(key());
}

/** Verify a session token; returns null if missing, tampered with or expired. */
export async function verifySessionToken(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { issuer: "onyxverify", algorithms: ["HS256"] });
    const telegramId = Number(payload.sub);
    if (!Number.isSafeInteger(telegramId)) return null;
    return {
      telegramId,
      username: typeof payload.username === "string" ? payload.username : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Cookie options. In production the cookie is SameSite=None + Secure + Partitioned
 * so it also works inside Telegram Web, which embeds Mini Apps in an iframe.
 */
export function sessionCookieOptions(maxAge = SESSION_MAX_AGE_SECONDS) {
  const prod = env.isProduction;
  return {
    httpOnly: true,
    secure: prod,
    sameSite: prod ? ("none" as const) : ("lax" as const),
    partitioned: prod,
    path: "/",
    maxAge,
  };
}
