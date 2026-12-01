"use client";

import { useEffect } from "react";

const SAFE_AREA_EVENTS = ["safeAreaChanged", "contentSafeAreaChanged", "fullscreenChanged", "viewportChanged"];

/**
 * Tell Telegram the Mini App is ready, open it at full height, and keep --safe-top /
 * --safe-bottom in sync with the space Telegram's own controls (close button, etc.) cover.
 * No-op in a normal browser.
 */
export function TelegramInit() {
  useEffect(() => {
    const webApp = window.Telegram?.WebApp;
    if (!webApp?.initData) return;
    webApp.ready();
    webApp.expand();
    // Full screen on phones (Telegram 8.0+). Desktop stays windowed rather than taking over the screen.
    const isPhone = webApp.platform === "ios" || webApp.platform === "android";
    if (isPhone && !webApp.isFullscreen && webApp.isVersionAtLeast?.("8.0")) {
      try {
        webApp.requestFullscreen?.();
      } catch {
        // Older clients: stay expanded.
      }
    }
    const root = document.documentElement;
    root.dataset.telegram = "true";

    const update = () => {
      const top = (webApp.safeAreaInset?.top ?? 0) + (webApp.contentSafeAreaInset?.top ?? 0);
      const bottom = (webApp.safeAreaInset?.bottom ?? 0) + (webApp.contentSafeAreaInset?.bottom ?? 0);
      // Full screen but an older client that reports no insets: leave room for the close button.
      const safeTop = webApp.isFullscreen && top === 0 ? 56 : top;
      root.style.setProperty("--safe-top", `${safeTop}px`);
      root.style.setProperty("--safe-bottom", `${bottom}px`);
    };
    update();
    SAFE_AREA_EVENTS.forEach((e) => webApp.onEvent?.(e, update));
    return () => SAFE_AREA_EVENTS.forEach((e) => webApp.offEvent?.(e, update));
  }, []);
  return null;
}
