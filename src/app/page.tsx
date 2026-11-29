import { AppTabs } from "@/components/AppTabs";
import { BalanceTab } from "@/components/BalanceTab";
import { LogoutButton } from "@/components/LogoutButton";
import { TelegramLogin } from "@/components/TelegramLogin";
import { channelLink, listChannels, type Channel } from "@/lib/channels";
import { getCurrentUser } from "@/lib/current-user";
import { env } from "@/lib/env";
import { listRecentPayments, tryReconcile, MAX_TOP_UP, MIN_TOP_UP, TOP_UP_PRESETS, type StarPayment } from "@/lib/payments";
import type { UserRecord } from "@/lib/users";

export const dynamic = "force-dynamic";

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** Load optional data without letting a missing table break the whole page. */
async function safe<T>(load: () => Promise<T>, fallback: T): Promise<{ data: T; error?: string }> {
  try {
    return { data: await load() };
  } catch (err) {
    console.error(err);
    return { data: fallback, error: err instanceof Error ? err.message : String(err) };
  }
}

function ChannelsPanel({ channels, error }: { channels: Channel[]; error?: string }) {
  if (error) return <p className="error small">Channels are unavailable: {error}</p>;
  if (channels.length === 0) {
    return (
      <div className="card empty">
        <p className="muted">No channels yet.</p>
      </div>
    );
  }
  return (
    <ul className="stack">
      {channels.map((channel) => {
        const link = channelLink(channel);
        const body = (
          <>
            <div className="channel-avatar" aria-hidden>
              {channel.title.charAt(0).toUpperCase()}
            </div>
            <div className="channel-text">
              <strong>{channel.title}</strong>
              {channel.username && <span className="muted small">@{channel.username.replace(/^@/, "")}</span>}
              {channel.description && <span className="muted small">{channel.description}</span>}
            </div>
            {link && <span className="chevron" aria-hidden>›</span>}
          </>
        );
        return (
          <li key={channel.id}>
            {link ? (
              <a className="card channel" href={link} target="_blank" rel="noreferrer">
                {body}
              </a>
            ) : (
              <div className="card channel">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function AccountPanel({ user, botUsername }: { user: UserRecord; botUsername: string }) {
  return (
    <div className="card">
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
          <dt>Balance</dt>
          <dd>{(user.balance_stars ?? 0).toLocaleString("en-US")} ⭐</dd>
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
    </div>
  );
}

export default async function HomePage() {
  let user = await getCurrentUser();
  if (user) {
    // Credit any paid top-ups the bot missed, then re-read the balance.
    await tryReconcile(user.telegram_id);
    user = (await getCurrentUser()) ?? user;
  }
  const botUsername = env.telegramBotUsername;

  if (!user) {
    return (
      <main className="shell">
        <section className="card">
          <h1>Sign in with Telegram</h1>
          <p className="muted">
            Log in with your Telegram account to see your profile and verification status from @{botUsername}.
          </p>
          <TelegramLogin botUsername={botUsername} />
        </section>
      </main>
    );
  }

  const [channels, payments] = await Promise.all([
    safe(listChannels, [] as Channel[]),
    safe(() => listRecentPayments(user.telegram_id), [] as StarPayment[]),
  ]);

  return (
    <main className="shell">
      <AppTabs
        panels={{
          channels: <ChannelsPanel channels={channels.data} error={channels.error} />,
          balance: (
            <BalanceTab
              balance={user.balance_stars ?? 0}
              presets={TOP_UP_PRESETS}
              min={MIN_TOP_UP}
              max={MAX_TOP_UP}
              history={payments.data.map((p) => ({ id: p.id, amount: p.amount, paidAt: p.paid_at }))}
            />
          ),
          account: <AccountPanel user={user} botUsername={botUsername} />,
        }}
      />
    </main>
  );
}
