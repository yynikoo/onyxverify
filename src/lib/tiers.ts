/** Verification badges for channels, lowest to highest. Safe to import on client and server. */
export const TIERS = [
  { id: "bronze", name: "Bronze", price: 10, color: "#c0814f" },
  { id: "silver", name: "Silver", price: 50, color: "#b9bdc4" },
  { id: "gold", name: "Gold", price: 123, color: "#ffc21a" },
  { id: "ruby", name: "Ruby", price: 234, color: "#ff3b2f" },
  { id: "diamond", name: "Diamond", price: 400, color: "#20d8ff" },
  { id: "official", name: "Official", price: 2000, color: "#ffffff" },
] as const;

export type TierId = (typeof TIERS)[number]["id"];
export type Tier = (typeof TIERS)[number];

export function getTier(id: string | null | undefined): Tier | undefined {
  return TIERS.find((t) => t.id === id);
}

export function tierRank(id: string | null | undefined): number {
  return TIERS.findIndex((t) => t.id === id);
}

export function isTierId(id: unknown): id is TierId {
  return typeof id === "string" && TIERS.some((t) => t.id === id);
}

/**
 * Subscription plans. 1 month costs the badge's price; longer plans get a discount.
 * The server always recomputes the price from here.
 */
export const PLANS = [
  { months: 1, label: "1 month", discount: 0 },
  { months: 3, label: "3 months", discount: 0.1 },
  { months: 6, label: "6 months", discount: 0.15 },
  { months: 12, label: "1 year", discount: 0.25 },
] as const;

export type PlanMonths = (typeof PLANS)[number]["months"];

export function isPlanMonths(m: unknown): m is PlanMonths {
  return typeof m === "number" && PLANS.some((p) => p.months === m);
}

/** Total Stars for a badge on a plan, e.g. Gold for 3 months. */
export function planPrice(tierId: TierId, months: PlanMonths): number {
  const tier = getTier(tierId)!;
  const plan = PLANS.find((p) => p.months === months)!;
  return Math.max(1, Math.round(tier.price * months * (1 - plan.discount)));
}

export function badgeSrc(id: TierId): string {
  return `/badges/${id}.png`;
}
