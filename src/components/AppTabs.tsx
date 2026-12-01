"use client";

import { useEffect, useState, type ReactNode } from "react";

export interface TabDef {
  id: string;
  label: string;
  /** Icon for the bottom bar. Ignored for the profile tab, which shows the avatar. */
  icon?: ReactNode;
  content: ReactNode;
}

export interface ProfileTab {
  id: string;
  label: string;
  photoUrl: string | null;
  initial: string;
  content: ReactNode;
}

/** Old hash names still land on the right page. */
const HASH_ALIASES: Record<string, string> = { channels: "buy", balance: "account", admin: "account" };

/**
 * Pages switched by a floating "liquid glass" bottom bar: icon buttons in a glass pill, and the
 * user's avatar in its own glass circle on the right. The selected page is kept in the URL hash.
 */
export function AppTabs({ tabs, profile }: { tabs: TabDef[]; profile: ProfileTab }) {
  const all = [...tabs.map((t) => t.id), profile.id];
  const [active, setActive] = useState(tabs[0]?.id ?? profile.id);

  useEffect(() => {
    const raw = window.location.hash.replace("#", "");
    const hash = HASH_ALIASES[raw] ?? raw;
    if (all.includes(hash)) setActive(hash);
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function select(id: string) {
    if (id === active) return;
    window.Telegram?.WebApp?.HapticFeedback?.selectionChanged();
    setActive(id);
    history.replaceState(null, "", `#${id}`);
    window.scrollTo({ top: 0 });
  }

  const panels = [...tabs, profile];

  return (
    <>
      {panels.map((tab) => (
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

      <nav className="glass-nav" aria-label="Sections">
        <div className="glass glass-pill" role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={active === tab.id}
              aria-controls={`panel-${tab.id}`}
              aria-label={tab.label}
              title={tab.label}
              className={active === tab.id ? "glass-item active" : "glass-item"}
              onClick={() => select(tab.id)}
            >
              {tab.icon}
            </button>
          ))}
        </div>
        <button
          role="tab"
          id={`tab-${profile.id}`}
          aria-selected={active === profile.id}
          aria-controls={`panel-${profile.id}`}
          aria-label={profile.label}
          title={profile.label}
          className={active === profile.id ? "glass glass-avatar active" : "glass glass-avatar"}
          onClick={() => select(profile.id)}
        >
          {profile.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profile.photoUrl} alt="" width={40} height={40} />
          ) : (
            <span aria-hidden>{profile.initial}</span>
          )}
        </button>
      </nav>
    </>
  );
}
