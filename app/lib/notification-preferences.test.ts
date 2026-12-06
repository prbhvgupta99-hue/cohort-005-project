import { describe, expect, it } from "vitest";
import { UserRole } from "~/db/schema";
import type { PreferenceSet } from "@knocklabs/client";
import {
  emailPreferenceRowsFor,
  isEmailOn,
  withEmailPreference,
} from "./notification-preferences";

function preferenceSet(overrides: Partial<PreferenceSet> = {}): PreferenceSet {
  return {
    id: "default",
    categories: null,
    workflows: null,
    channel_types: null,
    channels: null,
    ...overrides,
  };
}

describe("emailPreferenceRowsFor", () => {
  it("shows an Instructor the New Discussion Question row", () => {
    const workflows = emailPreferenceRowsFor(UserRole.Instructor).map(
      (row) => row.workflow
    );
    expect(workflows).toContain("new-discussion-question");
  });

  it("hides the New Discussion Question row from a Student", () => {
    const workflows = emailPreferenceRowsFor(UserRole.Student).map(
      (row) => row.workflow
    );
    expect(workflows).not.toContain("new-discussion-question");
  });

  it.each([UserRole.Student, UserRole.Instructor, UserRole.Admin])(
    "shows a %s both refund emails as always on, with a reason",
    (role) => {
      const refundRows = emailPreferenceRowsFor(role).filter((row) =>
        row.workflow.startsWith("refund-request-")
      );
      expect(refundRows.map((row) => row.workflow)).toEqual([
        "refund-request-received",
        "refund-request-decided",
      ]);
      for (const row of refundRows) {
        expect(row.lockedReason).toMatch(/money/);
      }
    }
  );

  it("lets everyone turn off Discussion Reply emails", () => {
    const reply = emailPreferenceRowsFor(UserRole.Student).find(
      (row) => row.workflow === "discussion-reply"
    );
    expect(reply?.lockedReason).toBeNull();
  });

  it("lets an Instructor turn off New Discussion Question emails", () => {
    const question = emailPreferenceRowsFor(UserRole.Instructor).find(
      (row) => row.workflow === "new-discussion-question"
    );
    expect(question?.lockedReason).toBeNull();
  });
});

describe("isEmailOn", () => {
  it("is on while preferences are still loading", () => {
    expect(isEmailOn(undefined, "discussion-reply")).toBe(true);
  });

  it("is on when the workflow has no setting", () => {
    expect(isEmailOn(preferenceSet(), "discussion-reply")).toBe(true);
  });

  it("is off when the workflow's email Channel is off", () => {
    const set = preferenceSet({
      workflows: {
        "discussion-reply": { channel_types: { email: false, in_app_feed: true } },
      },
    });
    expect(isEmailOn(set, "discussion-reply")).toBe(false);
  });

  it("is off when the whole workflow is off", () => {
    const set = preferenceSet({ workflows: { "discussion-reply": false } });
    expect(isEmailOn(set, "discussion-reply")).toBe(false);
  });

  it("is off when email is off for every workflow", () => {
    const set = preferenceSet({ channel_types: { email: false } });
    expect(isEmailOn(set, "discussion-reply")).toBe(false);
  });

  it("ignores other workflows' settings", () => {
    const set = preferenceSet({
      workflows: {
        "new-discussion-question": { channel_types: { email: false } },
      },
    });
    expect(isEmailOn(set, "discussion-reply")).toBe(true);
  });
});

describe("withEmailPreference", () => {
  it("turns a workflow's email off in an empty set", () => {
    expect(withEmailPreference(preferenceSet(), "discussion-reply", false)).toEqual({
      workflows: { "discussion-reply": { channel_types: { email: false } } },
      categories: undefined,
      channel_types: undefined,
      channels: undefined,
    });
  });

  it("turns it on again, keeping the workflow's other Channels", () => {
    const set = preferenceSet({
      workflows: {
        "discussion-reply": { channel_types: { email: false, in_app_feed: true } },
      },
    });
    expect(
      withEmailPreference(set, "discussion-reply", true).workflows
    ).toEqual({
      "discussion-reply": { channel_types: { email: true, in_app_feed: true } },
    });
  });

  it("keeps everything else in the set, because Knock replaces the whole set", () => {
    const set = preferenceSet({
      workflows: {
        "new-discussion-question": { channel_types: { email: false } },
      },
      categories: { marketing: false },
      channel_types: { sms: false },
      channels: { "some-channel-id": true },
    });
    expect(withEmailPreference(set, "discussion-reply", false)).toEqual({
      workflows: {
        "new-discussion-question": { channel_types: { email: false } },
        "discussion-reply": { channel_types: { email: false } },
      },
      categories: { marketing: false },
      channel_types: { sms: false },
      channels: { "some-channel-id": true },
    });
  });

  it("replaces a whole-workflow setting with an email-only one", () => {
    const set = preferenceSet({ workflows: { "discussion-reply": false } });
    expect(
      withEmailPreference(set, "discussion-reply", true).workflows
    ).toEqual({ "discussion-reply": { channel_types: { email: true } } });
  });

  it("works before preferences have loaded", () => {
    expect(
      withEmailPreference(undefined, "discussion-reply", false).workflows
    ).toEqual({ "discussion-reply": { channel_types: { email: false } } });
  });
});
