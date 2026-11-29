/** Verification badges for channels, lowest to highest. Safe to import on client and server. */
export const TIERS = [
  { id: "bronze", name: "Bronze", price: 10 },
  { id: "silver", name: "Silver", price: 50 },
  { id: "gold", name: "Gold", price: 123 },
  { id: "ruby", name: "Ruby", price: 234 },
  { id: "diamond", name: "Diamond", price: 400 },
  { id: "official", name: "Official", price: 2000 },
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

export function badgeSrc(id: TierId): string {
  return `/badges/${id}.png`;
}
