import { after } from "next/server";

/**
 * Run work after the webhook has answered Telegram (Vercel keeps the function alive for it).
 * Outside a Next.js request (the long-polling script) it just runs in the background.
 */
export function runInBackground(task: () => Promise<unknown>): void {
  const safe = () =>
    task().catch((err) => {
      console.error("[bot] background task failed", err);
    });
  try {
    after(safe);
  } catch {
    void safe();
  }
}
