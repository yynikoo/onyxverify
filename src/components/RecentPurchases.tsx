"use client";

import { useState, type CSSProperties } from "react";
import { Badge } from "./Badge";
import { AdIcon } from "./NavIcons";
import { StarAmount, StarIcon } from "./StarIcon";
import type { PurchaseItem } from "@/lib/purchases";
import { getTier } from "@/lib/tiers";

const STATUS_LABEL: Record<PurchaseItem["status"], string> = {
  active: "Active",
  queued: "Queued",
  ended: "Ended",
  posting: "Posting",
  posted: "Posted",
  added: "Added",
};

function Code({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="sub-id mono purchase-code"
      title="Copy code"
      onClick={async () => {
        await navigator.clipboard.writeText(code).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1200);
      }}
    >
      {copied ? "Copied" : code}
    </button>
  );
}

/** Profile list of badge purchases, ads and top-ups with their codes. */
export function RecentPurchases({ items }: { items: PurchaseItem[] }) {
  return (
    <div className="card">
      <h2>Recent purchases</h2>
      {items.length === 0 ? (
        <p className="muted small">Nothing yet. Badges, ads and top-ups you buy show up here with their codes.</p>
      ) : (
        <ul className="purchase-list">
          {items.map((p) => {
            const color = p.tier ? getTier(p.tier)?.color : undefined;
            return (
              <li key={`${p.kind}-${p.code}-${p.date}`} className="purchase">
                <span className={`purchase-icon ${p.kind}`} aria-hidden>
                  {p.kind === "badge" && p.tier ? (
                    <Badge tier={p.tier} size={26} />
                  ) : p.kind === "ad" ? (
                    <AdIcon />
                  ) : (
                    <StarIcon size={22} />
                  )}
                </span>
                <span className="purchase-body">
                  <span className="purchase-top">
                    <strong className="truncate">{p.title}</strong>
                    <span
                      className={`purchase-status ${p.status}`}
                      style={color ? ({ "--tier": color } as CSSProperties) : undefined}
                    >
                      {STATUS_LABEL[p.status]}
                    </span>
                  </span>
                  <span className="muted small truncate">{p.detail}</span>
                  <span className="purchase-meta">
                    <Code code={p.code} />
                    <span className="muted small">
                      {new Date(p.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                    </span>
                  </span>
                </span>
                <span className="purchase-amount">
                  <span className={p.amount > 0 ? "plus" : "minus"}>
                    {p.amount > 0 ? "+" : "−"}
                    <StarAmount value={Math.abs(p.amount)} />
                  </span>
                  {p.refunded > 0 && (
                    <span className="muted small">
                      +<StarAmount value={p.refunded} /> back
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
