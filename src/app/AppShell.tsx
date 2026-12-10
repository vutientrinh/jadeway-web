import { Fragment, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  Package,
  ShoppingCart,
  CreditCard,
  Activity,
  Menu,
  PanelLeftClose,
  Search,
  Settings,
  LogOut,
  UserRound,
  SunMoon,
  WalletCards,
  ArrowLeftRight,
  BookOpenCheck,
  ScrollText,
  Plus,
  CornerDownLeft,
} from "lucide-react";
import { api } from "../api/client";
import { Command } from "cmdk";
import { Dialog, DialogContent, DialogTitle } from "../components/ui/dialog";
import { applyTheme, getTheme, type Theme } from "./theme";
import { useAuth } from "../features/banking/AuthContext";
import { useAreaTitle } from "./titles";
import { adminMarketplaceNav } from "../features/admin-marketplace/routes";
import { Page } from "../components/layout/Page";
import { ThemeSwitch } from "../components/layout/ThemeSwitch";
import { Button, IconButton } from "../components/ui/button";
import { PopoverPanel } from "../components/PopoverPanel";
import { cn } from "../lib/utils";
import { fieldBase, fieldHeights } from "../components/ui/field-styles";
import { Logo } from "@/components/brand/Logo";
/** Menu-row look for `Button variant="ghost"` inside a popover panel. */
const menuRow =
  "h-9 w-full justify-start gap-2 px-2.5 font-normal [&_svg]:text-muted-foreground pointer-coarse:h-11";
