"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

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
  // Bumped on every switch so the indicator's stretch animation replays (alternating keyframes).
  const [moves, setMoves] = useState(0);
  const activeIndex = tabs.findIndex((t) => t.id === active);

  useEffect(() => {
    const fromHash = (animate: boolean) => {
      const raw = window.location.hash.replace("#", "");
      const hash = HASH_ALIASES[raw] ?? raw;
      if (!all.includes(hash)) return;
      setActive(hash);
      if (animate) {
        setMoves((m) => m + 1);
        window.scrollTo({ top: 0 });
      }
    };
    fromHash(false);
    // In-page links like <a href="#account"> switch pages too.
    const onHash = () => fromHash(true);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function select(id: string) {
    if (id === active) return;
    window.Telegram?.WebApp?.HapticFeedback?.selectionChanged();
    setActive(id);
    setMoves((m) => m + 1);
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

      {/* Liquid glass distortion: gently warps what's behind the bar (used via backdrop-filter). */}
      <svg className="glass-defs" width="0" height="0" aria-hidden focusable="false">
        <filter id="liquid-glass" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.008 0.02" numOctaves="2" seed="7" result="noise" />
          <feGaussianBlur in="noise" stdDeviation="2.5" result="soft" />
          <feDisplacementMap in="SourceGraphic" in2="soft" scale="14" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>

      <nav className="glass-nav" aria-label="Sections">
        <div
          className="glass glass-pill"
          role="tablist"
          style={{ "--n": tabs.length, "--i": Math.max(activeIndex, 0) } as CSSProperties}
        >
          {/* Glass bubble that slides to the selected button. */}
          <span
            aria-hidden
            className={activeIndex < 0 ? "glass-indicator hidden" : "glass-indicator"}
            style={{ animationName: moves === 0 ? "none" : moves % 2 ? "glass-stretch-a" : "glass-stretch-b" }}
          />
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
