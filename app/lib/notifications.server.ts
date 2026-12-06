import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { APIError, Knock, signUserToken } from "@knocklabs/node";
import type { PurchaseKind } from "~/lib/refunds.server";

// ─── Notifications ───
// The only module that talks to Knock's server SDK (docs/adr/0013). Domain
// code describes what to send as a Notification value and hands it to
// `notify`, which never throws: a failed send is logged and swallowed, so a
// Knock outage never undoes the action that caused it.
//
// Knock delivers every Notification when KNOCK_SECRET_API_KEY is set. Without
// it (local dev, tests) each one is written to .outbox/notifications/ as a
// JSON file instead, like the mailer's outbox.

// ─── The Notification value ───

export type Person = { id: number; name: string; email: string };
export type Actor = { id: number; name: string };

/** A user row as a Notification's recipient. */
export function toPerson(user: Person): Person {
  return { id: user.id, name: user.name, email: user.email };
}

/** A user row as a Notification's Actor. */
export function toActor(user: Actor): Actor {
  return { id: user.id, name: user.name };
}

/**
 * One member per Knock workflow, keyed by the workflow key. `data` is what
 * the workflow's templates may use; `url` is an app-relative path the feed
 * navigates to and the email turns into an absolute link.
 *
 * To add a workflow: add a member here, create the workflow in Knock with the
 * same key (docs/knock-setup.md), give it an entry in `EMAIL_ROWS` in
 * notification-preferences.ts (the type checker insists), and return the
 * Notification from the domain function.
 */
type NotificationData = {
  "refund-request-received": {
    courseTitle: string;
    purchaseKind: PurchaseKind;
    amount: number;
    url: string;
  };
  /** Feed only. Knock batches it per Team Licence (`teamLicencePurchaseId`). */
  "seat-claimed": {
    courseTitle: string;
    teamLicencePurchaseId: number;
    url: "/team";
  };
  "new-refund-request": {
    courseTitle: string;
    buyerName: string;
    amount: number;
    url: "/admin/refunds";
  };
  "refund-request-decided": {
    courseTitle: string;
    purchaseKind: PurchaseKind;
    /** The Knock templates branch on these strings. */
    decision: "approved" | "declined";
    amount: number;
    note: string | null;
    url: string;
  };
  "new-discussion-question": DiscussionNotificationData;
  "discussion-reply": DiscussionNotificationData;
};

/** `excerpt` is about 140 characters of the comment as plain text. */
type DiscussionNotificationData = {
  courseTitle: string;
  lessonTitle: string;
  excerpt: string;
  url: string;
};

export type Workflow = keyof NotificationData;

export type Notification = {
  [W in Workflow]: {
    workflow: W;
    recipient: Person;
    actor: Actor;
    data: NotificationData[W];
  };
}[Workflow];

/**
 * Workflows that confirm the recipient's own action, so their recipient is
 * their Actor. Every other workflow follows the rule that nobody is notified
 * about something they did themselves.
 */
const CONFIRMATION_WORKFLOWS: ReadonlySet<Workflow> = new Set([
  "refund-request-received",
]);

/** The only place a Knock user id is built, for a recipient or an Actor. */
export function toRecipientId(userId: number): string {
  return String(userId);
}

// ─── Transports ───

/** A Notification as a transport sends it: ids are Knock recipient ids. */
export type NotificationTrigger = {
  workflow: Workflow;
  recipient: { id: string; name: string; email: string };
  actor: { id: string; name: string };
  data: Notification["data"];
};

export interface NotificationTransport {
  send(trigger: NotificationTrigger): Promise<void>;
}

export function knockTransport(secretApiKey: string): NotificationTransport {
  // Sent inline in an action, so keep a Knock outage from holding the request
  // open (the SDK defaults to a 60 s timeout and 2 retries).
  const knock = new Knock({
    apiKey: secretApiKey,
    timeout: 5_000,
    maxRetries: 1,
  });

  return {
    async send(trigger) {
      // The recipient and Actor are identified inline, which upserts them in
      // Knock, so there is no separate call to register users.
      await knock.workflows.trigger(trigger.workflow, {
        recipients: [trigger.recipient],
        actor: trigger.actor,
        data: trigger.data,
      });
    },
  };
}

export function outboxTransport(directory: string): NotificationTransport {
  return {
    async send(trigger) {
      mkdirSync(directory, { recursive: true });
      const file = join(
        directory,
        `${Date.now()}-${trigger.workflow}-${trigger.recipient.id}-${randomUUID()}.json`
      );
      writeFileSync(file, JSON.stringify(trigger, null, 2));
    },
  };
}

function defaultTransport(): NotificationTransport {
  const secretApiKey = process.env.KNOCK_SECRET_API_KEY;
  return secretApiKey
    ? knockTransport(secretApiKey)
    : outboxTransport(join(".outbox", "notifications"));
}

// ─── Sending ───

function toTrigger(notification: Notification): NotificationTrigger {
  return {
    workflow: notification.workflow,
    recipient: {
      id: toRecipientId(notification.recipient.id),
      name: notification.recipient.name,
      email: notification.recipient.email,
    },
    actor: {
      id: toRecipientId(notification.actor.id),
      name: notification.actor.name,
    },
    data: notification.data,
  };
}

function isAboutOwnAction(notification: Notification): boolean {
  return (
    notification.recipient.id === notification.actor.id &&
    !CONFIRMATION_WORKFLOWS.has(notification.workflow)
  );
}

/**
 * Sends every Notification in parallel, one trigger each. Never throws: a
 * failure is logged with the workflow key, recipient ids and error. Domain
 * code never produces a Notification about the recipient's own action; one
 * that slips through is dropped here as a backstop.
 */
export async function notify(
  notifications: Notification[],
  transport?: NotificationTransport
): Promise<void> {
  const toSend = notifications.filter((n) => !isAboutOwnAction(n));
  if (toSend.length === 0) return;

  let chosen: NotificationTransport;
  try {
    chosen = transport ?? defaultTransport();
  } catch (error) {
    logFailure("Could not set up the notification transport", toSend, error);
    return;
  }

  await Promise.all(
    toSend.map(async (notification) => {
      try {
        await chosen.send(toTrigger(notification));
      } catch (error) {
        logFailure("Notification failed to send", [notification], error);
      }
    })
  );
}

function logFailure(
  message: string,
  notifications: Notification[],
  error: unknown
) {
  for (const workflow of new Set(notifications.map((n) => n.workflow))) {
    console.error(message, {
      workflow,
      recipientIds: notifications
        .filter((n) => n.workflow === workflow)
        .map((n) => toRecipientId(n.recipient.id)),
      error,
      ...(error instanceof APIError ? { status: error.status } : {}),
    });
  }
}

// ─── In-app feed credentials ───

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