const breadcrumbLabels: Record<string, string> = {
  customers: "Customers",
  products: "Products",
  orders: "Orders",
  payments: "Payments",
  events: "Event monitor",
  settings: "Settings",
  profile: "Profile",
  new: "New",
  wallets: "Wallets",
  transfers: "Top-ups & transfers",
  ledger: "Ledger explorer",
  journals: "Journal detail",
  audit: "Audit log",
  marketplace: "Marketplace",
  sellers: "Sellers",
  categories: "Categories",
  moderation: "Moderation",
  "marketplace-orders": "Marketplace orders",
};
const dashboardLinks = [["/admin", "Dashboard", LayoutDashboard]] as const;
/** The first-phase payment console (decision G14 keeps it), grouped apart from the marketplace. */
const workspaceLinks = [
  ["/admin/customers", "Customers", Users],
  ["/admin/products", "Products", Package],
  ["/admin/orders", "Orders", ShoppingCart],
  ["/admin/payments", "Payments", CreditCard],
  ["/admin/events", "Event monitor", Activity],
] as const;
const bankingLinks = [
  ["/admin/wallets", "Wallets", WalletCards],
  ["/admin/transfers", "Top-ups & transfers", ArrowLeftRight],
  ["/admin/ledger", "Ledger explorer", BookOpenCheck],
  ["/admin/audit", "Audit log", ScrollText],
  ["/admin/settings", "Limits & settings", Settings],
] as const;
const marketplaceLinks = adminMarketplaceNav.map(
  ({ to, label, icon }) => [to, label, icon] as const,
);
const links = [
  ...dashboardLinks,
  ...workspaceLinks,
  ...marketplaceLinks,
  ...bankingLinks,
];
const marketplaceStart = dashboardLinks.length + workspaceLinks.length;
/** Command K on Apple keyboards, "Ctrl K" everywhere else; the key handler accepts both. */
function searchShortcutLabel() {
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform) ? "\u2318K" : "Ctrl K";
}
export function AppShell() {
  const auth = useAuth();
  useAreaTitle(
    "Admin",
    links.map(([to, label]) => ({ to, label })),
  );
  const [collapsed, setCollapsed] = useState(false),
    [drawer, setDrawer] = useState(false),
    [search, setSearch] = useState(false),
    [q, setQ] = useState(""),
    [results, setResults] = useState<{ label: string; to: string }[]>([]),
    [theme, setTheme] = useState<Theme>(getTheme),
    [user, setUser] = useState(() => auth.user?.fullName || "Staff");
  const navigate = useNavigate(),
    location = useLocation();
  useEffect(() => {
    const refresh = () => setUser(auth.user?.fullName || "Staff");
    window.addEventListener("payment-user-change", refresh);
    return () => window.removeEventListener("payment-user-change", refresh);
  }, [auth.user]);
  useEffect(() => {
    const refresh = () => setTheme(getTheme());
    window.addEventListener("payment-theme-change", refresh);
    return () => window.removeEventListener("payment-theme-change", refresh);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (!search || !q.trim()) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const [c, o, p] = await Promise.all([
          api.GET("/customers", { params: { query: { q, size: 5 } } }),
          api.GET("/orders", { params: { query: { q, size: 5 } } }),
          api.GET("/payments", { params: { query: { size: 100 } } }),
        ]);
        if (active)
          setResults([
            ...(c.data?.content ?? []).map((x) => ({
              label: `Customer: ${x.firstName} ${x.lastName}`,
              to: `/admin/customers/${x.id}`,
            })),
            ...(o.data?.content ?? []).map((x) => ({
              label: `Order: ${x.orderCode}`,
              to: `/admin/orders/${x.id}`,
            })),
            ...(p.data?.content ?? [])
              .filter((x) => x.id.toLowerCase().includes(q.toLowerCase()))
              .slice(0, 5)
              .map((x) => ({
                label: `Payment: ${x.id}`,
                to: `/admin/payments/${x.id}`,
              })),
          ]);
      } catch {
        if (active) setResults([]);
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [q, search]);
  const go = (to: string) => {
    setSearch(false);
    setDrawer(false);
    setQ("");
    navigate(to);
  };
  const nav = (
    <nav aria-label="Main navigation" className="space-y-1">
      {links.map(([to, label, Icon], index) => (
        <Fragment key={to}>
          {index === dashboardLinks.length && (
            <p className="mb-2 mt-6 border-t border-border pt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Payments (legacy)
            </p>
          )}
          {index === marketplaceStart && (
            <p className="mb-2 mt-6 border-t border-border pt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Marketplace
            </p>
          )}
          {index === marketplaceStart + marketplaceLinks.length && (
            <p className="mb-2 mt-6 border-t border-border pt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Banking
            </p>
          )}
          <NavLink
            onClick={() => setDrawer(false)}
            end={to === "/admin"}
            to={to}
            title={label}
            className={({ isActive }) =>
              `flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-sm ${isActive ? "bg-muted text-foreground font-semibold" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`
            }
          >
            <Icon size={18} aria-hidden="true" />
            <span className={collapsed ? "md:hidden" : "md:hidden lg:inline"}>
              {label}
            </span>
          </NavLink>
        </Fragment>
      ))}
    </nav>
  );
  const pageWidth =
    location.pathname.includes("settings") ||
    location.pathname.includes("profile")
      ? "narrow"
      : /\/(wallets|journals|customers|sellers|orders|payments)\/[^/]+$/.test(
            location.pathname,
          )
        ? "content"
        : "wide";
  return (
    <div className="min-h-screen md:flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-background focus:p-3"
      >
        Skip to content
      </a>
      <aside
        className={`hidden shrink-0 border-r border-border bg-background p-4 md:block ${collapsed ? "md:w-16 lg:w-16" : "md:w-16 lg:w-60"}`}
      >
        <div
          className={`mb-6 flex items-center gap-3 ${collapsed ? "flex-col" : "flex-col lg:flex-row lg:justify-between"}`}
        >
          {collapsed ? (
            <Logo showWordmark={false} />
          ) : (
            <>
              <span className="lg:hidden">
                <Logo showWordmark={false} />
              </span>
              <span className="hidden lg:inline-flex">
                <Logo />
              </span>
            </>
          )}
          <IconButton
            aria-label="Toggle sidebar"
            size="sm"
            onClick={() => setCollapsed(!collapsed)}
          >
            <PanelLeftClose size={18} />
          </IconButton>
        </div>
        {nav}
      </aside>
      <Dialog open={drawer} onOpenChange={setDrawer}>
        <DialogContent className="left-0 top-0 h-full w-64 translate-x-0 translate-y-0 rounded-none">
          <DialogTitle className="mb-6">
            <Logo />
          </DialogTitle>
          {nav}
        </DialogContent>
      </Dialog>
      <div className="min-w-0 flex-1">
        <header className="border-b border-border bg-background">
          <Page width="wide" className="flex h-16 items-center gap-3">
            <IconButton
              className="md:hidden"
              aria-label="Open navigation"
              onClick={() => setDrawer(true)}
            >
              <Menu size={20} />
            </IconButton>
            <div className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
              Workspace /{" "}
              {location.pathname === "/admin"
                ? "Dashboard"
                : location.pathname
                    .split("/")
                    .filter((part) => part && part !== "admin")
                    .map((part, index, parts) =>
                      /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(part)
                        ? parts[index - 1] === "wallets"
                          ? "Wallet detail"
                          : parts[index - 1] === "journals"
                            ? "Journal detail"
                            : "Record detail"
                        : (breadcrumbLabels[part] ?? part),
                    )
                    .join(" / ")}
            </div>
            <Button
              variant="secondary"
              onClick={() => setSearch(true)}
              aria-label="Search (Control or Command K)"
              leadingIcon={<Search size={16} />}
            >
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden text-xs text-muted-foreground sm:inline">
                {searchShortcutLabel()}
              </kbd>
            </Button>
            <ThemeSwitch />
            <PopoverPanel
              label="User menu"
              className="w-44 p-1"
              trigger={
                <Button
                  aria-label="User menu"
                  size="sm"
                  className="size-8 rounded-full px-0 text-xs font-semibold uppercase"
                >
                  {user.slice(0, 2)}
                </Button>
              }
            >
              <Button
                onClick={() => navigate("/admin/profile")}
                variant="ghost"
                size="sm"
                className={menuRow}
              >
                <UserRound size={16} />
                Profile
              </Button>
              <Button
                onClick={() => navigate("/admin/settings")}
                variant="ghost"
                size="sm"
                className={menuRow}
              >
                <Settings size={16} />
                Settings
              </Button>
              <Button
                onClick={() => {
                  void auth
                    .signOut()
                    .finally(() => navigate("/admin/login", { replace: true }));
                }}
                variant="ghost"
                size="sm"
                className={menuRow}
              >
                <LogOut size={16} />
                Sign out
              </Button>
            </PopoverPanel>
          </Page>
        </header>
        <main
          id="main-content"
          tabIndex={-1}
          className="route-content w-full py-6 md:py-8"
        >
          <Page width={pageWidth}>
            <Outlet />
          </Page>
        </main>
      </div>
      <Dialog open={search} onOpenChange={setSearch}>
        <DialogContent>
          <DialogTitle>Search and actions</DialogTitle>
          <Command shouldFilter={false} label="Search and actions">
            <Command.Input
              autoFocus
              value={q}
              onValueChange={(value) => {
                setQ(value);
                setResults([]);
              }}
              placeholder="Search pages or records"
              aria-label="Search pages or records"
              className={cn(fieldBase, fieldHeights.md, "my-4")}
            />
            <Command.List className="max-h-80 overflow-auto text-sm">
              <Command.Group heading="Pages" className="text-muted-foreground">
                {links
                  .filter(
                    ([, label]) =>
                      !q || label.toLowerCase().includes(q.toLowerCase()),
                  )
                  .map(([to, label, Icon]) => (
                    <Command.Item
                      key={to}
                      value={label}
                      onSelect={() => go(to)}
                      className="flex cursor-pointer items-center gap-3 rounded-sm px-3 py-2 text-foreground data-[selected=true]:bg-muted"
                    >
                      <Icon size={16} />
                      {label}
                    </Command.Item>
                  ))}
              </Command.Group>
              {q.trim() && (
                <Command.Group
                  heading="Records"
                  className="text-muted-foreground"
                >
                  {results.map((x) => (
                    <Command.Item
                      key={x.to}
                      value={x.to}
                      onSelect={() => go(x.to)}
                      className="flex cursor-pointer items-center gap-3 rounded-sm px-3 py-2 text-foreground data-[selected=true]:bg-muted"
                    >
                      <Search size={16} />
                      {x.label}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              <Command.Group
                heading="Actions"
                className="text-muted-foreground"
              >
                {[
                  { to: "/admin/orders/new", label: "New order" },
                  { to: "/admin/payments/new", label: "New payment" },
                ]
                  .filter(
                    (x) =>
                      !q || x.label.toLowerCase().includes(q.toLowerCase()),
                  )
                  .map((x) => (
                    <Command.Item
                      key={x.to}
                      value={x.label}
                      onSelect={() => go(x.to)}
                      className="flex cursor-pointer items-center gap-3 rounded-sm px-3 py-2 text-foreground data-[selected=true]:bg-muted"
                    >
                      <Plus size={16} aria-hidden="true" />
                      {x.label}
                      <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground">
                        Enter
                        <CornerDownLeft size={12} aria-hidden="true" />
                      </span>
                    </Command.Item>
                  ))}
                <Command.Item
                  value="Toggle theme"
                  onSelect={() => {
                    const next = theme === "dark" ? "light" : "dark";
                    setTheme(next);
                    applyTheme(next);
                    setSearch(false);
                  }}
                  className="flex cursor-pointer items-center gap-3 rounded-sm px-3 py-2 text-foreground data-[selected=true]:bg-muted"
                >
                  <SunMoon size={16} />
                  Toggle theme
                </Command.Item>
              </Command.Group>
            </Command.List>
          </Command>
        </DialogContent>
      </Dialog>
    </div>
  );
}
