import { badgeSrc, getTier, type TierId } from "@/lib/tiers";

/** Verification badge image. Works in server and client components. */
export function Badge({ tier, size = 32, className }: { tier: TierId; size?: number; className?: string }) {
  const name = getTier(tier)?.name ?? tier;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={`badge-img${className ? ` ${className}` : ""}`}
      src={badgeSrc(tier)}
      alt={`${name} verified`}
      title={`${name} verified`}
      width={size}
      height={size}
    />
  );
}
