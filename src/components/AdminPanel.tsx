"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Badge } from "./Badge";
import { StarAmount } from "./StarIcon";
import { TIERS, getTier, type TierId } from "@/lib/tiers";

interface AdminUser {
  telegramId: number;
  username: string | null;
  name: string | null;
  balance: number;
}

interface AdminChannel {
  chatId: number;
  title: string;
  username: string | null;
  tier: TierId | null;
  ownerUsername: string | null;
  pageUrl: string;
}

interface AdminSubscription {
  id: string;
  chatId: number;
  ownerId: number | null;
  tier: TierId;
  months: number;
  price: number;
  startsAt: string;
  expiresAt: string;
  channelTitle?: string | null;
  channelUsername?: string | null;
  ownerUsername?: string | null;
}

interface AdminUserChannel {
  chatId: number;
  title: string;
  username: string | null;
  tier: TierId | null;
  expiresAt: string | null;
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const planLabel = (m: number) => (m === 12 ? "1 year" : `${m} month${m === 1 ? "" : "s"}`);

function confirmAsync(message: string): Promise<boolean> {
  const webApp = window.Telegram?.WebApp;
  if (webApp?.initData && webApp.showConfirm) {
    return new Promise((resolve) => webApp.showConfirm!(message, resolve));
  }
  return Promise.resolve(window.confirm(message));
}

/** One active subscription period: ID, badge, channel, dates, and a Cancel button. */
function SubscriptionRow({ sub, onCancelled }: { sub: AdminSubscription; onCancelled: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function cancel() {
    if (!(await confirmAsync(`Cancel subscription ${sub.id}? Its badge time is removed.`))) return;
    setBusy(true);
    setError(null);
    try {
      await call(`/api/admin/subscription?id=${encodeURIComponent(sub.id)}`, { method: "DELETE" });
      onCancelled();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <li className="sub-row">
      <div className="sub-top">
        <button
          className="sub-id mono"
          title="Copy ID"
          onClick={async () => {
            await navigator.clipboard.writeText(sub.id).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          }}
        >
          {copied ? "Copied" : sub.id}
        </button>
        <span className="title-row">
          <Badge tier={sub.tier} size={18} />
          <span className="small">{getTier(sub.tier)?.name}</span>
        </span>
      </div>
      <span className="small truncate">
        {sub.channelTitle ?? `Channel ${sub.chatId}`}
        {sub.channelUsername ? ` · @${sub.channelUsername}` : ""}
        {sub.ownerUsername ? ` · owner @${sub.ownerUsername}` : ""}
      </span>
      <span className="muted small">
        {planLabel(sub.months)} · <StarAmount value={sub.price} /> · {fmtDate(sub.startsAt)} → {fmtDate(sub.expiresAt)}
      </span>
      <button className="button danger sub-cancel" disabled={busy} onClick={cancel}>
        {busy ? "Cancelling…" : "Cancel subscription"}
      </button>
      {error && <p className="error small">{error}</p>}
    </li>
  );
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}

function UserAdmin() {
  const [query, setQuery] = useState("");
  const [user, setUser] = useState<AdminUser | null>(null);
  const [channels, setChannels] = useState<AdminUserChannel[]>([]);
  const [subs, setSubs] = useState<AdminSubscription[]>([]);
  const [amount, setAmount] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: ReactNode } | null>(null);
  const [busy, setBusy] = useState(false);

  async function load(q: string) {
    const data = await call<{ user: AdminUser; channels: AdminUserChannel[]; subscriptions: AdminSubscription[] }>(
      `/api/admin/user?q=${encodeURIComponent(q)}`,
    );
    setUser(data.user);
    setChannels(data.channels ?? []);
    setSubs(data.subscriptions ?? []);
  }

  async function find(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await load(query);
    } catch (err) {
      setUser(null);
      setChannels([]);
      setSubs([]);
      setMsg({ ok: false, text: (err as Error).message });
    }
    setBusy(false);
  }

  async function adjust(sign: 1 | -1) {
    if (!user) return;
    const value = Number(amount);
    if (!Number.isInteger(value) || value <= 0) {
      setMsg({ ok: false, text: "Enter a whole number of Stars" });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const data = await call<{ balance: number }>("/api/admin/user", {
        method: "POST",
        body: JSON.stringify({ telegramId: user.telegramId, delta: sign * value }),
      });
      setUser({ ...user, balance: data.balance });
      setMsg({
        ok: true,
        text: (
          <>
            {sign > 0 ? "Gave" : "Removed"} <StarAmount value={value} />. New balance:{" "}
            <StarAmount value={data.balance} />
          </>
        ),
      });
      setAmount("");
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
    setBusy(false);
  }

  return (
    <div className="card">
      <h2>Users</h2>
      <form className="search" onSubmit={find}>
        <input placeholder="@username or Telegram ID" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="button" disabled={busy || !query.trim()}>
          Find
        </button>
      </form>
      {user && (
        <>
          <div className="row-between found">
            <span className="truncate">
              <strong>{user.name ?? "User"}</strong>{" "}
              <span className="muted small">{user.username ? `@${user.username}` : user.telegramId}</span>
            </span>
            <StarAmount value={user.balance} />
          </div>
          <div className="admin-actions">
            <input
              inputMode="numeric"
              placeholder="Amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 7))}
            />
            <button className="button" disabled={busy} onClick={() => adjust(1)}>
              Give
            </button>
            <button className="button danger" disabled={busy} onClick={() => adjust(-1)}>
              Remove
            </button>
          </div>

          <p className="catalog-label">Channels ({channels.length})</p>
          {channels.length === 0 ? (
            <p className="muted small">No channels.</p>
          ) : (
            <ul className="list admin-list">
              {channels.map((c) => (
                <li key={c.chatId}>
                  <span className="title-row truncate">
                    {c.tier && <Badge tier={c.tier} size={18} />}
                    <span className="truncate">{c.title}</span>
                  </span>
                  <span className="muted small">
                    {!c.tier ? "No badge" : c.expiresAt ? `until ${fmtDate(c.expiresAt)}` : "permanent"}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <p className="catalog-label">Active subscriptions ({subs.length})</p>
          {subs.length === 0 ? (
            <p className="muted small">None.</p>
          ) : (
            <ul className="sub-list">
              {subs.map((s) => (
                <SubscriptionRow key={s.id} sub={s} onCancelled={() => load(String(user.telegramId))} />
              ))}
            </ul>
          )}
        </>
      )}
      {msg && <p className={msg.ok ? "success small" : "error small"}>{msg.text}</p>}
    </div>
  );
}

function SubscriptionAdmin() {
  const [query, setQuery] = useState("");
  const [sub, setSub] = useState<AdminSubscription | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function find(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const data = await call<{ subscription: AdminSubscription }>(
        `/api/admin/subscription?id=${encodeURIComponent(query.trim())}`,
      );
      setSub(data.subscription);
    } catch (err) {
      setSub(null);
      setMsg({ ok: false, text: (err as Error).message });
    }
    setBusy(false);
  }

  return (
    <div className="card">
      <h2>Find purchase</h2>
      <form className="search" onSubmit={find}>
        <input
          className="mono"
          placeholder="OV-XXXXXXXX"
          value={query}
          onChange={(e) => setQuery(e.target.value.toUpperCase())}
        />
        <button className="button" disabled={busy || !query.trim()}>
          Find
        </button>
      </form>
      {sub && (
        <ul className="sub-list">
          <SubscriptionRow
            sub={sub}
            onCancelled={() => {
              setSub(null);
              setMsg({ ok: true, text: `Subscription ${sub.id} cancelled.` });
            }}
          />
        </ul>
      )}
      {msg && <p className={msg.ok ? "success small" : "error small"}>{msg.text}</p>}
    </div>
  );
}

function ResetAll() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function reset() {
    const ok = await confirmAsync(
      "Reset ALL subscriptions? Every bought badge is removed and all subscription IDs are deleted. Badges you gave as admin stay. This can't be undone.",
    );
    if (!ok) return;
    setBusy(true);
    setMsg(null);
    try {
      const data = await call<{ channels: number }>("/api/admin/reset-subscriptions", {
        method: "POST",
        body: JSON.stringify({ confirm: "RESET" }),
      });
      setMsg({ ok: true, text: `Done. ${data.channels} channel${data.channels === 1 ? "" : "s"} lost a bought badge.` });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
    setBusy(false);
  }

  return (
    <div className="card danger-zone">
      <h2>Danger zone</h2>
      <p className="muted small">
        Removes every bought badge and deletes all subscription IDs. Badges you gave as admin are kept.
      </p>
      <button className="button danger block" disabled={busy} onClick={reset}>
        {busy ? "Resetting…" : "Reset all subscriptions"}
      </button>
      {msg && <p className={msg.ok ? "success small" : "error small"}>{msg.text}</p>}
    </div>
  );
}

function ChannelAdmin() {
  const [query, setQuery] = useState("");
  const [channel, setChannel] = useState<AdminChannel | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: ReactNode } | null>(null);
  const [busy, setBusy] = useState(false);

  async function find(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const data = await call<{ channel: AdminChannel }>(`/api/admin/channel?q=${encodeURIComponent(query)}`);
      setChannel(data.channel);
    } catch (err) {
      setChannel(null);
      setMsg({ ok: false, text: (err as Error).message });
    }
    setBusy(false);
  }

  async function setTier(tier: TierId | null) {
    if (!channel) return;
    setBusy(true);
    setMsg(null);
    try {
      const data = await call<{ channel: AdminChannel }>("/api/admin/channel", {
        method: "POST",
        body: JSON.stringify({ chatId: channel.chatId, tier }),
      });
      setChannel(data.channel);
      setMsg({ ok: true, text: tier ? `Gave ${getTier(tier)?.name} badge` : "Badge removed" });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
    setBusy(false);
  }

  return (
    <div className="card">
      <h2>Give or remove a badge</h2>
      <form className="search" onSubmit={find}>
        <input placeholder="@channel" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="button" disabled={busy || !query.trim()}>
          Find
        </button>
      </form>
      {channel && (
        <>
          <div className="row-between found">
            <span className="title-row">
              <strong className="truncate">{channel.title}</strong>
              {channel.tier && <Badge tier={channel.tier} size={20} />}
            </span>
            <span className="muted small">
              {channel.ownerUsername ? `owner @${channel.ownerUsername}` : "owner unknown"}
            </span>
          </div>
          <div className="tier-grid">
            {TIERS.map((tier) => (
              <button
                key={tier.id}
                className={channel.tier === tier.id ? "tier owned" : "tier"}
                disabled={busy || channel.tier === tier.id}
                onClick={() => setTier(tier.id)}
              >
                <Badge tier={tier.id} size={40} />
                <span className="tier-name">{tier.name}</span>
                <span className="small">{channel.tier === tier.id ? "Current" : "Give"}</span>
              </button>
            ))}
          </div>
          <div className="actions">
            <button className="button danger" disabled={busy || !channel.tier} onClick={() => setTier(null)}>
              Remove badge
            </button>
            <a className="button secondary" href={channel.pageUrl} target="_blank" rel="noreferrer">
              Open page
            </a>
          </div>
        </>
      )}
      {msg && <p className={msg.ok ? "success small" : "error small"}>{msg.text}</p>}
    </div>
  );
}

/** Admin panel (/admin): users, purchase IDs, badges, and resetting subscriptions. */
export function AdminPanel() {
  return (
    <div className="stack">
      <UserAdmin />
      <SubscriptionAdmin />
      <ChannelAdmin />
      <ResetAll />
    </div>
  );
}
