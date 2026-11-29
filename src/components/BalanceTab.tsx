"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { StarAmount } from "./StarIcon";

interface Props {
  balance: number;
  presets: readonly number[];
  min: number;
  max: number;
  history: { id: string; amount: number; paidAt: string | null }[];
}

type Status = { kind: "idle" } | { kind: "busy"; text: string } | { kind: "ok" | "error"; text: string };

async function fetchBalance(): Promise<number | null> {
  const res = await fetch("/api/me", { credentials: "include", cache: "no-store" });
  if (!res.ok) return null;
  return (await res.json()).balanceStars ?? null;
}

/** The bot credits the balance from Telegram's payment update, so poll briefly until it lands. */
async function waitForBalanceAbove(previous: number, tries = 10): Promise<number | null> {
  for (let i = 0; i < tries; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const balance = await fetchBalance();
    if (balance !== null && balance > previous) return balance;
  }
  return null;
}

export function BalanceTab({ balance: initialBalance, presets, min, max, history }: Props) {
  const router = useRouter();
  const [balance, setBalance] = useState(initialBalance);
  // Keep in sync when the server re-renders (e.g. after buying a badge in the Channels tab).
  useEffect(() => setBalance(initialBalance), [initialBalance]);
  const [amount, setAmount] = useState<number>(presets[1] ?? presets[0]);
  const [custom, setCustom] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  const chosen = custom ? Number(custom) : amount;
  const validAmount = Number.isInteger(chosen) && chosen >= min && chosen <= max;

  async function topUp() {
    if (!validAmount) return;
    setStatus({ kind: "busy", text: "Creating invoice…" });
    const res = await fetch("/api/payments/invoice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ amount: chosen }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.invoiceLink) {
      setStatus({ kind: "error", text: data.error ?? "Could not create invoice" });
      return;
    }

    const webApp = window.Telegram?.WebApp;
    if (!webApp?.openInvoice) {
      // Outside Telegram: the invoice link opens the payment in the Telegram app.
      window.open(data.invoiceLink, "_blank");
      setStatus({ kind: "ok", text: "Finish the payment in Telegram, then come back here." });
      return;
    }

    setStatus({ kind: "busy", text: "Waiting for payment…" });
    webApp.openInvoice(data.invoiceLink, async (result) => {
      if (result === "paid") {
        webApp.HapticFeedback?.notificationOccurred("success");
        setStatus({ kind: "busy", text: "Payment received, updating balance…" });
        const updated = await waitForBalanceAbove(balance);
        if (updated !== null) setBalance(updated);
        setStatus({ kind: "ok", text: `Added ${chosen} Stars` });
        router.refresh();
      } else if (result === "cancelled") {
        setStatus({ kind: "idle" });
      } else if (result === "pending") {
        setStatus({ kind: "ok", text: "Payment is processing. Your balance will update shortly." });
      } else {
        webApp.HapticFeedback?.notificationOccurred("error");
        setStatus({ kind: "error", text: "Payment failed. You were not charged." });
      }
    });
  }

  return (
    <div className="stack">
      <div className="card balance-card">
        <p className="muted small">Your balance</p>
        <p className="balance">
          <StarAmount value={balance} />
        </p>
      </div>

      <div className="card">
        <h2>Top up with Stars</h2>
        <div className="chips">
          {presets.map((p) => (
            <button
              key={p}
              className={!custom && amount === p ? "chip active" : "chip"}
              onClick={() => {
                setCustom("");
                setAmount(p);
              }}
            >
              <StarAmount value={p} />
            </button>
          ))}
        </div>
        <label className="field">
          <span className="muted small">Or enter an amount</span>
          <input
            inputMode="numeric"
            pattern="[0-9]*"
            placeholder={`${min}–${max}`}
            value={custom}
            onChange={(e) => setCustom(e.target.value.replace(/\D/g, "").slice(0, 6))}
          />
        </label>
        <button className="button block" disabled={!validAmount || status.kind === "busy"} onClick={topUp}>
          {status.kind === "busy" ? (
            status.text
          ) : validAmount ? (
            <>
              Top up <StarAmount value={chosen} />
            </>
          ) : (
            `Enter ${min}–${max}`
          )}
        </button>
        {status.kind === "ok" && <p className="success small">{status.text}</p>}
        {status.kind === "error" && <p className="error small">{status.text}</p>}
      </div>

      {history.length > 0 && (
        <div className="card">
          <h2>Recent top-ups</h2>
          <ul className="list">
            {history.map((h) => (
              <li key={h.id}>
                <span>
                  +<StarAmount value={h.amount} />
                </span>
                <span className="muted small">
                  {h.paidAt ? new Date(h.paidAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
