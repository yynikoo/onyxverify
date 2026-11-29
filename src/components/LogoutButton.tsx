"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="button secondary"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
        router.refresh();
        setBusy(false);
      }}
    >
      {busy ? "Signing out…" : "Sign out"}
    </button>
  );
}
