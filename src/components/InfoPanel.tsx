import { AD_OWNER_REWARD, AD_PRICE_PER_CHANNEL } from "@/lib/ads";
import { TIERS } from "@/lib/tiers";
import { Badge } from "./Badge";
import { StarAmount } from "./StarIcon";

/** How OnyxVerify works: badges, ads and help. */
export function InfoPanel({ botUsername }: { botUsername: string }) {
  return (
    <div className="stack">
      <div className="card">
        <h2>Verification badges</h2>
        <p className="muted small info-text">
          Add @{botUsername} to your channel as an admin, then buy a badge in the Buy tab with your balance. Every
          verified channel gets a public page showing its badge and history.
        </p>
        <ul className="list info-tiers">
          {TIERS.map((t) => (
            <li key={t.id}>
              <span className="title-row">
                <Badge tier={t.id} size={26} />
                <span>{t.name}</span>
              </span>
              <StarAmount value={t.price} />
            </li>
          ))}
        </ul>
      </div>

      <div className="card">
        <h2>Ads</h2>
        <ul className="info-steps">
          <li>
            <strong>Buy ads:</strong> send your ad to the bot, choose how many channels, and pay{" "}
            <StarAmount value={AD_PRICE_PER_CHANNEL} /> per channel with Telegram Stars.
          </li>
          <li>
            <strong>Earn from ads:</strong> add an ads channel in the Ads tab and get{" "}
            <StarAmount value={AD_OWNER_REWARD} /> for every ad posted in it.
          </li>
          <li>Ads never go to your own channels. Channels that can&apos;t take an ad are refunded.</li>
        </ul>
      </div>

      <div className="card">
        <h2>Help</h2>
        <p className="muted small info-text">
          Payment problem? Send /paysupport to @{botUsername}. Your balance and verification are in your profile
          (tap your picture).
        </p>
        <a className="button block secondary" href={`https://t.me/${botUsername}`}>
          Open @{botUsername}
        </a>
      </div>
    </div>
  );
}
