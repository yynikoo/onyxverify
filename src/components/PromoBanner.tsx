import { TIERS } from "@/lib/tiers";
import { StarAmount } from "./StarIcon";

/** Top of the Buy tab: the image, its title, and a short explanation of buying verification. */
export function PromoBanner() {
  const cheapest = TIERS[0];
  const top = TIERS[TIERS.length - 1];
  return (
    <section className="promo">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/promo/new-verification.webp"
        alt="A Telegram channel profile showing the OnyxVerify verification badge next to its name"
        width={900}
        height={599}
      />
      <h2 className="promo-title">New Verification</h2>
      <p className="promo-text">
        Show your channel is the real one. Buy a verification badge, from {cheapest.name} (
        <StarAmount value={cheapest.price} />) up to {top.name} (<StarAmount value={top.price} />), paid from your
        balance. Your channel gets a public page with its badge that you can share anywhere, and you can upgrade to a
        higher badge at any time.
      </p>
    </section>
  );
}
