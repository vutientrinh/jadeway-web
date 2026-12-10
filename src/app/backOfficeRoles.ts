import {
  Activity,
  Banknote,
  CircleAlert,
  FileBarChart,
  Search,
  BellRing,
  BookOpenCheck,
  CreditCard,
  FolderTree,
  LayoutDashboard,
  Package,
  RotateCcw,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  UserRound,
  Users,
  WalletCards,
  ArrowLeftRight,
  type LucideIcon,
} from "lucide-react";

/**
 * Back office access, in one place (TASK-033, DESIGN-PLAN-v2 §9).
 *
 * `ACCESS` says which staff roles may open which `/admin/...` path and what the sidebar shows for each role.
 * The shell reads it for the route guard, the nav, the role chip and the command palette. To add a screen,
 * add a row here; do not check roles inside pages.
 */
export type StaffRole = "ADMIN" | "FINANCE" | "SUPPORT";

/** Order matters: a person with several roles lands on the first one they hold. */
export const STAFF_ROLES: readonly StaffRole[] = [
  "ADMIN",
  "FINANCE",
  "SUPPORT",
];

export const ROLE_META: Record<
  StaffRole,
  { label: string; description: string; chip: string }
> = {
  ADMIN: {
    label: "Admin",
    description: "Users, sellers, moderation and system health",
    chip: "border-primary/30 bg-primary-soft text-primary",
  },
  FINANCE: {
    label: "Finance",
    description: "Ledger, wallets, payments and refunds",
    chip: "border-success/30 bg-success/10 text-success",
  },
  SUPPORT: {
    label: "Support",
    description: "Customers, orders, returns and disputes",
    chip: "border-warning/30 bg-warning/10 text-warning",
  },
};

type PerRole<T> = T | Partial<Record<StaffRole, T>>;

export interface AccessEntry {
  /** Absolute path. It covers itself and everything below it, except `exact` entries. */
  path: string;
  /** Roles that may open it. */
  roles: readonly StaffRole[];
  /** Match this path only, not its children (the home page). */
  exact?: boolean;
  /** Sidebar entry. Leave out for pages reached from elsewhere (detail pages, forms). */
  nav?: {
    label: PerRole<string>;
    icon: LucideIcon;
    group?: PerRole<string>;
    /** Roles that see the entry; defaults to `roles`. */
    roles?: readonly StaffRole[];
  };
}

const ALL = STAFF_ROLES;

export const ACCESS: readonly AccessEntry[] = [
  {
    path: "/admin",
    exact: true,
    roles: ALL,
    nav: { label: "Home", icon: LayoutDashboard },
  },

  // Marketplace
  {
    path: "/admin/marketplace/customers",
    roles: ["ADMIN", "SUPPORT"],
    nav: { label: "Shoppers", icon: UserRound, group: "People" },
  },
  {
    path: "/admin/marketplace/sellers",
    roles: ["ADMIN"],
    nav: { label: "Sellers", icon: Store, group: "People" },
  },
  {
    path: "/admin/marketplace/moderation",
    roles: ["ADMIN"],
    nav: { label: "Moderation", icon: ShieldCheck, group: "Catalog" },
  },
  {
    path: "/admin/marketplace/categories",
    roles: ["ADMIN", "FINANCE"],
    nav: {
      label: { FINANCE: "Fees & commission", ADMIN: "Categories" },
      icon: FolderTree,
      group: { ADMIN: "Catalog", FINANCE: "Money" },
    },
  },
  // Lookup comes first in the Support group.
  {
    path: "/admin/support/lookup",
    roles: ["ADMIN", "SUPPORT"],
    nav: {
      label: "Lookup",
      icon: Search,
      group: "Support",
      roles: ["SUPPORT"],
    },
  },
  {
    path: "/admin/marketplace/orders",
    roles: ["ADMIN", "SUPPORT"],
    nav: {
      label: "Marketplace orders",
      icon: ShoppingBag,
      group: { ADMIN: "Catalog", SUPPORT: "Support" },
    },
  },
  {
    // Finance opens a return from its refunds list, but it is not in their sidebar.
    path: "/admin/marketplace/returns",
    roles: ["ADMIN", "SUPPORT", "FINANCE"],
    nav: {
      label: { SUPPORT: "Returns & disputes", ADMIN: "Returns" },
      icon: RotateCcw,
      group: { ADMIN: "Catalog", SUPPORT: "Support" },
      roles: ["ADMIN", "SUPPORT"],
    },
  },

  // Money
  {
    path: "/admin/payments",
    roles: ["ADMIN", "FINANCE"],
    nav: {
      label: "Payments",
      icon: CreditCard,
      group: { ADMIN: "Payments (legacy)", FINANCE: "Money" },
    },
  },
  {
    path: "/admin/wallets",
    roles: ["FINANCE"],
    nav: { label: "Wallets", icon: WalletCards, group: "Money" },
  },
  {
    path: "/admin/transfers",
    roles: ["FINANCE"],
    nav: { label: "Top-ups & transfers", icon: ArrowLeftRight, group: "Money" },
  },
  {
    // Ledger = ADMIN + FINANCE (Lead decision); the sidebar entry stays with Finance.
    path: "/admin/ledger",
    roles: ["ADMIN", "FINANCE"],
    nav: {
      label: "Ledger explorer",
      icon: BookOpenCheck,
      group: "Money",
      roles: ["FINANCE"],
    },
  },

  // Payment console kept by decision G14
  {
    path: "/admin/customers",
    roles: ["ADMIN"],
    nav: { label: "Customers", icon: Users, group: "Payments (legacy)" },
  },
  {
    path: "/admin/products",
    roles: ["ADMIN"],
    nav: { label: "Products", icon: Package, group: "Payments (legacy)" },
  },
  {
    path: "/admin/orders",
    roles: ["ADMIN"],
    nav: { label: "Orders", icon: ShoppingCart, group: "Payments (legacy)" },
  },

  // System
  {
    path: "/admin/events",
    roles: ["ADMIN"],
    nav: { label: "Event monitor", icon: Activity, group: "System" },
  },
  {
    path: "/admin/audit",
    roles: ["ADMIN"],
    nav: { label: "Audit log", icon: ScrollText, group: "System" },
  },
  {
    path: "/admin/notifications",
    roles: ALL,
    nav: {
      label: "Notifications",
      icon: BellRing,
      group: { ADMIN: "System", FINANCE: "Money", SUPPORT: "Support" },
    },
  },
  {
    path: "/admin/settings",
    roles: ALL,
    nav: { label: "Settings", icon: Settings, group: "System" },
  },
  { path: "/admin/profile", roles: ALL },

  // Support and finance screens (TASK-033 B). Admin may open them, but only the owning role sees the nav entry.
  {
    path: "/admin/finance/refunds",
    roles: ["ADMIN", "FINANCE"],
    nav: {
      label: "Refunds",
      icon: Banknote,
      group: "Money",
      roles: ["FINANCE"],
    },
  },
  {
    path: "/admin/finance/payments",
    roles: ["ADMIN", "FINANCE"],
    nav: {
      label: "Failed payments",
      icon: CircleAlert,
      group: "Money",
      roles: ["FINANCE"],
    },
  },
  {
    path: "/admin/finance/reports",
    roles: ["ADMIN", "FINANCE"],
    nav: {
      label: "Reports",
      icon: FileBarChart,
      group: "Money",
      roles: ["FINANCE"],
    },
  },

  // Screens built by fe-dev-3 live under these prefixes; add their own rows above the prefix row.
  { path: "/admin/support", roles: ["SUPPORT"] },
  { path: "/admin/finance", roles: ["FINANCE"] },
];

