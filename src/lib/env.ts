/**
 * Environment access. Values are read lazily so `next build` works without
 * secrets present; a missing variable throws only when it is actually used.
 */
function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

let warnedAboutSupabaseUrl = false;

/**
 * Accepts the project API URL (https://<ref>.supabase.co) and also fixes common mistakes:
 * a dashboard link (https://supabase.com/dashboard/project/<ref>/...), a trailing slash,
 * or a pasted /rest/v1 path.
 */
export function normalizeSupabaseUrl(raw: string): string {
  const value = raw.trim();
  const dashboard = value.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i);
  if (dashboard) {
    if (!warnedAboutSupabaseUrl) {
      warnedAboutSupabaseUrl = true;
      console.warn(
        `[env] NEXT_PUBLIC_SUPABASE_URL is a dashboard link; using https://${dashboard[1]}.supabase.co instead. Fix the variable in your hosting settings.`,
      );
    }
    return `https://${dashboard[1].toLowerCase()}.supabase.co`;
  }
  return value.replace(/\/(rest|auth)\/v1\/?.*$/, "").replace(/\/+$/, "");
}

export function supabaseUrlNeedsFixing(): boolean {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  return raw.trim() !== normalizeSupabaseUrl(raw);
}

export const env = {
  get supabaseUrl() {
    return normalizeSupabaseUrl(required("NEXT_PUBLIC_SUPABASE_URL"));
  },
  get supabaseAnonKey() {
    return required("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  },
  get supabaseServiceRoleKey() {
    return required("SUPABASE_SERVICE_ROLE_KEY");
  },
  get databaseUrl() {
    return required("DATABASE_URL");
  },
  get telegramBotToken() {
    return required("TELEGRAM_BOT_TOKEN");
  },
  get telegramBotUsername() {
    return required("NEXT_PUBLIC_TELEGRAM_BOT_USERNAME").replace(/^@/, "");
  },
  /**
   * Public https URL of the site. NEXT_PUBLIC_SITE_URL wins; on Vercel it falls back to
   * the project's production domain (VERCEL_PROJECT_PRODUCTION_URL, set by Vercel).
   */
  get siteUrl() {
    const vercelDomain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    const raw = process.env.NEXT_PUBLIC_SITE_URL || (vercelDomain ? `https://${vercelDomain}` : "");
    if (!raw) throw new Error("Missing required environment variable: NEXT_PUBLIC_SITE_URL");
    const url = raw.replace(/\/+$/, "");
    if (!url.startsWith("https://")) {
      throw new Error("NEXT_PUBLIC_SITE_URL must be an https:// URL (Telegram requires https for buttons)");
    }
    return url;
  },
  get sessionSecret() {
    const secret = required("SESSION_SECRET");
    if (secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
    return secret;
  },
  get isProduction() {
    return process.env.NODE_ENV === "production";
  },
};
