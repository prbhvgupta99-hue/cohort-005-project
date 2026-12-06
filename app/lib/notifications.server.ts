import { signUserToken } from "@knocklabs/node";

export function toRecipientId(userId: number) {
  return String(userId);
}

// ---------------------------------------------------------------------------
// In-app feed credentials
// ---------------------------------------------------------------------------

const FEED_TOKEN_LIFETIME_SECONDS = 60 * 60;

export interface FeedCredentials {
  userId: string;
  userToken: string;
  publicApiKey: string;
  feedChannelId: string;
}

function decodeSigningKey(key: string) {
  return key.startsWith("-----BEGIN")
    ? key
    : Buffer.from(key, "base64").toString("utf8");
}

/**
 * Signs a fresh RS256 user token for Knock's enhanced security. Returns null
 * when no one is logged in or Knock isn't configured. The signing key never
 * leaves this module.
 */
export async function getFeedCredentials(
  userId: number | null
): Promise<FeedCredentials | null> {
  const publicApiKey = process.env.KNOCK_PUBLIC_API_KEY;
  const feedChannelId = process.env.KNOCK_FEED_CHANNEL_ID;
  const signingKey = process.env.KNOCK_SIGNING_KEY;
  if (userId === null || !publicApiKey || !feedChannelId || !signingKey) {
    return null;
  }

  const recipientId = toRecipientId(userId);
  const userToken = await signUserToken(recipientId, {
    signingKey: decodeSigningKey(signingKey),
    expiresInSeconds: FEED_TOKEN_LIFETIME_SECONDS,
  });
  return { userId: recipientId, userToken, publicApiKey, feedChannelId };
}
