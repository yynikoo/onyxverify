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
  const [amount, setAmount] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: ReactNode } | null>(null);
  const [busy, setBusy] = useState(false);

  async function find(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const data = await call<{ user: AdminUser }>(`/api/admin/user?q=${encodeURIComponent(query)}`);
      setUser(data.user);
    } catch (err) {
      setUser(null);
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
      <h2>Give or remove Stars</h2>
      <form className="search" onSubmit={find}>
        <input placeholder="@username" value={query} onChange={(e) => setQuery(e.target.value)} />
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
        </>
      )}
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

export function AdminTab() {
  return (
    <div className="stack">
      <UserAdmin />
      <ChannelAdmin />
    </div>
  );
}
