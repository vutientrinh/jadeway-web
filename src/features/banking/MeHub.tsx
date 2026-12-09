import {
  Bell,
  ChevronRight,
  CircleHelp,
  Eye,
  EyeOff,
  LogOut,
  MapPin,
  ShieldCheck,
  User as UserIcon,
  WalletCards,
} from "lucide-react";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Money } from "../../components/shared";
import { Button, IconButton } from "../../components/ui/button";
import { ThemeSwitch } from "../../components/layout/ThemeSwitch";
import { useOrderSummary, useUnreadCount } from "../commerce/api";
import type { OrderSummary } from "../commerce/types";
import { useAuth } from "./AuthContext";
import { request } from "./client";
import type { Wallet } from "./types";
import { useBalanceVisibility } from "./useBalanceVisibility";

const orderStrip: {
  key: keyof OrderSummary;
  label: string;
  status: string;
}[] = [
  { key: "toPay", label: "To pay", status: "TO_PAY" },
  { key: "toShip", label: "To ship", status: "TO_SHIP" },
  { key: "toReceive", label: "To receive", status: "SHIPPING" },
  { key: "toConfirm", label: "To confirm", status: "DELIVERED" },
];

function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "U"
  );
}

const rowClass =
  "flex min-h-14 items-center gap-3 px-4 py-3 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-3";

function Row({
  to,
  icon,
  label,
  detail,
  ariaLabel,
}: {
  to: string;
  icon: ReactNode;
  label: string;
  detail?: ReactNode;
  ariaLabel?: string;
}) {
  return (
    <li>
      <Link to={to} aria-label={ariaLabel} className={rowClass}>
        <span aria-hidden="true" className="text-muted-foreground">
          {icon}
        </span>
        <span className="flex-1 font-medium">{label}</span>
        {detail}
        <ChevronRight
          size={18}
          aria-hidden="true"
          className="text-muted-foreground"
        />
      </Link>
    </li>
  );
}

