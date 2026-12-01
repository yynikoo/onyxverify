import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ShopView } from "@/components/ShopView";
import { channelPageUrl, getChannelBySlug } from "@/lib/channels";
import { getCurrentUser } from "@/lib/current-user";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Shop · OnyxVerify" };

/** /shop/<chat id>: buy or renew a verification badge for one of your channels. */
export default async function ShopPage({ params }: { params: Promise<{ chatId: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  const { chatId } = await params;
  if (!/^-?\d+$/.test(chatId)) notFound();
  const channel = await getChannelBySlug(chatId);
  // Only the channel's owner can open its shop.
  if (!channel || channel.owner_telegram_id !== user.telegram_id) notFound();

  return (
    <main className="shell">
      <ShopView
        balance={user.balance_stars ?? 0}
        channel={{
          chatId: channel.chat_id,
          title: channel.title,
          username: channel.username,
          tier: channel.tier,
          expiresAt: channel.tier ? channel.tier_expires_at : null,
          pageUrl: channelPageUrl(channel),
        }}
      />
    </main>
  );
}
