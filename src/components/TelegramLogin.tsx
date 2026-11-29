"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

interface TelegramWebApp {
  initData: string;
  ready: () => void;
  expand: () => void;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
    onTelegramAuth?: (user: Record<string, unknown>) => void;
  }
}

async function login(body: unknown): Promise<void> {
  const res = await fetch("/api/auth/telegram", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error ?? `Login failed (${res.status})`);
  }
}

/**
 * Logs in two ways:
 *  1. Inside Telegram (Mini App): sends Telegram.WebApp.initData automatically.
 *  2. In a normal browser: renders the Telegram Login Widget.
 */
export function TelegramLogin({ botUsername }: { botUsername: string }) {
  const router = useRouter();
  const widgetRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [inTelegram, setInTelegram] = useState(false);

  // Mini App auto-login.
  useEffect(() => {
    const initData = window.Telegram?.WebApp?.initData;
    if (!initData) return;
    setInTelegram(true);
    window.Telegram?.WebApp?.ready();
    setStatus("loading");
    login({ type: "webapp", initData })
      .then(() => router.refresh())
      .catch((err: Error) => {
        setStatus("error");
        setError(err.message);
      });
  }, [router]);

  // Login Widget for regular browsers.
  useEffect(() => {
    if (inTelegram || !widgetRef.current) return;
    window.onTelegramAuth = (user) => {
      setStatus("loading");
      login({ type: "widget", data: user })
        .then(() => router.refresh())
        .catch((err: Error) => {
          setStatus("error");
          setError(err.message);
        });
    };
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
  }, [botUsername, inTelegram, router]);

  return (
    <div className="login">
      {status === "loading" && <p className="muted">Signing you in…</p>}
      {status === "error" && <p className="error">{error}</p>}
      {!inTelegram && <div ref={widgetRef} />}
    </div>
  );
}
