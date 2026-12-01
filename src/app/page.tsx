import { after } from "next/server";
import { ensureBotSynced } from "@/bot/ensure";
import Link from "next/link";
import { AdsTab } from "@/components/AdsTab";
import {
  AD_OWNER_REWARD,
  AD_PRICE_PER_CHANNEL,
  countAvailableAdChannels,
  getAdEarnings,
  listCampaigns,
  type AdCampaign,
} from "@/lib/ads";
import { AppTabs, type ProfileTab, type TabDef } from "@/components/AppTabs";
import { InfoPanel } from "@/components/InfoPanel";
import { AdIcon, CartIcon, InfoIcon } from "@/components/NavIcons";
import { BalanceTab } from "@/components/BalanceTab";
import { ChannelsTab, type ChannelView } from "@/components/ChannelsTab";
import { LogoutButton } from "@/components/LogoutButton";
import { PromoBanner } from "@/components/PromoBanner";
import { SessionSync } from "@/components/SessionSync";
import { StarAmount } from "@/components/StarIcon";
import { TelegramLogin } from "@/components/TelegramLogin";
import { isAdmin } from "@/lib/admin";
import { channelPageUrl, listOwnedChannels, type OwnedChannel } from "@/lib/channels";
import { getCurrentUser } from "@/lib/current-user";
import { env } from "@/lib/env";
import { tryReconcile, MAX_TOP_UP, MIN_TOP_UP, TOP_UP_PRESETS } from "@/lib/payments";
import { listRecentPurchases, type PurchaseItem } from "@/lib/purchases";
import { RecentPurchases } from "@/components/RecentPurchases";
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

function toView(channel: OwnedChannel): ChannelView {
  return {
    chatId: channel.chat_id,
    title: channel.title,
    username: channel.username,
    tier: channel.tier,
    expiresAt: channel.tier ? channel.tier_expires_at : null,
    pageUrl: channelPageUrl(channel),
    botActive: channel.bot_status === "administrator",
  };
}

function AccountPanel({ user, botUsername, admin }: { user: UserRecord; botUsername: string; admin: boolean }) {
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
          <p className="muted">
            {user.username ? `@${user.username}` : "No username set"}
            {admin && " · Admin"}
          </p>
        </div>
      </div>

      <dl className="details">
        <div>
          <dt>Balance</dt>
          <dd>
            <StarAmount value={user.balance_stars ?? 0} />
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
    </div>
  );
}

export default async function HomePage() {
  after(ensureBotSynced); // after the page is sent, so it never slows loading or login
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
            Log in with your Telegram account to verify your channels with @{botUsername}.
          </p>
          <TelegramLogin botUsername={botUsername} />
        </section>
      </main>
    );
  }

  const admin = isAdmin(user);
  const balance = user.balance_stars ?? 0;
  const [channels, purchases, adsAvailable, adEarnings, campaigns] = await Promise.all([
    safe(() => listOwnedChannels(user.telegram_id), [] as OwnedChannel[]),
    safe(() => listRecentPurchases(user.telegram_id), [] as PurchaseItem[]),
    safe(() => countAvailableAdChannels(user.telegram_id), 0),
    safe(() => getAdEarnings(user.telegram_id), { total: 0, perChannel: {} as Record<number, number> }),
    safe(() => listCampaigns(user.telegram_id), [] as AdCampaign[]),
  ]);

  const tabs: TabDef[] = [
    {
      id: "buy",
      label: "Buy",
      icon: <CartIcon />,
      content: channels.error ? (
        <p className="error small">Channels are unavailable: {channels.error}</p>
      ) : (
        <div className="stack">
          <PromoBanner />
          <ChannelsTab channels={channels.data.map(toView)} botUsername={botUsername} />
        </div>
      ),
    },
    {
      id: "ads",
      label: "Ads",
      icon: <AdIcon />,
      content: (
        <AdsTab
          available={adsAvailable.data}
          pricePerChannel={AD_PRICE_PER_CHANNEL}
          ownerReward={AD_OWNER_REWARD}
          earnings={adEarnings.data.total}
          botUsername={botUsername}
          channels={channels.data.map((c) => ({
            chatId: c.chat_id,
            title: c.title,
            username: c.username,
            adsEnabled: c.ads_enabled,
            canPost: c.can_post,
            adsPosted: adEarnings.data.perChannel[c.chat_id] ?? 0,
          }))}
          campaigns={campaigns.data.map((c) => ({
            id: c.id,
            preview: c.preview,
            requested: c.channels_requested,
            delivered: c.channels_delivered,
            cost: c.total_cost,
            refunded: c.refunded,
            done: c.status === "done",
            createdAt: c.created_at,
          }))}
        />
      ),
    },
    { id: "info", label: "Info", icon: <InfoIcon />, content: <InfoPanel botUsername={botUsername} /> },
  ];

  // Avatar button: profile, balance and (for admins) admin tools on one page.
  const profile: ProfileTab = {
    id: "account",
    label: "Profile",
    photoUrl: user.photo_url,
    initial: (user.first_name ?? user.username ?? "?").charAt(0).toUpperCase(),
    content: (
      <div className="stack">
        <AccountPanel user={user} botUsername={botUsername} admin={admin} />
        {admin && (
          <Link className="admin-entry" href="/admin">
            <span className="admin-entry-icon" aria-hidden>
              <svg width="20" height="20" viewBox="0 0 24 24">
                <path
                  d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span className="row-text">
              <strong>Admin panel</strong>
              <span className="muted small">Users, purchase IDs, badges, subscriptions</span>
            </span>
            <span className="chevron" aria-hidden>
              ›
            </span>
          </Link>
        )}
        <BalanceTab
          balance={balance}
          presets={TOP_UP_PRESETS}
          min={MIN_TOP_UP}
          max={MAX_TOP_UP}
          history={[]}
        />
        {purchases.error ? (
          <p className="error small">Purchases are unavailable: {purchases.error}</p>
        ) : (
          <RecentPurchases items={purchases.data} />
        )}
      </div>
    ),
  };

  return (
    <main className="shell">
      <SessionSync currentTelegramId={user.telegram_id} />
      <AppTabs tabs={tabs} profile={profile} />
    </main>
  );
}
