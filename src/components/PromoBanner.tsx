/** Banner at the top of the Buy tab: the image with its caption underneath. */
export function PromoBanner() {
  return (
    <figure className="promo">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/promo/new-verification.webp"
        alt="A Telegram channel profile showing the OnyxVerify verification badge next to its name"
        width={900}
        height={599}
      />
      <figcaption>New Verification</figcaption>
    </figure>
  );
}
