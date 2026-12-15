import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../components/ui/button";
import type { ShopperNotification } from "../commerce/types";

export function NotificationRow({
  item,
  className,
  pending,
  onRead,
  onNavigate,
  children,
}: {
  item: ShopperNotification;
  className: string;
  pending: boolean;
  onRead: () => void;
  onNavigate?: () => void;
  children: ReactNode;
}) {
  if (item.href === "/wallet/request") {
    return (
      <div className={item.readAt ? undefined : "bg-primary-soft"}>
        <div className={className}>{children}</div>
        {!item.readAt && (
          <Button
            variant="link"
            className="mx-3 mb-2 min-h-11 px-0"
            aria-label={`Mark ${item.title} read`}
            disabled={pending}
            onClick={onRead}
          >
            Mark read
          </Button>
        )}
      </div>
    );
  }
  return (
    <Link
      to={item.href}
      onClick={() => {
        if (!item.readAt) onRead();
        onNavigate?.();
      }}
      className={`${className} focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${item.readAt ? "hover:bg-muted" : "bg-primary-soft hover:bg-primary/15"}`}
    >
      {children}
    </Link>
  );
}
