"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Shows Telegram's own back button (inside the Mini App) and sends it to `href`. */
export function BackButton({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => {
    const back = window.Telegram?.WebApp?.BackButton;
    if (!window.Telegram?.WebApp?.initData || !back) return;
    const go = () => router.push(href);
    back.show();
    back.onClick(go);
    return () => {
      back.offClick(go);
      back.hide();
    };
  }, [router, href]);
  return null;
}
