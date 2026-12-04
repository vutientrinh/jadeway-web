import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Page } from "../../components/layout/Page";
import { Illustration } from "../../components/brand/Illustration";
import { pageTitle } from "../../config/brand";
import { useMarkNotificationsRead, useNotifications } from "../commerce/api";
import type { ShopperNotification } from "../commerce/types";

function formatTime(iso: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

function groupByDay(items: ShopperNotification[], now = new Date()) {
  const today = now.toDateString();
  return {
    today: items.filter((i) => new Date(i.createdAt).toDateString() === today),
    earlier: items.filter(
      (i) => new Date(i.createdAt).toDateString() !== today,
    ),
  };
}

export default function NotificationsPage() {
  useEffect(() => {
    document.title = pageTitle("Notifications");
  }, []);
  const list = useNotifications({ size: 50 });
  const markRead = useMarkNotificationsRead();
  const items = list.data?.content ?? [];
  const unread = items.filter((i) => !i.readAt).length;
  const groups = groupByDay(items);

  const renderGroup = (label: string, rows: ShopperNotification[]) =>
    rows.length === 0 ? null : (
      <section aria-label={label} className="mt-6">
        <h2 className="text-sm font-semibold text-muted-foreground">{label}</h2>
        <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
          {rows.map((item) => (
            <li key={item.id}>
              <Link
                to={item.href}
                onClick={() => {
                  if (!item.readAt) markRead.mutate({ ids: [item.id] });
                }}
                className="flex min-h-14 items-start gap-3 p-3 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span
                  aria-hidden="true"
                  className={`mt-2 size-2 shrink-0 rounded-full ${item.readAt ? "bg-transparent" : "bg-primary"}`}
                />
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
    <Page width="narrow" className="py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-h1 font-bold tracking-[-0.015em]">Notifications</h1>
        {unread > 0 && (
          <button
            type="button"
            disabled={markRead.isPending}
            onClick={() => markRead.mutate({ all: true })}
            className="min-h-11 rounded px-3 text-sm font-medium text-primary hover:bg-muted"
          >
            Mark all read
          </button>
        )}
      </div>
      {list.isPending ? (
        <div role="status" aria-label="Loading notifications" className="mt-6">
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className="my-2 h-14 animate-pulse rounded bg-muted"
            />
          ))}
        </div>
      ) : list.isError ? (
        <div role="alert" className="mt-6">
          <p className="text-muted-foreground">Couldn’t load notifications.</p>
          <button
            type="button"
            onClick={() => void list.refetch()}
            className="mt-2 min-h-11 font-medium text-primary"
          >
            Retry
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="mt-8 text-center">
          <Illustration name="empty-notifications" />
          <p className="mt-2 font-medium">You’re all caught up.</p>
          <p className="text-sm text-muted-foreground">
            Order, payment and wallet updates will show up here.
          </p>
        </div>
      ) : (
        <>
          {renderGroup("Today", groups.today)}
          {renderGroup("Earlier", groups.earlier)}
        </>
      )}
    </Page>
  );
}
