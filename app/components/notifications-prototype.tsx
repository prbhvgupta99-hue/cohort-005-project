// PROTOTYPE ONLY — throwaway UI for the wayfinder ticket
// "What do Notifications look like in Cadence?".
// Three variants of the Notifications surface, switchable via `?variant=`
// on every page inside layout.app.tsx:
//   A — bell in the sidebar header, popover feed
//   B — "Notifications" sidebar nav item with count, full feed page
//   C — top header bar bell, slide-over drawer (open = seen, click = read)
// Feed data is mocked in memory from the catalogue; nothing is persisted.
import { useState } from "react";
import { NavLink, useNavigate, useSearchParams } from "react-router";
import {
  Bell,
  CheckCheck,
  Receipt,
  MessageSquare,
  MessageSquareReply,
  UserPlus,
  X,
  Archive,
} from "lucide-react";
import { cn } from "~/lib/utils";

export const NOTIFICATION_VARIANTS = [
  { key: "A", name: "Sidebar bell + popover" },
  { key: "B", name: "Nav item + feed page" },
  { key: "C", name: "Header bell + drawer" },
];

export type PrototypeNotificationContext = {
  courseSlug: string;
  courseTitle: string;
  lessonId: number;
  lessonTitle: string;
};

type Kind =
  | "refund-approved"
  | "refund-declined"
  | "refund-requested"
  | "seat-claimed"
  | "question"
  | "reply";

export type MockNotification = {
  id: string;
  kind: Kind;
  title: string;
  detail?: string;
  to: string;
  when: string;
};

const KIND_ICON: Record<Kind, React.ReactNode> = {
  "refund-approved": <Receipt className="size-4 text-emerald-600" />,
  "refund-declined": <Receipt className="size-4 text-rose-600" />,
  "refund-requested": <Receipt className="size-4 text-amber-600" />,
  "seat-claimed": <UserPlus className="size-4 text-sky-600" />,
  question: <MessageSquare className="size-4 text-violet-600" />,
  reply: <MessageSquareReply className="size-4 text-violet-600" />,
};

const KIND_LABEL: Record<Kind, string> = {
  "refund-approved": "Refund",
  "refund-declined": "Refund",
  "refund-requested": "Refund Request",
  "seat-claimed": "Team",
  question: "Question",
  reply: "Reply",
};

// One feed per kind of viewer, built from the Notification catalogue.
export function buildMockFeed(
  role: string | null,
  isTeamAdmin: boolean,
  ctx: PrototypeNotificationContext | null
): MockNotification[] {
  if (!role || !ctx) return [];
  const lesson = `/courses/${ctx.courseSlug}/lessons/${ctx.lessonId}`;
  const feed: MockNotification[] = [];

  if (role === "admin") {
    feed.push(
      {
        id: "adm-1",
        kind: "refund-requested",
        title: `Sam Rivera requested a refund for ${ctx.courseTitle}`,
        detail: "“The pace was too fast for me.”",
        to: "/admin/refunds",
        when: "12m ago",
      },
      {
        id: "adm-2",
        kind: "refund-requested",
        title: `Acme Co (Team Licence) requested a refund for ${ctx.courseTitle}`,
        detail: "Already decided by another Platform Admin — still shown here.",
        to: "/admin/refunds",
        when: "Yesterday",
      }
    );
  }
  if (role === "instructor") {
    feed.push(
      {
        id: "ins-1",
        kind: "question",
        title: `Sam Rivera asked a Question on “${ctx.lessonTitle}”`,
        detail: "“Why does the second example re-render twice?”",
        to: lesson,
        when: "5m ago",
      },
      {
        id: "ins-2",
        kind: "question",
        title: `Mei Tanaka asked a Question on “${ctx.lessonTitle}”`,
        detail: "“Is there a transcript for this video?”",
        to: lesson,
        when: "3d ago",
      }
    );
  }
  if (isTeamAdmin) {
    feed.push(
      {
        id: "tad-1",
        kind: "seat-claimed",
        title: `Leo Martins claimed a Seat on ${ctx.courseTitle}`,
        detail: "3 Unclaimed Seats left",
        to: "/team",
        when: "1h ago",
      },
      {
        id: "tad-2",
        kind: "refund-declined",
        title: `Your Refund Request for ${ctx.courseTitle} (Team Licence) was declined`,
        detail: "“More than half the Seats have already been claimed.”",
        to: "/settings",
        when: "2d ago",
      }
    );
  }
  if (role === "student") {
    feed.push(
      {
        id: "stu-1",
        kind: "reply",
        title: `Priya Shah replied to your Question on “${ctx.lessonTitle}”`,
        detail: "“Good catch — it's StrictMode in development.”",
        to: lesson,
        when: "20m ago",
      },
      {
        id: "stu-2",
        kind: "refund-approved",
        title: `Your Refund Request for ${ctx.courseTitle} was approved`,
        detail: "“Refunded in full — sorry it wasn't the right fit.”",
        to: "/settings",
        when: "Yesterday",
      }
    );
  }
  return feed;
}

