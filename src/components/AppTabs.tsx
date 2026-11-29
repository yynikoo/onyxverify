"use client";

import { useEffect, useState, type ReactNode } from "react";

const TABS = [
  { id: "channels", label: "Channels" },
  { id: "balance", label: "Balance" },
  { id: "account", label: "Account" },
] as const;

export type TabId = (typeof TABS)[number]["id"];

function tabFromHash(): TabId | null {
  const hash = window.location.hash.replace("#", "");
  return TABS.some((t) => t.id === hash) ? (hash as TabId) : null;
}

/** Top tab bar. The selected tab is kept in the URL hash so reloads stay on it. */
export function AppTabs({ panels }: { panels: Record<TabId, ReactNode> }) {
  const [active, setActive] = useState<TabId>("channels");

  useEffect(() => {
    const fromHash = tabFromHash();
    if (fromHash) setActive(fromHash);
  }, []);

  function select(id: TabId) {
    if (id === active) return;
    window.Telegram?.WebApp?.HapticFeedback?.selectionChanged();
    setActive(id);
    history.replaceState(null, "", `#${id}`);
  }

  return (
    <>
      <nav className="tabs" role="tablist" aria-label="Sections">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={active === tab.id}
            aria-controls={`panel-${tab.id}`}
            className={active === tab.id ? "tab active" : "tab"}
            onClick={() => select(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>
      {TABS.map((tab) => (
        <section
          key={tab.id}
          role="tabpanel"
          id={`panel-${tab.id}`}
          aria-labelledby={`tab-${tab.id}`}
          hidden={active !== tab.id}
          className="panel"
        >
          {panels[tab.id]}
        </section>
      ))}
    </>
  );
}
