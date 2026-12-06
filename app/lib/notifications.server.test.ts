import { generateKeyPairSync } from "node:crypto";
import { importSPKI, jwtVerify } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFeedCredentials } from "./notifications.server";

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

describe("getFeedCredentials", () => {
  beforeEach(() => {
    vi.stubEnv("KNOCK_PUBLIC_API_KEY", "pk_test_123");
    vi.stubEnv("KNOCK_FEED_CHANNEL_ID", "feed-channel-1");
    vi.stubEnv("KNOCK_SIGNING_KEY", Buffer.from(privateKey).toString("base64"));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns null when no one is logged in", async () => {
    expect(await getFeedCredentials(null)).toBeNull();
  });

  it("returns null when Knock is not configured", async () => {
    vi.stubEnv("KNOCK_SIGNING_KEY", "");

    expect(await getFeedCredentials(42)).toBeNull();
  });

  it("returns a one-hour user token signed for the user", async () => {
    const credentials = await getFeedCredentials(42);

    expect(credentials).toMatchObject({
      userId: "42",
      publicApiKey: "pk_test_123",
      feedChannelId: "feed-channel-1",
    });
    const { payload } = await jwtVerify(
      credentials?.userToken ?? "",
      await importSPKI(publicKey, "RS256")
    );
    expect(payload.sub).toBe("42");
    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(3600);
  });
});
