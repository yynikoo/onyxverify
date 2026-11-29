"use client";

import { useEffect } from "react";

/** Tell Telegram the Mini App is ready and open it at full height. No-op in a normal browser. */
export function TelegramInit() {
  useEffect(() => {
    const webApp = window.Telegram?.WebApp;
    if (!webApp?.initData) return;
    webApp.ready();
    webApp.expand();
    document.documentElement.dataset.telegram = "true";
  }, []);
  return null;
}
