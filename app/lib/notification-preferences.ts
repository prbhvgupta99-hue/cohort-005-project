import type {
  PreferenceSet,
  SetPreferencesProperties,
} from "@knocklabs/client";
import { UserRole } from "~/db/schema";
import type { Workflow } from "~/lib/notifications.server";

// ─── Notification email preferences ───
// The rules behind the settings page's Notifications card. Preferences live in
// Knock (spec #17), so this module only decides which rows a person sees and
// how a toggle changes their preference set. The feed Channel is always on.
//
// Locked rows are enforced in Knock too: their workflows have "Override
// recipient preferences" turned on, so hiding the switch is not the only guard.

export type EmailPreferenceRow = {
  workflow: Workflow;
  label: string;
  /** Why the email can't be turned off, or null when it can. */
  lockedReason: string | null;
};

const REFUND_LOCKED_REASON =
  "Always on: it is about your money, so we always email you.";

const NEW_DISCUSSION_QUESTION: EmailPreferenceRow = {
  workflow: "new-discussion-question",
  label: "New Discussion Question on your lessons",
  lockedReason: null,
};

const DISCUSSION_REPLY: EmailPreferenceRow = {
  workflow: "discussion-reply",
  label: "Reply to your Discussion Question",
  lockedReason: null,
};

const REFUND_ROWS: EmailPreferenceRow[] = [
  {
    workflow: "refund-request-received",
    label: "Refund Request received",
    lockedReason: REFUND_LOCKED_REASON,
  },
  {
    workflow: "refund-request-decided",
    label: "Refund Request decided",
    lockedReason: REFUND_LOCKED_REASON,
  },
];

/** The email rows that apply to Notifications a person with `role` can get. */
export function emailPreferenceRowsFor(role: UserRole): EmailPreferenceRow[] {
  return [
    ...(role === UserRole.Instructor ? [NEW_DISCUSSION_QUESTION] : []),
    DISCUSSION_REPLY,
    ...REFUND_ROWS,
  ];
}

/**
 * Whether `workflow` emails the person. Knock treats anything unset as on and
 * any applicable `false` as off; while preferences load, show the default.
 */
export function isEmailOn(
  preferences: PreferenceSet | undefined,
  workflow: Workflow
): boolean {
  if (preferences?.channel_types?.email === false) return false;
  const setting = preferences?.workflows?.[workflow];
  if (setting === false) return false;
  if (typeof setting === "object" && "channel_types" in setting) {
    return setting.channel_types.email !== false;
  }
  return true;
}

/**
 * The whole preference set to save after turning `workflow`'s email on or off.
 * Knock's setPreferences replaces the entire set, so everything else in
 * `preferences` is carried over, including the workflow's other Channels.
 */
export function withEmailPreference(
  preferences: PreferenceSet | undefined,
  workflow: Workflow,
  enabled: boolean
): SetPreferencesProperties {
  const current = preferences?.workflows?.[workflow];
  const channelTypes =
    typeof current === "object" && "channel_types" in current
      ? current.channel_types
      : {};
  return {
    workflows: {
      ...preferences?.workflows,
      [workflow]: { channel_types: { ...channelTypes, email: enabled } },
    },
    categories: preferences?.categories ?? undefined,
    channel_types: preferences?.channel_types ?? undefined,
    channels: preferences?.channels ?? undefined,
  };
}
