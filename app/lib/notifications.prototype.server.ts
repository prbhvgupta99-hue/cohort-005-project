// PROTOTYPE — "What the in-app feed looks like" (wayfinder ticket #13).
// Throwaway. The real module is `notifications.server.ts` (see the
// "How Cadence users map to Knock users" decision). Lives on the
// prototype/in-app-feed branch only.
import { signUserToken } from "@knocklabs/node";

// Cadence has no .env loading yet (the mailer reads process.env too, but
// nothing fills it). For the prototype, load .env here.
try {
  process.loadEnvFile();
} catch {}

export function toRecipientId(userId: number) {
  return String(userId);
}

export async function getFeedCredentials(userId: number | null) {
  const apiKey = process.env.KNOCK_PUBLIC_API_KEY;
  const feedChannelId = process.env.KNOCK_FEED_CHANNEL_ID;
  const signingKey = process.env.KNOCK_SIGNING_KEY;
  if (!userId || !apiKey || !feedChannelId || !signingKey) return null;

  const recipientId = toRecipientId(userId);
  const userToken = await signUserToken(recipientId, {
    signingKey,
    expiresInSeconds: 60 * 60,
  });
  return { apiKey, feedChannelId, userId: recipientId, userToken };
}

export type FeedCredentials = NonNullable<
  Awaited<ReturnType<typeof getFeedCredentials>>
>;
