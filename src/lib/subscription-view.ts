import type { BadgeSubscription } from "./channels";

/** Subscription shape sent to the admin panel and the shop. */
export function publicSubscription(s: BadgeSubscription) {
  return {
    id: s.id,
    chatId: s.chat_id,
    ownerId: s.owner_telegram_id,
    tier: s.tier,
    months: s.months,
    price: s.price_stars,
    startsAt: s.starts_at,
    expiresAt: s.expires_at,
  };
}

export type PublicSubscription = ReturnType<typeof publicSubscription>;
