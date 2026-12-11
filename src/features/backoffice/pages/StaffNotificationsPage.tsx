import { Link } from "react-router-dom";
import { ErrorState, PageHeader } from "../../../components/shared";
import { Illustration } from "../../../components/brand/Illustration";
import { Button } from "../../../components/ui/button";
import { useMarkStaffNotificationsRead, useStaffNotifications } from "../api";
import type { StaffNotification } from "../types";
import { UnreadDot } from "@/components/UnreadDot";

const formatTime = (iso: string) =>
  new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));

/** Same split as the shopper page: today first, everything older below. */
function groupByDay(items: StaffNotification[], now = new Date()) {
  const today = now.toDateString();
  return {
    today: items.filter((i) => new Date(i.createdAt).toDateString() === today),
    earlier: items.filter(
      (i) => new Date(i.createdAt).toDateString() !== today,
    ),
  };
}

/** A-51 Staff notifications: what needs this role's attention, with mark as read. */
export default function StaffNotificationsPage() {
  const list = useStaffNotifications({ size: 50 });
  const markRead = useMarkStaffNotificationsRead();
  const items = list.data?.content ?? [];
  const unread = items.filter((i) => !i.readAt).length;
  const groups = groupByDay(items);
  const renderGroup = (label: string, rows: StaffNotification[]) =>
    rows.length === 0 ? null : (
      <section aria-label={label} className="mt-6">
        <h2 className="text-sm font-semibold text-muted-foreground">{label}</h2>
        <ul className="mt-2 divide-y divide-border overflow-hidden rounded-lg border border-border">
          {rows.map((item) => (
            <li key={item.id}>
              <Link
                to={item.href}
                onClick={() => {
                  if (!item.readAt) markRead.mutate({ ids: [item.id] });
                }}
                className={`flex min-h-14 items-start gap-3 p-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${item.readAt ? "hover:bg-muted" : "bg-primary-soft hover:bg-primary/15"}`}
              >
                <UnreadDot unread={!item.readAt} />
                <span className="min-w-0 flex-1">
                  <span
                    className={`block ${item.readAt ? "" : "font-semibold"}`}
                  >
                    {!item.readAt && <span className="sr-only">Unread: </span>}
                    {item.title}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {item.body}
                  </span>
                </span>
                <time
                  dateTime={item.createdAt}
                  className="shrink-0 text-xs text-muted-foreground"
                >
                  {formatTime(item.createdAt)}
                </time>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );
  return (
    <>
      <PageHeader
        title="Notifications"
        description="Work waiting for your role. Opening an item marks it as read."
        action={
          unread > 0 ? (
            <Button
              variant="secondary"
              disabled={markRead.isPending}
              onClick={() => markRead.mutate({ all: true })}
            >
              Mark all read
            </Button>
          ) : undefined
        }
      />
      {list.isPending ? (
        <div role="status" aria-label="Loading notifications">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="my-2 h-14 rounded-sm skeleton" />
          ))}
        </div>
      ) : list.isError ? (
        <ErrorState
          message="Couldn’t load notifications."
          retry={() => void list.refetch()}
        />
      ) : items.length === 0 ? (
        <div className="mt-8 text-center">
          <Illustration name="empty-notifications" />
          <p className="mt-2 font-medium">You’re all caught up.</p>
          <p className="text-sm text-muted-foreground">
            Disputes, reviews and payment problems for your role show up here.
          </p>
        </div>
      ) : (
        <>
          {renderGroup("Today", groups.today)}
          {renderGroup("Earlier", groups.earlier)}
        </>
      )}
    </>
  );
}
