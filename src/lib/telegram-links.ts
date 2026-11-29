/**
 * Admin rights requested when adding the bot to a channel: post (for ads) and delete messages
 * (its own and other people's). Telegram pre-selects these on the "add admin" screen.
 */
export const CHANNEL_ADMIN_RIGHTS = ["post_messages", "delete_messages"] as const;

/** Opens Telegram's "add bot to a channel as admin" flow. Safe for client and server code. */
export function addBotToChannelUrl(botUsername: string): string {
  return `https://t.me/${botUsername}?startchannel&admin=${CHANNEL_ADMIN_RIGHTS.join("+")}`;
}
