let channelCounter = 0;

/**
 * A topic only this subscription uses. `supabase.channel(name)` returns the existing channel
 * when the name is taken, so two screens watching the same row (event page and moderation
 * review) would share one already-subscribed channel: adding listeners to it throws, and
 * either screen leaving would remove the other's updates.
 */
export function uniqueChannelTopic(base: string): string {
  channelCounter += 1;
  return `${base}:${channelCounter}`;
}
