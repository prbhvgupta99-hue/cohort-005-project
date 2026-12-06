import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { importSPKI, jwtVerify } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getFeedCredentials,
  notify,
  outboxTransport,
  toRecipientId,
  type Notification,
  type NotificationTransport,
  type NotificationTrigger,
} from "./notifications.server";

const received: Notification = {
  workflow: "refund-request-received",
  recipient: { id: 7, name: "Liam", email: "liam@example.com" },
  actor: { id: 7, name: "Liam" },
  data: {
    courseTitle: "Test Course",
    purchaseKind: "individual_purchase",
    amount: 7900,
    url: "/courses/test-course",
  },
};

function recordingTransport() {
  const sent: NotificationTrigger[] = [];
  const transport: NotificationTransport = {
    async send(trigger) {
      sent.push(trigger);
    },
  };
  return { sent, transport };
}

describe("toRecipientId", () => {
  it("is the user id as a string", () => {
    expect(toRecipientId(42)).toBe("42");
  });
});

describe("notify", () => {
  it("sends each Notification with the recipient and Actor inline and the data unchanged", async () => {
    const { sent, transport } = recordingTransport();
    const other: Notification = {
      ...received,
      recipient: { id: 8, name: "Mia", email: "mia@example.com" },
      actor: { id: 8, name: "Mia" },
    };

    await notify([received, other], transport);

    expect(sent).toEqual([
      {
        workflow: "refund-request-received",
        recipient: { id: "7", name: "Liam", email: "liam@example.com" },
        actor: { id: "7", name: "Liam" },
        data: {
          courseTitle: "Test Course",
          purchaseKind: "individual_purchase",
          amount: 7900,
          url: "/courses/test-course",
        },
      },
      expect.objectContaining({
        recipient: { id: "8", name: "Mia", email: "mia@example.com" },
      }),
    ]);
  });

  it("drops a Notification about the recipient's own action", async () => {
    const { sent, transport } = recordingTransport();
    const ownDecision: Notification = {
      workflow: "refund-request-decided",
      recipient: { id: 9, name: "Pat", email: "pat@example.com" },
      actor: { id: 9, name: "Pat" },
      data: {
        courseTitle: "Test Course",
        purchaseKind: "individual_purchase",
        decision: "approved",
        amount: 7900,
        note: null,
        url: "/courses/test-course",
      },
    };

    await notify([ownDecision, received], transport);

    expect(sent.map((trigger) => trigger.workflow)).toEqual([
      "refund-request-received",
    ]);
  });

  it("resolves and logs the workflow, recipient ids and error when the transport throws", async () => {
    const error = new Error("Knock is down");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing: NotificationTransport = {
      async send() {
        throw error;
      },
    };

    await expect(notify([received], failing)).resolves.toBeUndefined();

    expect(log).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        workflow: "refund-request-received",
        recipientIds: ["7"],
        error,
      })
    );
    log.mockRestore();
  });
});

describe("outboxTransport", () => {
  it("writes each Notification to the outbox folder as JSON", async () => {
    const directory = mkdtempSync(join(tmpdir(), "notifications-outbox-"));

    await notify([received], outboxTransport(directory));

    const files = readdirSync(directory);
    expect(files).toHaveLength(1);
    const written = JSON.parse(readFileSync(join(directory, files[0]), "utf8"));
    expect(written).toEqual({
      workflow: "refund-request-received",
      recipient: { id: "7", name: "Liam", email: "liam@example.com" },
      actor: { id: "7", name: "Liam" },
      data: received.data,
    });
  });
});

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
