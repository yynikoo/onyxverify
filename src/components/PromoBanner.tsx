import { TIERS } from "@/lib/tiers";
import { PromoCarousel } from "./PromoCarousel";
import { StarAmount } from "./StarIcon";

/** Top of the Buy tab: swipeable images, their title, and a short explanation of buying verification. */
export function PromoBanner() {
  const cheapest = TIERS[0];
  const top = TIERS[TIERS.length - 1];
  return (
    <section className="promo">
      <PromoCarousel />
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
