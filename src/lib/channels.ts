import { supabaseAdmin } from "./supabase-admin";

export interface Channel {
  id: number;
  title: string;
  username: string | null;
  url: string | null;
  description: string | null;
}

/** Active channels for the Channels tab, managed in the Supabase Table Editor. */
export async function listChannels(): Promise<Channel[]> {
  const { data, error } = await supabaseAdmin()
    .from("channels")
    .select("id, title, username, url, description")
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw new Error(`Failed to load channels: ${error.message}`);
  return (data as Channel[]) ?? [];
}

/** Link for a channel: explicit url, else t.me/<username>. */
export function channelLink(channel: Channel): string | null {
  if (channel.url) return channel.url;
  if (channel.username) return `https://t.me/${channel.username.replace(/^@/, "")}`;
  return null;
}
