"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CSSProperties } from "react";
import { Badge } from "./Badge";
import { addBotToChannelUrl } from "@/lib/telegram-links";
import { getTier, type TierId } from "@/lib/tiers";

export interface ChannelView {
  chatId: number;
  title: string;
  username: string | null;
  tier: TierId | null;
  /** Badge end date; null with a tier = permanent. */
  expiresAt: string | null;
  pageUrl: string;
  botActive: boolean;
}

interface Props {
  channels: ChannelView[];
  botUsername: string;
}

function openLink(url: string) {
  const webApp = window.Telegram?.WebApp;
  if (url.startsWith("https://t.me/") && webApp?.initData && webApp.openTelegramLink) webApp.openTelegramLink(url);
  else window.open(url, "_blank");
}

const tierStyle = (id: TierId): CSSProperties => ({ "--tier": getTier(id)!.color }) as CSSProperties;

function expiryText(channel: ChannelView): string {
  if (!channel.tier) return "Not verified";
  if (!channel.expiresAt) return "Permanent";
  const days = Math.ceil((new Date(channel.expiresAt).getTime() - Date.now()) / 86_400_000);
  if (days <= 3) return days <= 1 ? "Ends today" : `Ends in ${days} days`;
  return `Until ${new Date(channel.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
}

function ChannelRow({ channel }: { channel: ChannelView }) {
  const tier = getTier(channel.tier);
  const endingSoon = channel.expiresAt && new Date(channel.expiresAt).getTime() - Date.now() < 3 * 86_400_000;

  return (
    <li className="catalog-row">
      <div className="catalog-head static">
        <span className="row-avatar" aria-hidden>
          {channel.title.charAt(0).toUpperCase()}
          {channel.tier && (
            <span className="row-avatar-badge">
              <Badge tier={channel.tier} size={18} />
            </span>
          )}
        </span>
        <span className="row-text">
          <strong className="title-row">
            <span className="truncate">{channel.title}</span>
            {tier && (
              <span className="status-pill tiered mini" style={tierStyle(tier.id)}>
                {tier.name}
              </span>
            )}
          </strong>
          <span className={endingSoon ? "small truncate ending" : "muted small truncate"}>
            {channel.username ? `@${channel.username} · ` : ""}
            {expiryText(channel)}
          </span>
        </span>
        <Link
          className="shop-button"
          href={`/shop/${channel.chatId}`}
          onClick={() => window.Telegram?.WebApp?.HapticFeedback?.impactOccurred("light")}
        >
          {endingSoon ? "Renew" : "Shop"}
        </Link>
      </div>
      {!channel.botActive && (
        <p className="muted small row-note">The bot is no longer an admin here. Add it again to keep it updated.</p>
      )}
    </li>
  );
}

export function ChannelsTab({ channels, botUsername }: Props) {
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
          <ChannelRow key={c.chatId} channel={c} />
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
