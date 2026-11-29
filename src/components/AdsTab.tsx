"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { StarAmount } from "./StarIcon";

export interface AdChannelView {
  chatId: number;
  title: string;
  username: string | null;
  adsEnabled: boolean;
  canPost: boolean;
  adsPosted: number;
}

export interface CampaignView {
  id: number;
  preview: string | null;
  requested: number;
  delivered: number;
  cost: number;
  refunded: number;
  done: boolean;
  createdAt: string;
}

interface Props {
  available: number;
  pricePerChannel: number;
  ownerReward: number;
  earnings: number;
  channels: AdChannelView[];
  campaigns: CampaignView[];
  botUsername: string;
}

function ChannelToggle({ channel }: { channel: AdChannelView }) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(channel.adsEnabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    const next = !enabled;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/ads/channel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ chatId: channel.chatId, enabled: next }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "Could not update");
      return;
    }
    window.Telegram?.WebApp?.HapticFeedback?.selectionChanged();
    setEnabled(next);
    router.refresh();
  }

  return (
    <li className="ad-channel">
      <div className="ad-channel-row">
        <div className="channel-text">
          <strong className="truncate">{channel.title}</strong>
          <span className="muted small">
            {channel.username ? `@${channel.username} · ` : ""}
            {channel.adsPosted} ad{channel.adsPosted === 1 ? "" : "s"} posted
          </span>
        </div>
        <button
          role="switch"
          aria-checked={enabled}
          aria-label={`Show ads in ${channel.title}`}
          className={enabled ? "switch on" : "switch"}
          disabled={busy || (!channel.canPost && !enabled)}
          onClick={toggle}
        >
          <span className="knob" />
        </button>
      </div>
      {!channel.canPost && (
        <p className="muted small">Give the bot the &quot;Post messages&quot; admin right to show ads here.</p>
      )}
      {error && <p className="error small">{error}</p>}
    </li>
  );
}

export function AdsTab({ available, pricePerChannel, ownerReward, earnings, channels, campaigns, botUsername }: Props) {
  function buyAds() {
    const url = `https://t.me/${botUsername}?start=ad`;
    const webApp = window.Telegram?.WebApp;
    if (webApp?.openTelegramLink) webApp.openTelegramLink(url);
    else window.open(url, "_blank");
  }

  return (
    <div className="stack">
      <div className="card ads-hero">
        <p className="muted small">Channels available for ads</p>
        <p className="balance">{available.toLocaleString("en-US")}</p>
        <p className="muted small">
          <StarAmount value={pricePerChannel} /> per channel
        </p>
        <button className="button block" disabled={available === 0} onClick={buyAds}>
          Buy ads
        </button>
        <p className="muted small">
          {available === 0
            ? "No channels are accepting ads right now."
            : `In the bot, send your ad and choose 1–${available} channels.`}
        </p>
      </div>

      <div className="card">
        <div className="row-between">
          <h2 className="no-margin">Show ads in your channels</h2>
          <StarAmount value={earnings} className="earned" />
        </div>
        <p className="muted small ads-note">
          Earn <StarAmount value={ownerReward} /> for every ad posted in your channel.
        </p>
        {channels.length === 0 ? (
          <p className="muted small">Add the bot to a channel you own (Channels tab) to earn from ads.</p>
        ) : (
          <ul className="list ad-channels">
            {channels.map((c) => (
              <ChannelToggle key={c.chatId} channel={c} />
            ))}
          </ul>
        )}
      </div>

      {campaigns.length > 0 && (
        <div className="card">
          <h2>Your ads</h2>
          <ul className="list campaigns">
            {campaigns.map((c) => (
              <li key={c.id}>
                <div className="channel-text">
                  <span className="truncate">{c.preview || "Ad"}</span>
                  <span className="muted small">
                    {new Date(c.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ·{" "}
                    {c.done ? `posted in ${c.delivered}/${c.requested}` : "posting…"}
                    {c.refunded > 0 && (
                      <>
                        {" "}
                        · refunded <StarAmount value={c.refunded} />
                      </>
                    )}
                  </span>
                </div>
                <StarAmount value={c.cost - c.refunded} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
