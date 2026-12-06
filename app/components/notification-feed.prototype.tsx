// PROTOTYPE — "What the in-app feed looks like" (wayfinder ticket #13).
// Three structurally different feeds, switchable with ?variant= (A/B/C) or the
// floating bar. Throwaway: lives on the prototype/in-app-feed branch only.
//
//   A  Knock stock popover  — Knock's own <NotificationIconButton> + <NotificationFeedPopover>
//   B  Headless dropdown    — our own bell + panel in Cadence's styling, on useKnockFeed()
//   C  Inbox page           — sidebar nav item with a count, full /notifications page
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import {
  KnockProvider,
  KnockFeedProvider,
  NotificationIconButton,
  NotificationFeedPopover,
  useKnockFeed,
} from "@knocklabs/react";
import type { FeedItem } from "@knocklabs/client";
import "@knocklabs/react/dist/index.css";
import {
  Archive,
  Bell,
  CheckCheck,
  Inbox,
  MessageSquare,
  MessageSquareReply,
  Receipt,
  ReceiptText,
  UserPlus,
  Circle,
} from "lucide-react";
import { cn } from "~/lib/utils";

export const FEED_VARIANTS = [
  { key: "A", name: "Knock stock popover" },
  { key: "B", name: "Headless dropdown" },
  { key: "C", name: "Inbox page" },
];

/** Flat trigger data each prototype Notification carries (compact mode drops nested data). */
export type NotificationData = {
  kind:
    | "refund_decided"
    | "refund_received"
    | "reply"
    | "new_question"
    | "new_refund_request"
    | "seat_claimed";
  title: string;
  detail?: string;
  course?: string;
  outcome?: "approved" | "declined";
  url: string;
};

type Credentials = {
  apiKey: string;
  feedChannelId: string;
  userId: string;
  userToken: string;
};

// ─── Provider ────────────────────────────────────────────────────────────────

export function FeedProvider({
  credentials,
  children,
}: {
  credentials: Credentials | null;
  children: ReactNode;
}) {
  if (!credentials) return <>{children}</>;
  return (
    <KnockProvider
      key={credentials.userId}
      apiKey={credentials.apiKey}
      user={{ id: credentials.userId }}
      userToken={credentials.userToken}
    >
      <KnockFeedProvider feedId={credentials.feedChannelId}>
        {children}
      </KnockFeedProvider>
    </KnockProvider>
  );
}

// ─── Shared bits (icons, time, data) ─────────────────────────────────────────

const KIND_META: Record<
  NotificationData["kind"],
  { icon: ReactNode; tint: string; label: string }
> = {
  refund_decided: {
    icon: <ReceiptText className="size-4" />,
    tint: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    label: "Refund",
  },
  refund_received: {
    icon: <Receipt className="size-4" />,
    tint: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
    label: "Refund",
  },
  reply: {
    icon: <MessageSquareReply className="size-4" />,
    tint: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
    label: "Reply",
  },
  new_question: {
    icon: <MessageSquare className="size-4" />,
    tint: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
    label: "Question",
  },
  new_refund_request: {
    icon: <Receipt className="size-4" />,
    tint: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
    label: "Refund Request",
  },
  seat_claimed: {
    icon: <UserPlus className="size-4" />,
    tint: "bg-teal-500/15 text-teal-600 dark:text-teal-400",
    label: "Team",
  },
};

function dataOf(item: FeedItem) {
  return (item.data ?? {}) as Partial<NotificationData>;
}

function kindMeta(item: FeedItem) {
  const kind = dataOf(item).kind;
  const meta = kind ? KIND_META[kind] : undefined;
  if (!meta) return { icon: <Bell className="size-4" />, tint: "bg-muted text-muted-foreground", label: "Notification" };
  if (kind === "refund_decided" && dataOf(item).outcome === "declined")
    return { ...meta, tint: "bg-rose-500/15 text-rose-600 dark:text-rose-400" };
  return meta;
}

function timeAgo(iso: string) {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString();
}

