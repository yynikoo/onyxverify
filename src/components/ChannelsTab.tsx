"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge } from "./Badge";
import { StarAmount } from "./StarIcon";
import { addBotToChannelUrl } from "@/lib/telegram-links";
import { getTier, tierRank, TIERS, type TierId } from "@/lib/tiers";

export interface ChannelView {
  chatId: number;
  title: string;
  username: string | null;
  tier: TierId | null;
  pageUrl: string;
  botActive: boolean;
}

interface Props {
  channels: ChannelView[];
  balance: number;
  botUsername: string;
}

function openLink(url: string) {
  const webApp = window.Telegram?.WebApp;
  if (url.startsWith("https://t.me/") && webApp?.initData && webApp.openTelegramLink) webApp.openTelegramLink(url);
  else window.open(url, "_blank");
}

/** Telegram's native confirm popup inside the Mini App, window.confirm elsewhere. */
function confirmAsync(message: string): Promise<boolean> {
  const webApp = window.Telegram?.WebApp;
  if (webApp?.initData && webApp.showConfirm) {
    return new Promise((resolve) => webApp.showConfirm!(message, resolve));
  }
  return Promise.resolve(window.confirm(message));
}

function ChannelCard({ channel, balance }: { channel: ChannelView; balance: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<TierId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const current = getTier(channel.tier);

  async function buy(tier: TierId) {
    const price = getTier(tier)!.price;
    if (!(await confirmAsync(`Buy ${getTier(tier)!.name} verification for ${price} Stars?`))) return;
    setBusy(tier);
    setError(null);
    const res = await fetch("/api/channels/buy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ chatId: channel.chatId, tier }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) {
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("error");
      setError(data.error ?? "Purchase failed");
      return;
    }
    window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("success");
    setOpen(false);
    router.refresh();
  }

  async function copy() {
    await navigator.clipboard.writeText(channel.pageUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <li className="card channel-card">
      <div className="channel">
        <div className="channel-avatar" aria-hidden>
          {channel.title.charAt(0).toUpperCase()}
        </div>
        <div className="channel-text">
          <strong className="title-row">
            <span className="truncate">{channel.title}</span>
            {channel.tier && <Badge tier={channel.tier} size={20} />}
          </strong>
          <span className="muted small">
            {channel.username ? `@${channel.username}` : "Private channel"}
            {current ? ` · ${current.name}` : " · Not verified"}
          </span>
        </div>
      </div>

      {!channel.botActive && (
        <p className="muted small">The bot is no longer an admin here. Add it again to keep the channel updated.</p>
      )}

      {channel.tier && (
        <div className="link-row">
          <a className="truncate small" href={channel.pageUrl} target="_blank" rel="noreferrer">
            {channel.pageUrl.replace(/^https:\/\//, "")}
          </a>
          <button className="chip" onClick={copy}>
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}

      {channel.tier !== "official" && (
        <button className="button block secondary" onClick={() => setOpen((o) => !o)}>
          {open ? "Close" : channel.tier ? "Upgrade badge" : "Get verified"}
        </button>
      )}

      {open && (
        <div className="tier-grid">
          {TIERS.map((tier) => {
            const owned = tierRank(tier.id) <= tierRank(channel.tier);
            const affordable = balance >= tier.price;
            return (
              <button
                key={tier.id}
                className={owned ? "tier owned" : "tier"}
                disabled={owned || !affordable || busy !== null}
                onClick={() => buy(tier.id)}
              >
                <Badge tier={tier.id} size={44} />
                <span className="tier-name">{tier.name}</span>
                <span className="small">
                  {owned ? "Included" : busy === tier.id ? "Buying…" : <StarAmount value={tier.price} />}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {open && (
        <p className="muted small">
          Your balance: <StarAmount value={balance} />. Buying replaces the badge with a higher one.
        </p>
      )}
      {error && <p className="error small">{error}</p>}
    </li>
  );
}

export function ChannelsTab({ channels, balance, botUsername }: Props) {
  const router = useRouter();
  // Asks for "Post messages" and "Delete messages" up front.
  const addUrl = addBotToChannelUrl(botUsername);

  return (
    <div className="stack">
      <div className="row-between">
        <h2 className="no-margin">Buy verification</h2>
        <button className="chip" onClick={() => router.refresh()}>
          Refresh
        </button>
      </div>

      {channels.length === 0 ? (
        <div className="card empty">
          <p className="muted">No channels yet.</p>
          <p className="muted small">
            Add @{botUsername} to a channel you own as an admin. It will show up here.
          </p>
        </div>
      ) : (
        <ul className="stack">
          {channels.map((c) => (
            <ChannelCard key={c.chatId} channel={c} balance={balance} />
          ))}
        </ul>
      )}

      <button className="button block" onClick={() => openLink(addUrl)}>
        + Add a channel
      </button>
    </div>
  );
}