/** Mobile-first list of full-bleed rows: no card grid (TASK-035 A, P2.4 / P2.8). */
export default function MeHub() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [balanceVisible, setBalanceVisible] = useBalanceVisibility();
  const verified = (user?.kycTier ?? 0) > 0;
  const summary = useOrderSummary();
  const unread = useUnreadCount();
  const wallet = useQuery({
    queryKey: ["wallet", "me"],
    queryFn: () => request<Wallet>("/wallets/me"),
    enabled: verified,
  });
  const unreadCount = unread.data?.count ?? 0;

  // Old links used state tabs (`/me?tab=addresses`).
  const legacy = params.get("tab");
  if (legacy === "addresses") return <Navigate to="/me/addresses" replace />;
  if (legacy === "verification") return <Navigate to="/me/verify" replace />;

  return (
    <div className="space-y-6 pb-8">
      <h1 className="sr-only">Account</h1>
      <header className="flex flex-wrap items-center gap-4">
        <div
          aria-hidden="true"
          className="grid size-16 shrink-0 place-items-center rounded-full bg-primary/10 text-xl font-semibold text-primary"
        >
          {initials(user?.fullName ?? "")}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-2xl font-semibold">
            {user?.fullName || "Your account"}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {user?.phone} · Tier {user?.kycTier ?? 0}
          </p>
        </div>
      </header>

      <section aria-labelledby="hub-orders">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 id="hub-orders" className="text-base font-semibold">
            My orders
          </h2>
          <Link to="/me/orders" className="text-sm text-primary underline">
            View all
          </Link>
        </div>
        <ul className="-mx-4 grid grid-cols-4 divide-x divide-border border-y border-border sm:mx-0">
          {orderStrip.map((item) => {
            const count = summary.data?.[item.key];
            return (
              <li key={item.key}>
                <Link
                  to={`/me/orders?status=${item.status}`}
                  aria-label={
                    count === undefined
                      ? item.label
                      : `${item.label} (${count} ${count === 1 ? "order" : "orders"})`
                  }
                  className="flex min-h-20 flex-col items-center justify-center gap-1 px-1 py-3 text-center text-xs hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                >
                  <span
                    aria-hidden="true"
                    className="text-xl font-semibold tabular-nums"
                  >
                    {summary.isError ? "–" : (count ?? "…")}
                  </span>
                  <span aria-hidden="true">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="hub-wallet">
        <h2 id="hub-wallet" className="mb-2 text-base font-semibold">
          Wallet
        </h2>
        <div className="-mx-4 border-y border-border px-4 py-3 sm:mx-0 sm:px-3">
          {verified ? (
            <>
              <div className="flex items-center gap-2">
                <WalletCards
                  size={20}
                  aria-hidden="true"
                  className="text-muted-foreground"
                />
                <p
                  className="flex-1 text-lg font-semibold"
                  aria-label={balanceVisible ? undefined : "Balance hidden"}
                >
                  {wallet.data ? (
                    balanceVisible ? (
                      <Money amount={wallet.data.availableBalance} />
                    ) : (
                      "••••••"
                    )
                  ) : wallet.isError ? (
                    <span className="text-sm font-normal text-muted-foreground">
                      Balance unavailable
                    </span>
                  ) : (
                    <span
                      aria-label="Loading balance"
                      className="inline-block h-5 w-24 rounded skeleton"
                    />
                  )}
                </p>
                <IconButton
                  variant="ghost"
                  aria-label={balanceVisible ? "Hide balance" : "Show balance"}
                  aria-pressed={balanceVisible}
                  onClick={() => setBalanceVisible(!balanceVisible)}
                >
                  {balanceVisible ? <EyeOff size={18} /> : <Eye size={18} />}
                </IconButton>
              </div>
              <div className="mt-2 flex gap-2">
                <Link
                  to="/wallet/top-up"
                  className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90"
                >
                  Top up
                </Link>
                <Link
                  to="/wallet/send"
                  className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md border border-input px-4 text-sm font-medium hover:bg-muted"
                >
                  Send
                </Link>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Verify your identity to open your wallet.{" "}
              <Link to="/me/verify" className="text-primary underline">
                Verify now
              </Link>
            </p>
          )}
        </div>
      </section>

      <section aria-labelledby="hub-settings">
        <h2 id="hub-settings" className="mb-2 text-base font-semibold">
          Account
        </h2>
        <ul className="-mx-4 divide-y divide-border border-y border-border sm:mx-0">
          <Row
            to="/me/profile"
            icon={<UserIcon size={20} />}
            label="Profile"
            detail={
              <span className="hidden text-muted-foreground sm:inline">
                Name, email, password
              </span>
            }
          />
          <Row
            to="/me/addresses"
            icon={<MapPin size={20} />}
            label="Addresses"
          />
          <Row
            to="/me/verify"
            icon={<ShieldCheck size={20} />}
            label="Verification"
            detail={
              <span className="text-muted-foreground">
                {verified ? "Verified" : "Not verified"}
              </span>
            }
          />
          <Row
            to="/notifications"
            icon={<Bell size={20} />}
            label="Notifications"
            ariaLabel={
              unreadCount > 0
                ? `Notifications, ${unreadCount} unread`
                : "Notifications"
            }
            detail={
              unreadCount > 0 ? (
                <span
                  aria-hidden="true"
                  className="min-w-6 rounded-full bg-primary px-1.5 text-center text-xs font-medium tabular-nums text-primary-foreground"
                >
                  {unreadCount}
                </span>
              ) : undefined
            }
          />
          <li className="flex min-h-14 items-center gap-3 px-4 py-1 text-sm sm:px-3">
            <span className="flex-1 font-medium">Theme</span>
            <ThemeSwitch variant="inline" />
          </li>
          <Row to="/help" icon={<CircleHelp size={20} />} label="Help" />
          <li>
            <Button
              variant="ghost"
              onClick={() =>
                void signOut().finally(() => navigate("/", { replace: true }))
              }
              className={`${rowClass} h-auto w-full justify-start rounded-none text-left text-primary`}
            >
              <LogOut size={20} aria-hidden="true" />
              <span className="flex-1 font-medium">Sign out</span>
            </Button>
          </li>
        </ul>
      </section>
    </div>
  );
}