/** Headless access to the feed: items, counts and actions from Knock's store. */
function useFeed(options?: { archived?: "exclude" | "only"; status?: "all" | "unread" }) {
  const { feedClient, useFeedStore } = useKnockFeed();
  const items = useFeedStore((s) => s.items);
  const metadata = useFeedStore((s) => s.metadata);
  const loading = useFeedStore((s) => s.loading);
  const archived = options?.archived ?? "exclude";
  const status = options?.status ?? "all";

  useEffect(() => {
    feedClient.fetch({ archived, status });
  }, [feedClient, archived, status]);

  return { feedClient, items, metadata, loading };
}

function useOpenNotification() {
  const navigate = useNavigate();
  const { feedClient } = useKnockFeed();
  return (item: FeedItem) => {
    if (!item.read_at) feedClient.markAsRead(item);
    const url = dataOf(item).url;
    if (url) navigate(url);
  };
}

function Badge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      className={cn(
        "flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white",
        className
      )}
    >
      {count > 9 ? "9+" : count}
    </span>
  );
}

// ─── A: Knock stock popover ──────────────────────────────────────────────────

function VariantABell() {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const openNotification = useOpenNotification();
  return (
    <>
      <NotificationIconButton
        ref={buttonRef}
        badgeCountType="unread"
        onClick={() => setOpen((o) => !o)}
      />
      <NotificationFeedPopover
        buttonRef={buttonRef}
        isVisible={open}
        onClose={() => setOpen(false)}
        placement="right-start"
        onNotificationClick={(item) => {
          setOpen(false);
          openNotification(item);
        }}
      />
    </>
  );
}

// ─── B: Headless dropdown ────────────────────────────────────────────────────

