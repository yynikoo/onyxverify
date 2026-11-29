"use client";

import { useEffect, useState, type ReactNode } from "react";

export interface TabDef {
  id: string;
  label: string;
  content: ReactNode;
}

/** Top tab bar. The selected tab is kept in the URL hash so reloads stay on it. */
export function AppTabs({ tabs }: { tabs: TabDef[] }) {
  const [active, setActive] = useState(tabs[0]?.id);

  useEffect(() => {
    const hash = window.location.hash.replace("#", "");
    if (tabs.some((t) => t.id === hash)) setActive(hash);
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function select(id: string) {
    if (id === active) return;
    window.Telegram?.WebApp?.HapticFeedback?.selectionChanged();
    setActive(id);
    history.replaceState(null, "", `#${id}`);
  }

  return (
    <>
      <nav
        className="tabs"
        role="tablist"
        aria-label="Sections"
        style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}
      >
        {tabs.map((tab) => (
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
      {tabs.map((tab) => (
        <section
          key={tab.id}
          role="tabpanel"
          id={`panel-${tab.id}`}
          aria-labelledby={`tab-${tab.id}`}
          hidden={active !== tab.id}
          className="panel"
        >
          {tab.content}
        </section>
      ))}
    </>
  );
}