// ---- in-memory state shared by all variants ----

export function useNotificationsPrototype(feed: MockNotification[]) {
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [archivedIds, setArchivedIds] = useState<Set<string>>(new Set());
  const [seenIds, setSeenIds] = useState<Set<string>>(new Set());
  const visible = feed.filter((n) => !archivedIds.has(n.id));
  return {
    feed: visible,
    isRead: (id: string) => readIds.has(id),
    unreadCount: visible.filter((n) => !readIds.has(n.id)).length,
    unseenCount: visible.filter((n) => !seenIds.has(n.id) && !readIds.has(n.id))
      .length,
    markRead: (id: string) => setReadIds((s) => new Set(s).add(id)),
    markUnread: (id: string) =>
      setReadIds((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      }),
    markAllRead: () => setReadIds(new Set(feed.map((n) => n.id))),
    markAllSeen: () => setSeenIds(new Set(feed.map((n) => n.id))),
    archive: (id: string) => setArchivedIds((s) => new Set(s).add(id)),
    reset: () => {
      setReadIds(new Set());
      setArchivedIds(new Set());
      setSeenIds(new Set());
    },
  };
}

export type NotificationsState = ReturnType<typeof useNotificationsPrototype>;

function useOpen(variant: string) {
  const navigate = useNavigate();
  return (n: MockNotification, state: NotificationsState) => {
    state.markRead(n.id);
    navigate(`${n.to}?variant=${variant}`);
  };
}

function Badge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-semibold text-white">
      {count > 9 ? "9+" : count}
    </span>
  );
}

function NotificationRow({
  n,
  read,
  onOpen,
  actions,
}: {
  n: MockNotification;
  read: boolean;
  onOpen: () => void;
  actions?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "group flex gap-3 border-b px-4 py-3 last:border-b-0",
        !read && "bg-sky-50/60 dark:bg-sky-950/30"
      )}
    >
      <div className="mt-0.5 shrink-0">{KIND_ICON[n.kind]}</div>
      <button onClick={onOpen} className="min-w-0 flex-1 text-left">
        <div className={cn("text-sm", !read && "font-semibold")}>{n.title}</div>
        {n.detail && (
          <div className="mt-0.5 truncate text-sm text-muted-foreground">
            {n.detail}
          </div>
        )}
        <div className="mt-1 text-xs text-muted-foreground">
          {KIND_LABEL[n.kind]} · {n.when} · opens{" "}
          <span className="font-mono">{n.to}</span>
        </div>
      </button>
      <div className="flex shrink-0 items-start gap-1">
        {!read && <span className="mt-1.5 size-2 rounded-full bg-sky-600" />}
        {actions}
      </div>
    </div>
  );
}

function EmptyFeed() {
  return (
    <div className="px-4 py-10 text-center text-sm text-muted-foreground">
      You're all caught up.
    </div>
  );
}

// ---- Variant A: bell in the sidebar header, popover ----