function VariantBBell() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"unread" | "all">("unread");
  const { feedClient, items, metadata, loading } = useFeed({ status: tab });
  const openNotification = useOpenNotification();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    feedClient.markAllAsSeen();
    function onDown(e: MouseEvent) {
      if (!panelRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, feedClient]);

  return (
    <div ref={panelRef} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative rounded-md p-1.5 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        aria-label={`Notifications, ${metadata.unread_count} unread`}
      >
        <Bell className="size-4" />
        <Badge count={metadata.unread_count} className="absolute -right-1 -top-1" />
      </button>

      {open && (
        <div className="absolute left-0 top-9 z-50 w-96 overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-xl">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <div className="font-semibold">Notifications</div>
            <button
              onClick={() => feedClient.markAllAsRead()}
              disabled={metadata.unread_count === 0}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground disabled:opacity-40"
            >
              <CheckCheck className="size-3.5" /> Mark all as read
            </button>
          </div>
          <div className="flex gap-1 border-b px-3 py-2 text-xs">
            {(["unread", "all"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={cn(
                  "rounded-full px-3 py-1 font-medium capitalize",
                  tab === t ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted"
                )}
              >
                {t}
                {t === "unread" && metadata.unread_count > 0 && ` (${metadata.unread_count})`}
              </button>
            ))}
          </div>
          <ul className="max-h-[28rem] overflow-y-auto">
            {items.length === 0 && (
              <li className="flex flex-col items-center gap-2 px-4 py-10 text-sm text-muted-foreground">
                <Inbox className="size-6" />
                {loading ? "Loading…" : tab === "unread" ? "You're all caught up" : "No Notifications yet"}
              </li>
            )}
            {items.map((item) => {
              const d = dataOf(item);
              const meta = kindMeta(item);
              return (
                <li key={item.id} className="group relative border-b last:border-b-0">
                  <button
                    onClick={() => {
                      setOpen(false);
                      openNotification(item);
                    }}
                    className={cn(
                      "flex w-full gap-3 px-4 py-3 text-left hover:bg-muted/60",
                      !item.read_at && "bg-sky-500/5"
                    )}
                  >
                    <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full", meta.tint)}>
                      {meta.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-sm", !item.read_at && "font-semibold")}>{d.title}</span>
                      {d.detail && (
                        <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{d.detail}</span>
                      )}
                      <span className="mt-1 block text-[11px] text-muted-foreground">
                        {d.course && <>{d.course} · </>}
                        {timeAgo(item.inserted_at)}
                      </span>
                    </span>
                    {!item.read_at && <Circle className="mt-1.5 size-2 shrink-0 fill-sky-500 text-sky-500" />}
                  </button>
                  <button
                    onClick={() => feedClient.markAsArchived(item)}
                    className="absolute bottom-2 right-3 hidden rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground group-hover:block"
                    aria-label="Archive"
                    title="Archive"
                  >
                    <Archive className="size-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

// ─── C: Inbox page ───────────────────────────────────────────────────────────

function VariantCNavItem() {
  const { metadata } = useFeed();
  return (
    <Link
      to="/notifications"
      className="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
    >
      <Bell className="size-4" />
      Notifications
      <Badge count={metadata.unread_count} className="ml-auto" />
    </Link>
  );
}

function dayGroup(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return "Earlier";
}

export function NotificationsInboxPage() {
  const [filter, setFilter] = useState<"all" | "unread" | "archived">("all");
  const { feedClient, items, metadata, loading } = useFeed({
    archived: filter === "archived" ? "only" : "exclude",
    status: filter === "unread" ? "unread" : "all",
  });
  const openNotification = useOpenNotification();

  const groups = new Map<string, FeedItem[]>();
  for (const item of items) {
    const g = dayGroup(item.inserted_at);
    groups.set(g, [...(groups.get(g) ?? []), item]);
  }

  return (
    <div className="mx-auto max-w-3xl p-8">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold">Notifications</h1>
          <p className="text-sm text-muted-foreground">
            {metadata.unread_count} unread · {metadata.total_count} total
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => feedClient.markAllAsRead()}
            className="flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm hover:bg-muted"
          >
            <CheckCheck className="size-4" /> Mark all as read
          </button>
          <button
            onClick={() => feedClient.markAllAsArchived()}
            className="flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm hover:bg-muted"
          >
            <Archive className="size-4" /> Archive all
          </button>
        </div>
      </div>

      <div className="mb-4 flex gap-4 border-b text-sm">
        {(["all", "unread", "archived"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={cn(
              "-mb-px border-b-2 px-1 pb-2 font-medium capitalize",
              filter === f ? "border-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {f}
          </button>
        ))}
      </div>

      {items.length === 0 && (
        <div className="flex flex-col items-center gap-2 py-20 text-muted-foreground">
          <Inbox className="size-8" />
          {loading ? "Loading…" : "Nothing here"}
        </div>
      )}

      {[...groups.entries()].map(([group, groupItems]) => (
        <section key={group} className="mb-6">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{group}</h2>
          <div className="divide-y rounded-lg border">
            {groupItems.map((item) => {
              const d = dataOf(item);
              const meta = kindMeta(item);
              const actor = item.actors[0];
              return (
                <div key={item.id} className={cn("flex items-start gap-4 p-4", !item.read_at && "bg-sky-500/5")}>
                  <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", meta.tint)}>
                    {meta.icon}
                  </span>
                  <button onClick={() => openNotification(item)} className="min-w-0 flex-1 text-left">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="font-medium uppercase tracking-wide">{meta.label}</span>
                      {d.course && <span className="rounded bg-muted px-1.5 py-0.5">{d.course}</span>}
                      <span>{timeAgo(item.inserted_at)}</span>
                    </div>
                    <div className={cn("mt-1", !item.read_at && "font-semibold")}>{d.title}</div>
                    {d.detail && <div className="mt-1 text-sm text-muted-foreground">{d.detail}</div>}
                    {actor && "name" in actor && actor.name && (
                      <div className="mt-2 text-xs text-muted-foreground">by {String(actor.name)}</div>
                    )}
                  </button>
                  <div className="flex shrink-0 flex-col gap-1 text-xs">
                    <button
                      onClick={() => (item.read_at ? feedClient.markAsUnread(item) : feedClient.markAsRead(item))}
                      className="rounded px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      {item.read_at ? "Mark unread" : "Mark read"}
                    </button>
                    {!item.archived_at && (
                      <button
                        onClick={() => feedClient.markAsArchived(item)}
                        className="rounded px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        Archive
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

// ─── Mount points the sidebar renders ────────────────────────────────────────

/** Sits in the sidebar header next to "Cadence". */
export function FeedHeaderSlot({ variant, enabled }: { variant: string; enabled: boolean }) {
  if (!enabled) return null;
  if (variant === "A") return <VariantABell />;
  if (variant === "B") return <VariantBBell />;
  return null;
}

/** Sits in the sidebar nav list. */
export function FeedNavSlot({ variant, enabled }: { variant: string; enabled: boolean }) {
  if (!enabled || variant !== "C") return null;
  return <VariantCNavItem />;
}
