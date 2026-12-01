"use client";

import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";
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

const haptic = () => window.Telegram?.WebApp?.HapticFeedback;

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

const tierStyle = (id: TierId): CSSProperties => ({ "--tier": getTier(id)!.color }) as CSSProperties;

function Chevron({ open }: { open: boolean }) {
  return (
    <svg className={open ? "chevron-icon open" : "chevron-icon"} width="18" height="18" viewBox="0 0 24 24" aria-hidden>
      <path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The verification catalog for one channel: pick a badge, then buy it. */
function BadgeCatalog({ channel, balance, onBought }: { channel: ChannelView; balance: number; onBought: () => void }) {
  const currentRank = tierRank(channel.tier);
  const firstUpgrade = TIERS.find((t) => tierRank(t.id) > currentRank && balance >= t.price);
  const [selected, setSelected] = useState<TierId | null>(firstUpgrade?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const chosen = getTier(selected);
  const shortfall = chosen ? chosen.price - balance : 0;

  async function buy() {
    if (!chosen) return;
    if (!(await confirmAsync(`Buy ${chosen.name} verification for ${chosen.price} Stars?`))) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/channels/buy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ chatId: channel.chatId, tier: chosen.id }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      haptic()?.notificationOccurred("error");
      setError(data.error ?? "Purchase failed");
      return;
    }
    haptic()?.notificationOccurred("success");
    onBought();
  }

  async function copy() {
    await navigator.clipboard.writeText(channel.pageUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="catalog-panel">
      {channel.tier && (
        <div className="page-link">
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden>
            <path
              d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          <a className="truncate" href={channel.pageUrl} target="_blank" rel="noreferrer">
            {channel.pageUrl.replace(/^https:\/\//, "")}
          </a>
          <button className="chip small-chip" onClick={copy}>
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}

      {channel.tier === "official" ? (
        <p className="muted small">This channel has the highest badge.</p>
      ) : (
        <>
          <p className="catalog-label">{channel.tier ? "Upgrade badge" : "Choose a badge"}</p>
          <div className="badge-grid" role="radiogroup" aria-label="Verification badges">
            {TIERS.map((tier) => {
              const rank = tierRank(tier.id);
              const owned = rank <= currentRank;
              const isCurrent = tier.id === channel.tier;
              const needed = tier.price - balance;
              const classes = [
                "badge-tile",
                owned && "owned",
                isCurrent && "current",
                selected === tier.id && "selected",
                !owned && needed > 0 && "locked",
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <button
                  key={tier.id}
                  role="radio"
                  aria-checked={selected === tier.id}
                  className={classes}
                  style={tierStyle(tier.id)}
                  disabled={owned || busy}
                  onClick={() => {
                    haptic()?.selectionChanged();
                    setSelected(tier.id);
                    setError(null);
                  }}
                >
                  <span className="badge-glow" aria-hidden />
                  <Badge tier={tier.id} size={46} />
                  <span className="badge-name">{tier.name}</span>
                  <span className="badge-price">
                    {isCurrent ? "Current" : owned ? "Owned" : <StarAmount value={tier.price} />}
                  </span>
                  {!owned && needed > 0 && (
                    <span className="badge-need">
                      need <StarAmount value={needed} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="buy-bar">
            <div className="buy-summary">
              <span className="muted small">Balance</span>
              <StarAmount value={balance} />
            </div>
            {chosen && shortfall > 0 ? (
              <a className="button buy-button" href="#account">
                Top up <StarAmount value={shortfall} />
              </a>
            ) : (
              <button className="button buy-button" disabled={!chosen || busy} onClick={buy}>
                {busy ? (
                  "Buying…"
                ) : chosen ? (
                  <>
                    Buy {chosen.name} · <StarAmount value={chosen.price} />
                  </>
                ) : (
                  "Pick a badge"
                )}
              </button>
            )}
          </div>
        </>
      )}
      {error && <p className="error small">{error}</p>}
    </div>
  );
}

function ChannelRow({ channel, balance }: { channel: ChannelView; balance: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const tier = getTier(channel.tier);

  return (
    <li className={open ? "catalog-row open" : "catalog-row"}>
      <button
        className="catalog-head"
        aria-expanded={open}
        onClick={() => {
          haptic()?.impactOccurred("light");
          setOpen((o) => !o);
        }}
      >
        <span className="row-avatar" aria-hidden>
          {channel.title.charAt(0).toUpperCase()}
          {channel.tier && (
            <span className="row-avatar-badge">
              <Badge tier={channel.tier} size={18} />
            </span>
          )}
        </span>
        <span className="row-text">
          <strong className="truncate">{channel.title}</strong>
          <span className="muted small truncate">{channel.username ? `@${channel.username}` : "Private channel"}</span>
        </span>
        {tier ? (
          <span className="status-pill tiered" style={tierStyle(tier.id)}>
            {tier.name}
          </span>
        ) : (
          <span className="status-pill verify">Verify</span>
        )}
        <Chevron open={open} />
      </button>

      {!channel.botActive && (
        <p className="muted small row-note">The bot is no longer an admin here. Add it again to keep it updated.</p>
      )}

      {open && (
        <BadgeCatalog
          channel={channel}
          balance={balance}
          onBought={() => {
            setOpen(false);
            router.refresh();
          }}
        />
      )}
    </li>
  );
}

export function ChannelsTab({ channels, balance, botUsername }: Props) {
  const router = useRouter();
  // Asks for "Post messages" and "Delete messages" up front.
  const addUrl = addBotToChannelUrl(botUsername);

  return (
    <div className="stack">
      <div className="section-head">
        <h2 className="no-margin">
          Your channels <span className="count">{channels.length}</span>
        </h2>
        <button className="icon-button" aria-label="Refresh" title="Refresh" onClick={() => router.refresh()}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
            <path
              d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>

      <ul className="catalog">
        {channels.length === 0 && (
          <li className="catalog-empty">
            <p className="muted small">
              No channels yet. Add @{botUsername} to a channel you own as an admin and it shows up here.
            </p>
          </li>
        )}
        {channels.map((c) => (
          <ChannelRow key={c.chatId} channel={c} balance={balance} />
        ))}
        <li>
          <button className="catalog-add" onClick={() => openLink(addUrl)}>
            <span className="add-plus" aria-hidden>
              +
            </span>
            Add a channel
          </button>
        </li>
      </ul>
    </div>
  );
}
