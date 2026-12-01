"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AdIcon } from "./NavIcons";
import { StarAmount } from "./StarIcon";
import { addBotToChannelUrl } from "@/lib/telegram-links";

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

function openTelegram(url: string) {
  const webApp = window.Telegram?.WebApp;
  if (webApp?.initData && webApp.openTelegramLink) webApp.openTelegramLink(url); // inside Telegram only
  else window.open(url, "_blank");
}

function EarnRow({ channel, ownerReward }: { channel: AdChannelView; ownerReward: number }) {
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

  const earned = channel.adsPosted * ownerReward;
  return (
    <li className="catalog-row">
      <div className="catalog-head static">
        <span className="row-avatar" aria-hidden>
          {channel.title.charAt(0).toUpperCase()}
        </span>
        <span className="row-text">
          <strong className="truncate">{channel.title}</strong>
          <span className="muted small truncate">
            {channel.canPost ? (
              <>
                {channel.adsPosted} ad{channel.adsPosted === 1 ? "" : "s"} · <span className="earn-plus">+<StarAmount value={earned} /></span>
              </>
            ) : (
              <span className="ending">Needs “Post messages”</span>
            )}
          </span>
        </span>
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
        <p className="muted small row-note">Give the bot the “Post messages” admin right in this channel to show ads.</p>
      )}
      {error && <p className="error small row-note">{error}</p>}
    </li>
  );
}

/**
 * Adds the bot to a channel for ads. Telegram doesn't tell the bot which button was used, so first
 * record the intent; the bot then switches ads on for the channel the user picks.
 */
function AddAdsChannelRow({ botUsername }: { botUsername: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "waiting" | "error">("idle");

  async function add() {
    setState("busy");
    const res = await fetch("/api/ads/intent", { method: "POST", credentials: "include" });
    if (!res.ok) {
      setState("error");
      return;
    }
    openTelegram(addBotToChannelUrl(botUsername));
    setState("waiting");
  }

  return (
    <li>
      <button className="catalog-add" disabled={state === "busy"} onClick={add}>
        <span className="add-plus" aria-hidden>
          +
        </span>
        Add ads channel
      </button>
      {state === "waiting" && (
        <div className="row-note waiting-note">
          <p className="muted small">Pick your channel in Telegram and allow the admin rights. Ads switch on automatically.</p>
          <button className="chip small-chip" onClick={() => router.refresh()}>
            Refresh
          </button>
        </div>
      )}
      {state === "error" && <p className="error small row-note">Couldn&apos;t start. Please try again.</p>}
    </li>
  );
}

export function AdsTab({ available, pricePerChannel, ownerReward, earnings, channels, campaigns, botUsername }: Props) {
  const platformCut = pricePerChannel - ownerReward;
  const ownerShare = Math.round((ownerReward / pricePerChannel) * 100);

  return (
    <div className="stack">
      {/* Advertise */}
      <section className="card ad-hero">
        <span className="ad-hero-icon" aria-hidden>
          <AdIcon />
        </span>
        <p className="catalog-label">Advertise</p>
        <h2 className="ad-hero-title">
          Reach <span className="accent-text">{available.toLocaleString("en-US")}</span> channel{available === 1 ? "" : "s"}
        </h2>
        <p className="muted small">
          <StarAmount value={pricePerChannel} /> per channel, paid with Telegram Stars
        </p>

        {/* Where each channel's Stars go */}
        <div className="split" aria-label={`${ownerReward} Star to the channel owner, ${platformCut} Star to OnyxVerify`}>
          <div className="split-bar">
            <span className="split-owner" style={{ width: `${ownerShare}%` }} />
            <span className="split-platform" />
          </div>
          <div className="split-legend">
            <span>
              <i className="dot-owner" aria-hidden /> <StarAmount value={ownerReward} /> to the channel owner
            </span>
            <span className="muted">
              <i className="dot-platform" aria-hidden /> <StarAmount value={platformCut} /> OnyxVerify
            </span>
          </div>
        </div>

        <button className="button block buy-ads" disabled={available === 0} onClick={() => openTelegram(`https://t.me/${botUsername}?start=ad`)}>
          <AdIcon /> Buy ads
        </button>
        <p className="muted small center">
          {available === 0
            ? "No channels are accepting ads right now."
            : `In the bot: send your ad, pick 1–${available} channels, pay.`}
        </p>
      </section>

      {/* Earn */}
      <div className="section-head">
        <h2 className="no-margin">Earn with your channels</h2>
        <span className="earned-pill">
          +<StarAmount value={earnings} />
        </span>
      </div>
      <p className="muted small section-sub">
        Turn ads on and get <StarAmount value={ownerReward} /> in your balance for every ad posted in your channel.
      </p>
      <ul className="catalog">
        {channels.map((c) => (
          <EarnRow key={c.chatId} channel={c} ownerReward={ownerReward} />
        ))}
        <AddAdsChannelRow botUsername={botUsername} />
      </ul>

      {/* Your ads */}
      {campaigns.length > 0 && (
        <>
          <div className="section-head">
            <h2 className="no-margin">
              Your ads <span className="count">{campaigns.length}</span>
            </h2>
          </div>
          <ul className="catalog">
            {campaigns.map((c) => (
              <li key={c.id} className="catalog-row">
                <div className="catalog-head static ad-row">
                  <span className="purchase-icon ad" aria-hidden>
                    <AdIcon />
                  </span>
                  <span className="row-text">
                    <span className="purchase-top">
                      <strong className="truncate">{c.preview || "Ad"}</strong>
                      <span className={c.done ? "purchase-status posted" : "purchase-status posting"}>
                        {c.done ? "Posted" : "Posting"}
                      </span>
                    </span>
                    <span className="muted small truncate">
                      {c.done ? `${c.delivered}/${c.requested} channels` : "Posting…"} ·{" "}
                      {new Date(c.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                    </span>
                    <span className="purchase-meta">
                      <span className="sub-id mono purchase-code">AD-{String(c.id).padStart(5, "0")}</span>
                    </span>
                  </span>
                  <span className="purchase-amount">
                    <span className="minus">
                      −<StarAmount value={c.cost} />
                    </span>
                    {c.refunded > 0 && (
                      <span className="muted small">
                        +<StarAmount value={c.refunded} /> back
                      </span>
                    )}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
