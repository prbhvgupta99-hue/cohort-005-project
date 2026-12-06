import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { z } from "zod";
import {
  KnockFeedProvider,
  KnockProvider,
  NotificationFeedPopover,
  NotificationIconButton,
  useKnockFeed,
} from "@knocklabs/react";
import type { FeedItem } from "@knocklabs/client";
import "@knocklabs/react/dist/index.css";
import type { FeedCredentials } from "~/lib/notifications.server";

const tokenResponseSchema = z.object({ userToken: z.string() });

async function refreshUserToken(userId: string) {
  const response = await fetch(
    `/api/notifications-token?userId=${encodeURIComponent(userId)}`
  );
  if (response.status === 409) {
    // The session user changed (e.g. in another tab): reload to mount their feed.
    window.location.reload();
    return;
  }
  if (!response.ok) return;
  const parsed = tokenResponseSchema.safeParse(await response.json());
  return parsed.success ? parsed.data.userToken : undefined;
}

/**
 * Mounts Knock's providers when credentials exist. Keyed on the user id so
 * switching users in the DevUI panel swaps the feed.
 */
export function NotificationFeedProvider({
  credentials,
  children,
}: {
  credentials: FeedCredentials | null;
  children: React.ReactNode;
}) {
  if (!credentials) return <>{children}</>;

  return (
    <KnockProvider
      key={credentials.userId}
      apiKey={credentials.publicApiKey}
      user={{ id: credentials.userId }}
      userToken={credentials.userToken}
      onUserTokenExpiring={() => refreshUserToken(credentials.userId)}
    >
      <KnockFeedProvider feedId={credentials.feedChannelId}>
        {children}
      </KnockFeedProvider>
    </KnockProvider>
  );
}

/** Knock's bell and feed popover. Render only inside NotificationFeedProvider. */
export function NotificationBell() {
  const [isOpen, setIsOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { feedClient } = useKnockFeed();
  const navigate = useNavigate();

  function handleNotificationClick(item: FeedItem) {
    setIsOpen(false);
    if (!item.read_at) feedClient.markAsRead(item);
    const url = item.data?.url;
    if (typeof url === "string") navigate(url);
  }

  return (
    <>
      <NotificationIconButton
        ref={buttonRef}
        badgeCountType="unread"
        onClick={() => setIsOpen((open) => !open)}
      />
      <NotificationFeedPopover
        buttonRef={buttonRef}
        isVisible={isOpen}
        onClose={() => setIsOpen(false)}
        placement="right-start"
        onNotificationClick={handleNotificationClick}
      />
    </>
  );
}
