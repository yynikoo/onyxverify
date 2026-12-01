"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type CSSProperties } from "react";
import { Badge } from "./Badge";
import { StarAmount } from "./StarIcon";
import type { PublicSubscription } from "@/lib/subscription-view";
import { getTier, PLANS, planPrice, tierRank, TIERS, type PlanMonths, type TierId } from "@/lib/tiers";

export interface ShopChannel {
  chatId: number;
  title: string;
  username: string | null;
  tier: TierId | null;
  expiresAt: string | null; // null with a tier = permanent
  pageUrl: string;
}

const haptic = () => window.Telegram?.WebApp?.HapticFeedback;
const tierStyle = (id: TierId): CSSProperties => ({ "--tier": getTier(id)!.color }) as CSSProperties;
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function confirmAsync(message: string): Promise<boolean> {
  const webApp = window.Telegram?.WebApp;
  if (webApp?.initData && webApp.showConfirm) {
    return new Promise((resolve) => webApp.showConfirm!(message, resolve));
  }
  return Promise.resolve(window.confirm(message));
}

/** Shop for one channel: choose a badge and a plan (1, 3, 6 or 12 months), then buy or renew. */
export function ShopView({
  channel,
  balance,
  subscriptions,
}: {
  channel: ShopChannel;
  balance: number;
  subscriptions: PublicSubscription[];
}) {
  const router = useRouter();
  const [lastId, setLastId] = useState<string | null>(null);
  const permanent = channel.tier !== null && channel.expiresAt === null;
  const currentRank = tierRank(channel.tier);
  const nextUp = TIERS[currentRank + 1]?.id;
  // Nothing higher than a permanent Official badge.
  const nothingToBuy = permanent && !nextUp;
  // Default: renew the current badge; for a permanent badge, the next one up; else the cheapest.
  const [tierId, setTierId] = useState<TierId>((permanent ? nextUp : channel.tier) ?? TIERS[0].id);
  const [months, setMonths] = useState<PlanMonths>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Telegram's own back button returns to the channel list.
  useEffect(() => {
    const back = window.Telegram?.WebApp?.BackButton;
    if (!window.Telegram?.WebApp?.initData || !back) return;
    const go = () => router.push("/#buy");
    back.show();
    back.onClick(go);
    return () => {
      back.offClick(go);
      back.hide();
    };
  }, [router]);

  const tier = getTier(tierId)!;
  const price = planPrice(tierId, months);
  const renewing = channel.tier === tierId && !permanent;
  const shortfall = price - balance;
  const plan = PLANS.find((p) => p.months === months)!;

  async function buy() {
    const what = `${tier.name} verification for ${plan.label} (${price} Stars)`;
    if (!(await confirmAsync(renewing ? `Renew ${what}?` : `Buy ${what}?`))) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/channels/buy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ chatId: channel.chatId, tier: tierId, months }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      haptic()?.notificationOccurred("error");
      setError(data.error ?? "Purchase failed");
      return;
    }
    haptic()?.notificationOccurred("success");
    setLastId(data.subscriptionId ?? null);
    router.refresh();
  }

  async function copy() {
    await navigator.clipboard.writeText(channel.pageUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="stack shop">
      <Link className="back-link" href="/#buy">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
          <path d="m15 6-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Channels
      </Link>

      <header className="shop-head">
        <span className="row-avatar shop-avatar" aria-hidden>
          {channel.title.charAt(0).toUpperCase()}
          {channel.tier && (
            <span className="row-avatar-badge">
              <Badge tier={channel.tier} size={22} />
            </span>
          )}
        </span>
        <div className="row-text">
          <h1 className="truncate">{channel.title}</h1>
          <span className="muted small truncate">
            {channel.username ? `@${channel.username}` : "Private channel"}
          </span>
        </div>
      </header>

      <div className="shop-status">
        {channel.tier ? (
          <>
            <span className="status-pill tiered" style={tierStyle(channel.tier)}>
              {getTier(channel.tier)!.name}
            </span>
            <span className="muted small">
              {permanent ? "Permanent badge" : `Active until ${fmtDate(channel.expiresAt!)}`}
            </span>
          </>
        ) : (
          <span className="muted small">Not verified yet</span>
        )}
      </div>

      {channel.tier && (
        <div className="page-link">
          <a className="truncate" href={channel.pageUrl} target="_blank" rel="noreferrer">
            {channel.pageUrl.replace(/^https:\/\//, "")}
          </a>
          <button className="chip small-chip" onClick={copy}>
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}

      {lastId && (
        <p className="success small">
          Done! Your purchase ID is <strong className="mono">{lastId}</strong>. Keep it if you ever need support.
        </p>
      )}

      {subscriptions.length > 0 && (
        <section className="shop-section">
          <p className="catalog-label">Your subscriptions</p>
          <ul className="sub-list">
            {subscriptions.map((s) => {
              const active = new Date(s.startsAt).getTime() <= Date.now();
              return (
                <li key={s.id} className="sub-row">
                  <div className="sub-top">
                    <span className="sub-id mono">{s.id}</span>
                    <span className={active ? "status-pill tiered mini" : "status-pill verify mini"} style={tierStyle(s.tier)}>
                      {active ? "Active" : "Queued"}
                    </span>
                  </div>
                  <span className="muted small">
                    {getTier(s.tier)?.name} · {s.months === 12 ? "1 year" : `${s.months} month${s.months === 1 ? "" : "s"}`} ·{" "}
                    {fmtDate(s.startsAt)} → {fmtDate(s.expiresAt)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {nothingToBuy ? (
        <p className="muted small">This channel has the highest badge, permanently. There&apos;s nothing to buy.</p>
      ) : (
        <>
          <section className="shop-section">
            <p className="catalog-label">Badge</p>
            <div className="badge-grid" role="radiogroup" aria-label="Verification badges">
              {TIERS.map((t) => {
                // Lower badges can't be bought; a permanent badge can't be re-bought either, only upgraded.
                const lower = channel.tier !== null && (tierRank(t.id) < currentRank || (permanent && t.id === channel.tier));
                const classes = ["badge-tile", lower && "owned", t.id === channel.tier && "current", t.id === tierId && "selected"]
                  .filter(Boolean)
                  .join(" ");
                return (
                  <button
                    key={t.id}
                    role="radio"
                    aria-checked={t.id === tierId}
                    className={classes}
                    style={tierStyle(t.id)}
                    disabled={lower || busy}
                    onClick={() => {
                      haptic()?.selectionChanged();
                      setTierId(t.id);
                      setError(null);
                    }}
                  >
                    <span className="badge-glow" aria-hidden />
                    <Badge tier={t.id} size={46} />
                    <span className="badge-name">{t.name}</span>
                    <span className="badge-price">
                      {t.id === channel.tier ? (permanent ? "Permanent" : "Current") : lower ? "Lower" : (
                        <>
                          <StarAmount value={t.price} />/mo
                        </>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="shop-section">
            <p className="catalog-label">Plan</p>
            <div className="plan-list" role="radiogroup" aria-label="Subscription length">
              {PLANS.map((p) => {
                const total = planPrice(tierId, p.months);
                return (
                  <button
                    key={p.months}
                    role="radio"
                    aria-checked={p.months === months}
                    className={p.months === months ? "plan selected" : "plan"}
                    style={tierStyle(tierId)}
                    disabled={busy}
                    onClick={() => {
                      haptic()?.selectionChanged();
                      setMonths(p.months);
                      setError(null);
                    }}
                  >
                    <span className="plan-radio" aria-hidden />
                    <span className="plan-text">
                      <strong>{p.label}</strong>
                      <span className="muted small">
                        <StarAmount value={Math.round(total / p.months)} /> per month
                      </span>
                    </span>
                    {p.discount > 0 && <span className="plan-save">−{Math.round(p.discount * 100)}%</span>}
                    <StarAmount value={total} className="plan-total" />
                  </button>
                );
              })}
            </div>
            <p className="muted small">
              {renewing && channel.expiresAt
                ? `Renewing adds ${plan.label} after ${fmtDate(channel.expiresAt)}.`
                : permanent
                  ? `Upgrading replaces your permanent ${getTier(channel.tier)!.name} badge with a ${tier.name} subscription that starts today.`
                  : `Starts today. We'll message you before it ends so you can renew.`}
            </p>
          </section>

          <div className="buy-bar">
            <div className="buy-summary">
              <span className="muted small">Balance</span>
              <StarAmount value={balance} />
            </div>
            {shortfall > 0 ? (
              <a className="button buy-button" href="/#account">
                Top up <StarAmount value={shortfall} />
              </a>
            ) : (
              <button className="button buy-button" disabled={busy} onClick={buy}>
                {busy ? (
                  "Buying…"
                ) : (
                  <>
                    {renewing ? "Renew" : "Buy"} · <StarAmount value={price} />
                  </>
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
