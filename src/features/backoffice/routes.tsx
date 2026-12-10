import type { ComponentType } from "react";
import {
  Banknote,
  Bell,
  CircleAlert,
  FileBarChart,
  Search,
  type LucideIcon,
} from "lucide-react";
import type { RouteObject } from "react-router-dom";

const page = (load: () => Promise<{ default: ComponentType }>) => async () => ({
  Component: (await load()).default,
});

/**
 * Back-office routes for support, finance and staff notifications (TASK-033 B).
 * Paths are relative to `/admin`: mount them as children of the admin shell route behind the role guard.
 */
export const backofficeRoutes: RouteObject[] = [
  {
    path: "support/lookup",
    lazy: page(() => import("./pages/SupportLookupPage")),
  },
  {
    path: "finance/refunds",
    lazy: page(() => import("./pages/FinanceRefundsPage")),
  },
  {
    path: "finance/refunds/:id",
    lazy: page(() => import("./pages/FinanceRefundDetailPage")),
  },
  {
    path: "finance/payments",
    lazy: page(() => import("./pages/FinancePaymentsPage")),
  },
  {
    path: "finance/payments/:id",
    lazy: page(() => import("./pages/FinancePaymentDetailPage")),
  },
  {
    path: "finance/reports",
    lazy: page(() => import("./pages/FinanceReportPage")),
  },
  {
    path: "notifications",
    lazy: page(() => import("./pages/StaffNotificationsPage")),
  },
];

export interface BackofficeNavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

/** Sidebar entries by group, for the role map (fe-dev decides which role shows which group). */
export const supportNav: BackofficeNavItem[] = [
  { to: "/admin/support/lookup", label: "Lookup", icon: Search },
];
export const financeNav: BackofficeNavItem[] = [
  { to: "/admin/finance/refunds", label: "Refunds", icon: Banknote },
  {
    to: "/admin/finance/payments",
    label: "Failed payments",
    icon: CircleAlert,
  },
  { to: "/admin/finance/reports", label: "Reports", icon: FileBarChart },
];
export const notificationsNav: BackofficeNavItem = {
  to: "/admin/notifications",
  label: "Notifications",
  icon: Bell,
};
