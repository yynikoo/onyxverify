import { LogoutButton } from "@/components/LogoutButton";
import { TelegramLogin } from "@/components/TelegramLogin";
import { getCurrentUser } from "@/lib/current-user";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export default async function HomePage() {
  const user = await getCurrentUser();
  const botUsername = env.telegramBotUsername;

  return (
    <main className="shell">
      <header className="brand">
        <span className="logo" aria-hidden>◆</span>
        <span>OnyxVerify</span>
      </header>

      {user ? (
        <section className="card">
          <div className="profile">
            {user.photo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="avatar" src={user.photo_url} alt="" width={64} height={64} />
            ) : (
              <div className="avatar placeholder" aria-hidden>
                {(user.first_name ?? user.username ?? "?").charAt(0).toUpperCase()}
              </div>
            )}
            <div>
              <h1>{[user.first_name, user.last_name].filter(Boolean).join(" ") || "Telegram user"}</h1>
              <p className="muted">{user.username ? `@${user.username}` : "No username set"}</p>
            </div>
          </div>

          <dl className="details">
            <div>
              <dt>Verification</dt>
              <dd>
                <span className={user.is_verified ? "badge ok" : "badge pending"}>
                  {user.is_verified ? "Verified" : "Not verified"}
                </span>
                {user.is_verified && user.verified_at && (
                  <span className="muted"> since {formatDate(user.verified_at)}</span>
                )}
              </dd>
            </div>
            <div>
              <dt>Telegram ID</dt>
              <dd className="mono">{user.telegram_id}</dd>
            </div>
            <div>
              <dt>Member since</dt>
              <dd>{formatDate(user.created_at)}</dd>
            </div>
          </dl>

          <div className="actions">
            <a className="button" href={`https://t.me/${botUsername}`}>
              Open @{botUsername}
            </a>
            <LogoutButton />
          </div>
        </section>
      ) : (
        <section className="card">
          <h1>Sign in with Telegram</h1>
          <p className="muted">
            Log in with your Telegram account to see your profile and verification status from @{botUsername}.
          </p>
          <TelegramLogin botUsername={botUsername} />
        </section>
      )}
    </main>
  );
}
