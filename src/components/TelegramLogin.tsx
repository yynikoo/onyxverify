"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Telegram's signed launch data. Waits briefly in case telegram-web-app.js hasn't run yet,
 * and falls back to the tgWebAppData parameter Telegram puts in the URL.
 */
async function getInitData(): Promise<string> {
  for (let i = 0; i < 15; i++) {
    const fromSdk = window.Telegram?.WebApp?.initData;
    if (fromSdk) return fromSdk;
    const fromHash = new URLSearchParams(window.location.hash.slice(1)).get("tgWebAppData");
    if (fromHash) return fromHash;
    await sleep(100);
  }
  return "";
}

class LoginError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
  }
}

async function loginOnce(body: unknown): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch("/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const message: string = data.error ?? `Login failed (${res.status})`;
      if (/expired/i.test(message)) {
        throw new LoginError("This app window is too old. Close it and open the app again from the bot.", false);
      }
      // 5xx and rate limits are worth retrying; a bad signature is not.
      throw new LoginError(message, res.status >= 500 || res.status === 429);
    }
  } catch (err) {
    if (err instanceof LoginError) throw err;
    throw new LoginError("Network problem while signing in.", true);
  } finally {
    clearTimeout(timer);
  }
}

/** Log in (retrying temporary failures), then confirm the session cookie was actually kept. */
async function login(body: unknown): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await loginOnce(body);
      break;
    } catch (err) {
      if (!(err instanceof LoginError) || !err.retryable || attempt >= 3) throw err;
      await sleep(attempt * 1000);
    }
  }
  const me = await fetch("/api/me", { credentials: "include", cache: "no-store" });
  if (me.status === 401) {
    throw new LoginError(
      "Your browser blocked the login cookie. Open the app in the Telegram mobile or desktop app, or allow cookies for this site.",
      false,
    );
  }
}

/**
 * Logs in two ways:
 *  1. Inside Telegram (Mini App): sends the signed initData automatically.
 *  2. In a normal browser: renders the Telegram Login Widget.
 */
export function TelegramLogin({ botUsername }: { botUsername: string }) {
  const router = useRouter();
  const widgetRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"checking" | "idle" | "loading" | "error">("checking");
  const [error, setError] = useState<string | null>(null);
  const [initData, setInitData] = useState<string>("");

  const run = useCallback(
    async (body: unknown) => {
      setStatus("loading");
      setError(null);
      try {
        await login(body);
        router.refresh();
      } catch (err) {
        setStatus("error");
        setError((err as Error).message);
      }
    },
    [router],
  );

  // Inside Telegram: log in automatically.
  useEffect(() => {
    let cancelled = false;
    getInitData().then((data) => {
      if (cancelled) return;
      setInitData(data);
      if (data) {
        window.Telegram?.WebApp?.ready();
        run({ type: "webapp", initData: data });
      } else {
        setStatus("idle");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [run]);

  // Normal browser: show the Login Widget.
  const showWidget = status !== "checking" && !initData;
  useEffect(() => {
    if (!showWidget || !widgetRef.current) return;
    window.onTelegramAuth = (user) => run({ type: "widget", data: user });
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.async = true;
    script.setAttribute("data-telegram-login", botUsername);
    script.setAttribute("data-size", "large");
    script.setAttribute("data-radius", "10");
    script.setAttribute("data-request-access", "write");
    script.setAttribute("data-onauth", "onTelegramAuth(user)");
    const container = widgetRef.current;
    container.innerHTML = "";
    container.appendChild(script);
    return () => {
      container.innerHTML = "";
      delete window.onTelegramAuth;
    };
  }, [botUsername, showWidget, run]);

  return (
    <div className="login">
      {(status === "checking" || status === "loading") && <p className="muted">Signing you in…</p>}
      {status === "error" && (
        <>
          <p className="error small">{error}</p>
          {initData && (
            <button className="button" onClick={() => run({ type: "webapp", initData })}>
              Try again
            </button>
          )}
        </>
      )}
      {showWidget && <div ref={widgetRef} />}
    </div>
  );
}
