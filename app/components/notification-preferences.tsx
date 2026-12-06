import { useState } from "react";
import { Switch } from "radix-ui";
import { toast } from "sonner";
import { useKnockClient, usePreferences } from "@knocklabs/react";
import type { PreferenceSet } from "@knocklabs/client";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Label } from "~/components/ui/label";
import type { UserRole } from "~/db/schema";
import {
  emailPreferenceRowsFor,
  isEmailOn,
  withEmailPreference,
  type EmailPreferenceRow,
} from "~/lib/notification-preferences";
import type { Workflow } from "~/lib/notifications.server";

/**
 * The settings page's Notifications card. Render it only inside
 * NotificationFeedProvider with credentials: it reads Knock's KnockProvider.
 */
export function NotificationPreferencesCard({ role }: { role: UserRole }) {
  const knock = useKnockClient();
  const { preferences: loaded, isLoading } = usePreferences();
  // usePreferences' own setPreferences is fire-and-forget and can't report a
  // failed save, so the card writes through the client and keeps the saved set.
  const [saved, setSaved] = useState<PreferenceSet>();
  const [saving, setSaving] = useState<Workflow | null>(null);
  const preferences = saved ?? loaded;

  async function toggleEmail(workflow: Workflow, enabled: boolean) {
    setSaving(workflow);
    try {
      setSaved(
        await knock.user.setPreferences(
          withEmailPreference(preferences, workflow, enabled)
        )
      );
    } catch (error) {
      console.error("Saving Notification preferences failed", error);
      toast.error("Couldn't save that change. Please try again.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <NotificationsCardShell>
      {emailPreferenceRowsFor(role).map((row) => (
        <EmailPreferenceSwitch
          key={row.workflow}
          row={row}
          checked={row.lockedReason !== null || isEmailOn(preferences, row.workflow)}
          disabled={isLoading || saving !== null}
          onCheckedChange={(enabled) => toggleEmail(row.workflow, enabled)}
        />
      ))}
    </NotificationsCardShell>
  );
}

/** Shown instead of the card when Knock isn't configured (no Knock keys). */
export function NotificationsNotConfiguredCard() {
  return (
    <NotificationsCardShell>
      <p className="text-sm text-muted-foreground">
        Notifications aren't configured in this environment.
      </p>
    </NotificationsCardShell>
  );
}

function NotificationsCardShell({ children }: { children: React.ReactNode }) {
  return (
    <Card className="mt-8 max-w-md">
      <CardHeader>
        <h2 className="text-lg font-semibold">Notifications</h2>
        <p className="text-sm text-muted-foreground">
          Choose what we email you. Every Notification also appears in your
          feed.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

function EmailPreferenceSwitch({
  row,
  checked,
  disabled,
  onCheckedChange,
}: {
  row: EmailPreferenceRow;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const id = `email-preference-${row.workflow}`;
  const locked = row.lockedReason !== null;
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="space-y-1">
        <Label htmlFor={id}>{row.label}</Label>
        <p className="text-xs text-muted-foreground">
          {row.lockedReason ?? "Email"}
        </p>
      </div>
      <Switch.Root
        id={id}
        checked={checked}
        disabled={locked || disabled}
        onCheckedChange={onCheckedChange}
        className="peer inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-transparent bg-input transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary"
      >
        <Switch.Thumb className="pointer-events-none block size-4 rounded-full bg-background shadow-sm transition-transform data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0" />
      </Switch.Root>
    </div>
  );
}
