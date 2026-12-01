import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge } from "@/components/Badge";
import { StarAmount } from "@/components/StarIcon";
import { getChannelBySlug, getChannelHistory, type ChannelHistoryItem } from "@/lib/channels";
import { env } from "@/lib/env";
import { getTier } from "@/lib/tiers";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }> };

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const channel = await getChannelBySlug((await params).slug).catch(() => null);
  if (!channel) return { title: "Channel not found · OnyxVerify" };
  const tier = getTier(channel.tier);
  return {
    title: `${channel.title} · ${tier ? `${tier.name} verified` : "Not verified"} · OnyxVerify`,
    description: tier
      ? `${channel.title} is ${tier.name} verified by OnyxVerify.`
      : `${channel.title} is not verified by OnyxVerify.`,
  };
}

function historyLabel(item: ChannelHistoryItem): string {
  const tier = getTier(item.tier)?.name;
  if (item.source === "purchase") {
    const plan = !item.months ? "" : item.months === 12 ? " · 1 year" : ` · ${item.months} month${item.months === 1 ? "" : "s"}`;
    return `${tier}${plan}`;
  }
  if (item.source === "admin_grant") return `${tier} given by OnyxVerify`;
  if (item.source === "expired") return `${tier} ended`;
  return "Badge removed by OnyxVerify";
}

export default async function ChannelPage({ params }: Params) {
  const channel = await getChannelBySlug((await params).slug);
  if (!channel) notFound();
  const history = await getChannelHistory(channel.chat_id);
  const tier = getTier(channel.tier);

  return (
    <main className="shell">
      <section className="card channel-hero">
        {tier ? (
          <Badge tier={tier.id} size={120} className="hero-badge" />
        ) : (
          <div className="hero-placeholder" aria-hidden>
            ?
          </div>
        )}
        <h1>{channel.title}</h1>
        {channel.username && (
          <a className="muted" href={`https://t.me/${channel.username}`} target="_blank" rel="noreferrer">
            @{channel.username}
          </a>
        )}
        <p className={tier ? "badge ok hero-status" : "badge pending hero-status"}>
          {tier ? `${tier.name} verified` : "Not verified"}
        </p>
        {tier && channel.tier_updated_at && (
          <p className="muted small">
            {channel.tier_expires_at
              ? `Active until ${formatDate(channel.tier_expires_at)}`
              : `Since ${formatDate(channel.tier_updated_at)}`}
          </p>
        )}
        {channel.username && (
          <a className="button" href={`https://t.me/${channel.username}`} target="_blank" rel="noreferrer">
            Open channel
          </a>
        )}
      </section>

      <section className="card">
        <h2>Verification history</h2>
        {history.length === 0 ? (
          <p className="muted small">Nothing yet.</p>
        ) : (
          <ul className="list history">
            {history.map((item) => (
              <li key={item.id}>
                <span className="title-row">
                  {item.tier ? <Badge tier={item.tier} size={22} /> : <span className="history-dot" aria-hidden />}
                  <span>{historyLabel(item)}</span>
                </span>
                <span className="muted small nowrap">
                  {item.price_stars > 0 && (
                    <>
                      <StarAmount value={item.price_stars} /> ·{" "}
                    </>
                  )}
                  {formatDate(item.created_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="muted small center">
        Verified with <a href={`https://t.me/${env.telegramBotUsername}`}>@{env.telegramBotUsername}</a>
      </p>
    </main>
  );
}