export function VariantABell({ state }: { state: NotificationsState }) {
  const [open, setOpen] = useState(false);
  const openItem = useOpen("A");
  return (
    <>
      <button
        aria-label="Notifications"
        onClick={() => setOpen((o) => !o)}
        className="relative ml-auto rounded-md p-1.5 text-sidebar-foreground/70 hover:bg-sidebar-accent"
      >
        <Bell className="size-4" />
        <Badge count={state.unreadCount} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="fixed left-[13.5rem] top-2 z-50 w-96 overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-xl">
            <div className="flex items-center justify-between border-b px-4 py-2.5">
              <span className="text-sm font-semibold">Notifications</span>
              <button
                onClick={state.markAllRead}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <CheckCheck className="size-3.5" /> Mark all as read
              </button>
            </div>
            <div className="max-h-[28rem] overflow-y-auto">
              {state.feed.length === 0 ? (
                <EmptyFeed />
              ) : (
                state.feed.map((n) => (
                  <NotificationRow
                    key={n.id}
                    n={n}
                    read={state.isRead(n.id)}
                    onOpen={() => {
                      setOpen(false);
                      openItem(n, state);
                    }}
                  />
                ))
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}

// ---- Variant B: sidebar nav item + full feed page ----

export function VariantBNavItem({ state }: { state: NotificationsState }) {
  return (
    <NavLink
      to="/prototype/notifications?variant=B"
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
          isActive
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        )
      }
    >
      <Bell className="size-4" />
      Notifications
      {state.unreadCount > 0 && (
        <span className="ml-auto rounded-full bg-rose-600 px-2 py-0.5 text-xs font-semibold text-white">
          {state.unreadCount}
        </span>
      )}
    </NavLink>
  );
}

export function VariantBFeedPage({ state }: { state: NotificationsState }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const filter = searchParams.get("filter") ?? "all";
  const openItem = useOpen("B");
  const items =
    filter === "unread"
      ? state.feed.filter((n) => !state.isRead(n.id))
      : state.feed;

  function setFilter(f: string) {
    const p = new URLSearchParams(searchParams);
    p.set("filter", f);
    setSearchParams(p, { replace: true });
  }

  return (
    <div className="mx-auto max-w-3xl p-8">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold">Notifications</h1>
          <p className="text-sm text-muted-foreground">
            {state.unreadCount} unread
          </p>
        </div>
        <button
          onClick={state.markAllRead}
          className="flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm hover:bg-accent"
        >
          <CheckCheck className="size-4" /> Mark all as read
        </button>
      </div>
      <div className="mb-3 flex gap-1">
        {["all", "unread"].map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={cn(
              "rounded-md px-3 py-1 text-sm capitalize",
              filter === f ? "bg-accent font-medium" : "text-muted-foreground"
            )}
          >
            {f}
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-lg border">
        {items.length === 0 ? (
          <EmptyFeed />
        ) : (
          items.map((n) => {
            const read = state.isRead(n.id);
            return (
              <NotificationRow
                key={n.id}
                n={n}
                read={read}
                onOpen={() => openItem(n, state)}
                actions={
                  <button
                    onClick={() =>
                      read ? state.markUnread(n.id) : state.markRead(n.id)
                    }
                    className="rounded px-2 py-0.5 text-xs text-muted-foreground opacity-0 hover:bg-accent group-hover:opacity-100"
                  >
                    Mark {read ? "unread" : "read"}
                  </button>
                }
              />
            );
          })
        )}
      </div>
    </div>
  );
}

// ---- Variant C: header bar bell + slide-over drawer ----

export function VariantCHeader({ state }: { state: NotificationsState }) {
  const [open, setOpen] = useState(false);
  const openItem = useOpen("C");
  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-end border-b bg-background/90 px-6 backdrop-blur">
        <button
          aria-label="Notifications"
          onClick={() => {
            setOpen(true);
            state.markAllSeen();
          }}
          className="relative rounded-md p-2 hover:bg-accent"
        >
          <Bell className="size-5" />
          <Badge count={state.unseenCount} />
        </button>
      </header>
      {open && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/20"
            onClick={() => setOpen(false)}
          />
          <aside className="fixed inset-y-0 right-0 z-50 flex w-[26rem] flex-col border-l bg-background shadow-2xl">
            <div className="flex h-14 items-center justify-between border-b px-4">
              <span className="font-semibold">Notifications</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={state.markAllRead}
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  <CheckCheck className="size-3.5" /> Mark all as read
                </button>
                <button
                  aria-label="Close"
                  onClick={() => setOpen(false)}
                  className="rounded p-1 hover:bg-accent"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto">
              {state.feed.length === 0 ? (
                <EmptyFeed />
              ) : (
                state.feed.map((n) => (
                  <NotificationRow
                    key={n.id}
                    n={n}
                    read={state.isRead(n.id)}
                    onOpen={() => {
                      setOpen(false);
                      openItem(n, state);
                    }}
                    actions={
                      <button
                        aria-label="Archive"
                        onClick={() => state.archive(n.id)}
                        className="rounded p-1 text-muted-foreground opacity-0 hover:bg-accent group-hover:opacity-100"
                      >
                        <Archive className="size-3.5" />
                      </button>
                    }
                  />
                ))
              )}
            </div>
          </aside>
        </>
      )}
    </>
  );
}

// ---- surfaced state (rule: render the full state on every switch) ----

export function PrototypeStatePanel({
  variant,
  viewer,
  state,
}: {
  variant: string;
  viewer: string;
  state: NotificationsState;
}) {
  if (import.meta.env.PROD) return null;
  return (
    <div className="fixed bottom-16 left-1/2 z-[100] -translate-x-1/2 rounded-md bg-black/85 px-3 py-1.5 font-mono text-xs text-white">
      variant={variant} · viewer={viewer} · items={state.feed.length} ·
      unread={state.unreadCount}
      {variant === "C" && ` · unseen=${state.unseenCount}`} ·{" "}
      <button onClick={state.reset} className="underline">
        reset
      </button>
    </div>
  );
}
