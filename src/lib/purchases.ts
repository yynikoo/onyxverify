import { supabaseAdmin } from "./supabase-admin";
import { isTierId, type TierId } from "./tiers";

/** One entry in the profile's "Recent purchases" list. */
export interface PurchaseItem {
  kind: "badge" | "ad" | "topup";
  code: string; // OV-… (badge subscription), AD-… (ad), TP-… (top-up)
  title: string;
  detail: string;
  /** Stars: negative when spent, positive when added. */
  amount: number;
  refunded: number;
  date: string;
  status: "active" | "queued" | "ended" | "posting" | "posted" | "added";
  tier: TierId | null;
}

const planLabel = (m: number | null) => (!m ? "" : m === 12 ? "1 year" : `${m} month${m === 1 ? "" : "s"}`);
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** Badge purchases, ads and top-ups for a user, newest first. */
export async function listRecentPurchases(userId: number, limit = 20): Promise<PurchaseItem[]> {
  const db = supabaseAdmin();
  const now = Date.now();

  const [badges, ads, topups, activeSubs] = await Promise.all([
    db
      .from("channel_purchases")
      .select("chat_id, tier, price_stars, months, expires_at, subscription_id, created_at")
      .eq("buyer_telegram_id", userId)
      .eq("source", "purchase")
      .order("created_at", { ascending: false })
      .limit(limit),
    db
      .from("ad_campaigns")
      .select("id, preview, channels_requested, channels_delivered, total_cost, refunded, status, created_at")
      .eq("advertiser_telegram_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit),
    db
      .from("star_payments")
      .select("id, amount, paid_at")
      .eq("telegram_id", userId)
      .eq("status", "paid")
      .eq("purpose", "topup")
      .order("paid_at", { ascending: false })
      .limit(limit),
    db.from("badge_subscriptions").select("id, starts_at, expires_at").eq("owner_telegram_id", userId),
  ]);
  const err = badges.error ?? ads.error ?? topups.error ?? activeSubs.error;
  if (err) throw new Error(`Failed to load purchases: ${err.message}`);

  // Channel names for the badge purchases.
  const badgeRows = (badges.data ?? []) as {
    chat_id: number;
    tier: string | null;
    price_stars: number;
    months: number | null;
    expires_at: string | null;
    subscription_id: string | null;
    created_at: string;
  }[];
  const chatIds = [...new Set(badgeRows.map((b) => b.chat_id))];
  const titles = new Map<number, string>();
  if (chatIds.length) {
    const { data } = await db.from("tg_channels").select("chat_id, title").in("chat_id", chatIds);
    for (const c of (data ?? []) as { chat_id: number; title: string }[]) titles.set(c.chat_id, c.title);
  }
  const live = new Map(
    ((activeSubs.data ?? []) as { id: string; starts_at: string; expires_at: string }[]).map((s) => [s.id, s]),
  );

  const items: PurchaseItem[] = [];

  for (const b of badgeRows) {
    const sub = b.subscription_id ? live.get(b.subscription_id) : undefined;
    const status: PurchaseItem["status"] = !sub || new Date(sub.expires_at).getTime() <= now
      ? "ended"
      : new Date(sub.starts_at).getTime() > now
        ? "queued"
        : "active";
    const tier = isTierId(b.tier) ? b.tier : null;
    items.push({
      kind: "badge",
      code: b.subscription_id ?? "—",
      title: titles.get(b.chat_id) ?? "Channel",
      detail: [tier && tier[0].toUpperCase() + tier.slice(1), planLabel(b.months), b.expires_at && `until ${shortDate(b.expires_at)}`]
        .filter(Boolean)
        .join(" · "),
      amount: -b.price_stars,
      refunded: 0,
      date: b.created_at,
      status,
      tier,
    });
  }

  for (const a of (ads.data ?? []) as {
    id: number;
    preview: string | null;
    channels_requested: number;
    channels_delivered: number;
    total_cost: number;
    refunded: number;
    status: string;
    created_at: string;
  }[]) {
    items.push({
      kind: "ad",
      code: `AD-${String(a.id).padStart(5, "0")}`,
      title: a.preview || "Ad",
      detail: a.status === "done" ? `Posted in ${a.channels_delivered}/${a.channels_requested} channels` : "Posting…",
      amount: -a.total_cost,
      refunded: a.refunded,
      date: a.created_at,
      status: a.status === "done" ? "posted" : "posting",
      tier: null,
    });
  }

  for (const t of (topups.data ?? []) as { id: string; amount: number; paid_at: string | null }[]) {
    items.push({
      kind: "topup",
      code: `TP-${t.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`,
      title: "Stars top-up",
      detail: "Added to your balance",
      amount: t.amount,
      refunded: 0,
      date: t.paid_at ?? new Date(0).toISOString(),
      status: "added",
      tier: null,
    });
  }

  return items.sort((x, y) => y.date.localeCompare(x.date)).slice(0, limit);
}