const pick = <T>(value: PerRole<T>, role: StaffRole): T | undefined =>
  typeof value === "object" && value !== null
    ? (value as Partial<Record<StaffRole, T>>)[role]
    : (value as T);

/** The staff roles in a user's role list, in `STAFF_ROLES` order. */
export function staffRolesOf(roles: readonly string[] | undefined) {
  return STAFF_ROLES.filter((role) => roles?.includes(role));
}

export function isStaff(roles: readonly string[] | undefined) {
  return staffRolesOf(roles).length > 0;
}

/** The role whose home and chip a person sees first. */
export function primaryRole(roles: readonly string[] | undefined) {
  return staffRolesOf(roles)[0];
}

const normalise = (pathname: string) =>
  pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;

/** The most specific row for a path, or undefined for a path the table does not know (it shows "not found"). */
export function accessFor(pathname: string): AccessEntry | undefined {
  const path = normalise(pathname);
  let best: AccessEntry | undefined;
  for (const entry of ACCESS) {
    const hit = entry.exact
      ? path === entry.path
      : path === entry.path || path.startsWith(`${entry.path}/`);
    if (hit && (!best || entry.path.length > best.path.length)) best = entry;
  }
  return best;
}

/** Can any of these roles open this path? Unknown paths are allowed: they render "not found" and load nothing. */
export function canOpen(
  roles: readonly string[] | undefined,
  pathname: string,
) {
  const entry = accessFor(pathname);
  if (!entry) return true;
  return staffRolesOf(roles).some((role) => entry.roles.includes(role));
}

export interface NavLinkItem {
  to: string;
  label: string;
  icon: LucideIcon;
  group: string;
}

/** Sidebar entries for a set of roles; people with several roles see the union, grouped in table order. */
export function navFor(roles: readonly string[] | undefined): NavLinkItem[] {
  const mine = staffRolesOf(roles);
  const items: NavLinkItem[] = [];
  for (const entry of ACCESS) {
    if (!entry.nav) continue;
    const role = mine.find((r) =>
      (entry.nav!.roles ?? entry.roles).includes(r),
    );
    if (!role) continue;
    items.push({
      to: entry.path,
      label: pick(entry.nav.label, role) ?? "",
      icon: entry.nav.icon,
      group: pick(entry.nav.group ?? "", role) ?? "",
    });
  }
  // Keep each group together while preserving the table order inside it.
  const order: string[] = [];
  for (const item of items)
    if (!order.includes(item.group)) order.push(item.group);
  return order.flatMap((group) => items.filter((item) => item.group === group));
}
