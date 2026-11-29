"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Inside Telegram, the Mini App's cookies are shared between Telegram accounts on the same device.
 * If the account opening the app isn't the one in the session cookie, log in again with the
 * current account's signed initData (verified on the server) and hide the old account meanwhile.
 */
export function SessionSync({ currentTelegramId }: { currentTelegramId: number }) {
  const router = useRouter();
  const [state, setState] = useState<"ok" | "switching" | "error">("ok");

  useEffect(() => {
    const webApp = window.Telegram?.WebApp;
    const telegramUserId = webApp?.initDataUnsafe?.user?.id;
    if (!webApp?.initData || !telegramUserId) return;
    if (telegramUserId === currentTelegramId) {
      setState("ok"); // also clears the overlay once the refreshed page shows the right account
      return;
    }

    setState("switching");
    fetch("/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ type: "webapp", initData: webApp.initData }),
    })
      .then((res) => {
        if (!res.ok) throw new Error();
        router.refresh();
      })
      .catch(async () => {
        // Don't leave the other account visible if re-login fails.
        await fetch("/api/auth/logout", { method: "POST", credentials: "include" }).catch(() => {});
        setState("error");
        router.refresh();
      });
  }, [currentTelegramId, router]);

  if (state === "ok") return null;
  return (
    <div className="switch-overlay" role="status">
      <p className="muted">{state === "switching" ? "Switching account…" : "Couldn't switch account. Reopen the app."}</p>
    </div>
  );
}
