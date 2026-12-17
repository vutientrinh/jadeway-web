import {
  createElement,
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
} from "react";
import {
  QueryClient,
  QueryClientProvider,
  MutationCache,
} from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import {
  Link,
  Navigate,
  Route,
  Routes,
  Outlet,
  useLocation,
  useNavigationType,
  useNavigate,
  type Location,
  type RouteObject,
} from "react-router-dom";
import { MotionConfig } from "motion/react";
import { toast, Toaster } from "sonner";

import { Button } from "../components/ui/button";
import { ErrorBoundary } from "./ErrorBoundary";
import { Illustration } from "../components/brand/Illustration";
import { RouteFallback } from "../components/RouteFallback";
import { initializeTheme } from "./theme";
import { useRouteTransition } from "./useRouteTransition";
import { Page as LayoutPage } from "../components/layout/Page";
import { AuthProvider, useAuth } from "../features/banking/AuthContext";
import {
  storefrontPublicRoutes,
  storefrontShopperRoutes,
} from "../features/storefront/routes";
import { sellerRoutes } from "../features/seller";
import { adminMarketplaceRoutes } from "../features/admin-marketplace/routes";
import { backofficeRoutes } from "../features/backoffice/routes";
const AppShell = lazy(() =>
  import("./AppShell").then((m) => ({ default: m.AppShell })),
);
const BankLayout = lazy(() =>
  import("../features/banking/OtherLayouts").then((m) => ({
    default: m.BankLayout,
  })),
);
const AuthPage = lazy(() => import("../features/banking/AuthPage"));
const ShopperShell = lazy(() => import("../features/banking/ShopperShell"));
const Account = lazy(() => import("../features/banking/Account"));
const MeHub = lazy(() => import("../features/banking/MeHub"));
const WalletHome = lazy(() =>
  import("../features/banking/Wallet").then((m) => ({ default: m.WalletHome })),
);
const TopUpForm = lazy(() =>
  import("../features/banking/Wallet").then((m) => ({ default: m.TopUpForm })),
);
const TopUpStatus = lazy(() =>
  import("../features/banking/Wallet").then((m) => ({
    default: m.TopUpStatus,
  })),
);
const Send = lazy(() =>
  import("../features/banking/Wallet").then((m) => ({ default: m.Send })),
);
const Statement = lazy(() =>
  import("../features/banking/Wallet").then((m) => ({ default: m.Statement })),
);
const TransactionDetail = lazy(() =>
  import("../features/banking/Wallet").then((m) => ({
    default: m.TransactionDetail,
  })),
);
const Receipt = lazy(() =>
  import("../features/banking/Wallet").then((m) => ({ default: m.Receipt })),
);
const MyQr = lazy(() =>
  import("../features/banking/Wallet").then((m) => ({ default: m.MyQr })),
);
const HelpPage = lazy(() =>
  import("../features/banking/InfoPages").then((m) => ({
    default: m.HelpPage,
  })),
);
const TermsPage = lazy(() =>
  import("../features/banking/InfoPages").then((m) => ({
    default: m.TermsPage,
  })),
);
const PrivacyPage = lazy(() =>
  import("../features/banking/InfoPages").then((m) => ({
    default: m.PrivacyPage,
  })),
);
const ShopperNotFound = lazy(() =>
  import("../features/banking/InfoPages").then((m) => ({
    default: m.ShopperNotFound,
  })),
);
const NotificationsPage = lazy(
  () => import("../features/banking/NotificationsPage"),
);
const BankPayouts = lazy(() => import("../features/banking/BankPayouts"));
const BankConsole = lazy(() => import("../features/banking/BankConsole"));
const AdminBanking = lazy(() => import("../features/banking/AdminBanking"));
const Page = lazy(() => import("./Page"));
const DevControls = import.meta.env.DEV
  ? lazy(() => import("./DevControls"))
  : undefined;
const DemoSettings = lazy(() => import("./DemoSettings"));
const CatalogPage = lazy(() => import("../features/catalog/CatalogPage"));
const CustomerDetail = lazy(
  () => import("../features/customers/CustomerDetail"),
);
const TransactionList = lazy(
  () => import("../features/transactions/TransactionList"),
);
const OrderForm = lazy(() => import("../features/orders/OrderForm"));
const OrderDetail = lazy(() => import("../features/orders/OrderDetail"));
const PaymentForm = lazy(() => import("../features/payments/PaymentForm"));
const PaymentDetail = lazy(() => import("../features/payments/PaymentDetail"));
const BackOfficeHome = lazy(
  () => import("../features/backoffice-home/BackOfficeHome"),
);
const EventMonitor = lazy(() => import("../features/events/EventMonitor"));
const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onSuccess: (_data, variables, _context, mutation) => {
      if (mutation.meta?.suppressSuccessToast) return;
      // `meta.successMessage` names the action ("Order placed"); it may depend on the input.
      const message = mutation.meta?.successMessage;
      toast.success(
        typeof message === "function"
          ? String(message(variables))
          : typeof message === "string"
            ? message
            : "Changes saved",
      );
    },
    onError: () => toast.error("Could not save changes"),
  }),
  defaultOptions: {
    queries: { staleTime: 30000, retry: 1, refetchOnWindowFocus: false },
    mutations: { retry: false },
  },
});
/** Where each kind of account belongs, for the access-denied page. */
function homeFor(roles: string[] | undefined) {
  if (roles?.some((r) => ["ADMIN", "FINANCE", "SUPPORT"].includes(r)))
    return {
      to: "/admin",
      label: "Go to the admin workspace",
      hint: "Staff accounts use the admin workspace.",
    };
  if (roles?.some((r) => r.startsWith("SELLER_")))
    return {
      to: "/seller",
      label: "Go to Seller Center",
      hint: "Seller accounts manage their shop in Seller Center.",
    };
  return {
    to: "/wallet",
    label: "Go to your wallet",
    hint: "Shopper accounts use the storefront and the wallet.",
  };
}
function AccessDenied() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const home = homeFor(user?.roles);
  return (
    <ShopperShell>
      <LayoutPage width="narrow" className="space-y-4 py-8 md:py-12">
        <h1 className="text-h2 font-semibold">Access denied</h1>
        <p className="text-muted-foreground">
          Signed in as {user?.fullName ?? user?.phone ?? "Unknown user"}.
        </p>
        <p>This account does not have access to this area. {home.hint}</p>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link to={home.to}>{home.label}</Link>
          </Button>
          <Button
            variant="secondary"
            size="lg"
            onClick={() =>
              void signOut().finally(() =>
                navigate("/login", { replace: true }),
              )
            }
          >
            Sign out
          </Button>
        </div>
      </LayoutPage>
    </ShopperShell>
  );
}
function Guard({ staff = false }: { staff?: boolean }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <RouteFallback label="Restoring session" />;
  if (!user)
    return (
      <Navigate
        to={staff ? "/admin/login" : "/login"}
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  const permitted = staff
    ? user.roles.some((r) => ["ADMIN", "FINANCE", "SUPPORT"].includes(r))
    : user.roles.includes("SHOPPER");
  return permitted ? staff ? <AppShell /> : <ShopperShell /> : <AccessDenied />;
}
function ShopperOnly() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <RouteFallback label="Restoring session" />;
  return user?.roles.includes("SHOPPER") ? (
    <Outlet />
  ) : user ? (
    <AccessDenied />
  ) : (
    <Navigate
      to="/login"
      replace
      state={{ from: location.pathname + location.search }}
    />
  );
}
function SellerGuard({ children }: { children: import("react").ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <RouteFallback label="Restoring session" />;
  if (!user)
    return (
      <Navigate
        to="/seller/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  return user.roles.includes("SELLER_OWNER") ||
    user.roles.includes("SELLER_STAFF") ? (
    <>{children}</>
  ) : (
    <AccessDenied />
  );
}
const routePages = new WeakMap<RouteObject, ComponentType>();
function registerRoutePages(routes: RouteObject[]) {
  for (const route of routes) {
    const load = route.lazy as
      (() => Promise<{ Component?: ComponentType }>) | undefined;
    if (load) {
      routePages.set(
        route,
        lazy(async () => {
          const loaded = await load();
          if (!loaded.Component)
            throw new Error("Route export has no page component.");
          return { default: loaded.Component };
        }),
      );
    }
    const children = (route as RouteObject & { children?: RouteObject[] })
      .children;
    if (children) registerRoutePages(children);
  }
}
registerRoutePages([
  ...storefrontPublicRoutes,
  ...storefrontShopperRoutes,
  ...sellerRoutes,
  ...adminMarketplaceRoutes,
  ...backofficeRoutes,
]);

function ScrollManager({ location }: { location: Location }) {
  const navigationType = useNavigationType();
  const currentKey = useRef(location.key);
  const positions = useRef(new Map<string, number>());

  useEffect(() => {
    const previousScrollRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    const savePosition = () =>
      positions.current.set(currentKey.current, window.scrollY);
    window.addEventListener("scroll", savePosition, { passive: true });
    return () => {
      window.removeEventListener("scroll", savePosition);
      window.history.scrollRestoration = previousScrollRestoration;
    };
  }, []);

  const currentUrl = useRef(`${location.pathname}${location.search}`);

  useLayoutEffect(() => {
    positions.current.set(currentKey.current, window.scrollY);
    currentKey.current = location.key;
    const url = `${location.pathname}${location.search}`;
    const sameUrl = url === currentUrl.current;
    currentUrl.current = url;
    // A same-URL history entry (e.g. the category sheet) must not move the page.
    if (sameUrl && navigationType !== "POP") return;
    const top =
      navigationType === "POP" ? (positions.current.get(location.key) ?? 0) : 0;
    const frame = window.requestAnimationFrame(() => {
      const scrollingElement = document.scrollingElement;
      if (scrollingElement) scrollingElement.scrollTop = top;
      else window.scrollTo(0, top);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [location.key, location.pathname, location.search, navigationType]);

  return null;
}

function RoutePage({ route }: { route: RouteObject }) {
  const Component = routePages.get(route);
  return Component ? createElement(Component) : null;
}
function mountRoute(
  route: RouteObject,
  keyPrefix = "route",
  protectSeller = false,
) {
  const key = `${keyPrefix}-${String(route.path ?? (route.index ? "index" : "route"))}`;
  const isSellerRoot = protectSeller && keyPrefix === "seller-root";
  const children = (route as RouteObject & { children?: RouteObject[] })
    .children;
  const childPrefix = isSellerRoot ? "seller-child" : keyPrefix;
  const element = route.element ?? <RoutePage route={route} />;
  if (route.index) return <Route key={key} index element={element} />;
  return (
    <Route
      key={key}
      path={isSellerRoot ? "/seller" : route.path}
      element={isSellerRoot ? <SellerGuard>{element}</SellerGuard> : element}
    >
      {children?.map((child) => mountRoute(child, childPrefix))}
    </Route>
  );
}
function LegacyRedirect() {
  const location = useLocation();
  const { user } = useAuth();
  const isStaff = user?.roles.some((r) =>
    ["ADMIN", "FINANCE", "SUPPORT"].includes(r),
  );
  // `/products/<slug>` is an old storefront-style link: send everyone but staff to the product page.
  const product = /^\/products\/([^/]+)\/?$/.exec(location.pathname);
  if (product && !isStaff)
    return <Navigate replace to={`/p/${product[1]}${location.search}`} />;
  return (
    <Navigate replace to={`/admin${location.pathname}${location.search}`} />
  );
}
function GuardAny() {
  const { user, loading } = useAuth();
  if (loading) return <RouteFallback label="Restoring session" />;
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}
/**
 * A toast belongs to the page it was raised on: when the route changes, toasts that have been on
 * screen for a while are dismissed. A toast raised right before the navigation (e.g. "Order placed"
 * followed by a redirect to the success page) is kept so the message is not lost.
 */
function ToastRouteReset() {
  const { pathname } = useLocation();
  const firstSeen = useRef(new Map<string | number, number>());
  useEffect(() => {
    const stamp = () => {
      const now = Date.now();
      const live = new Set<string | number>();
      for (const item of toast.getToasts()) {
        live.add(item.id);
        if (!firstSeen.current.has(item.id))
          firstSeen.current.set(item.id, now);
      }
      for (const id of [...firstSeen.current.keys()])
        if (!live.has(id)) firstSeen.current.delete(id);
    };
    const timer = window.setInterval(stamp, 200);
    return () => window.clearInterval(timer);
  }, []);
  const previous = useRef(pathname);
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    const now = Date.now();
    for (const item of toast.getToasts()) {
      const seen = firstSeen.current.get(item.id);
      // Not stamped yet = raised within the last poll interval, so it is fresh.
      if (seen !== undefined && now - seen > 800) toast.dismiss(item.id);
    }
  }, [pathname]);
  return null;
}
function OfflineNotice() {
  const [offline, setOffline] = useState(() => !navigator.onLine);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  if (!offline) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background px-4 py-2 shadow-lg"
    >
      <div className="mx-auto flex max-w-3xl items-center gap-3">
        <Illustration name="offline" size="sm" className="h-16 w-20 shrink-0" />
        <p className="text-sm font-medium">
          You are offline. Some features may be unavailable.
        </p>
      </div>
    </div>
  );
}
export function App() {
  const shownLocation = useRouteTransition();
  useEffect(() => {
    document.documentElement.dataset.density =
      localStorage.getItem("payment-density") ?? "comfortable";
    return initializeTheme();
  }, []);
  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ErrorBoundary>
            <ScrollManager location={shownLocation} />
            <Suspense fallback={<RouteFallback />}>
              <Routes location={shownLocation}>
                {DevControls && (
                  <Route path="/dev/controls" element={<DevControls />} />
                )}
                <Route path="/login" element={<AuthPage mode="login" />} />
                <Route
                  path="/register"
                  element={<AuthPage mode="register" />}
                />
                <Route
                  path="/verify-otp"
                  element={<AuthPage mode="verify" />}
                />
                <Route
                  path="/forgot-password"
                  element={<AuthPage mode="forgot" />}
                />
                <Route
                  path="/admin/login"
                  element={<AuthPage mode="login" staff />}
                />{" "}
                <Route
                  path="/admin/verify"
                  element={<AuthPage mode="verify" staff />}
                />
                <Route
                  path="/seller/login"
                  element={<AuthPage mode="login" seller />}
                />
                <Route
                  path="/seller/verify"
                  element={<AuthPage mode="verify" seller />}
                />
                <Route path="/" element={<ShopperShell />}>
                  {storefrontPublicRoutes.map((route) =>
                    mountRoute(route, "storefront-public"),
                  )}
                  <Route path="help" element={<HelpPage />} />
                  <Route path="legal/terms" element={<TermsPage />} />
                  <Route path="legal/privacy" element={<PrivacyPage />} />

                  <Route element={<ShopperOnly />}>
                    {storefrontShopperRoutes.map((route) =>
                      mountRoute(route, "storefront-shopper"),
                    )}

                    <Route path="me" element={<MeHub />} />
                    <Route
                      path="me/profile"
                      element={<Account section="profile" />}
                    />
                    <Route
                      path="me/addresses"
                      element={<Account section="addresses" />}
                    />
                    <Route
                      path="me/verify"
                      element={<Account section="verification" />}
                    />
                    <Route
                      path="me/security"
                      element={<Navigate to="/me/profile" replace />}
                    />
                  </Route>
                  <Route path="*" element={<ShopperNotFound />} />
                </Route>
                <Route element={<Guard />}>
                  <Route path="wallet" element={<WalletHome />} />
                  <Route path="wallet/top-up" element={<TopUpForm />} />
                  <Route path="wallet/top-up/:id" element={<TopUpStatus />} />
                  <Route path="wallet/send" element={<Send />} />
                  <Route path="wallet/statement" element={<Statement />} />
                  <Route path="wallet/tx/:id" element={<TransactionDetail />} />
                  <Route path="wallet/receipt/:id" element={<Receipt />} />
                  <Route path="wallet/qr" element={<MyQr />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                </Route>
                <Route path="/admin" element={<Guard staff />}>
                  <Route index element={<BackOfficeHome />} />
                  <Route path="settings" element={<DemoSettings />} />
                  <Route
                    path="wallets"
                    element={<AdminBanking page="wallets" />}
                  />
                  <Route
                    path="wallets/:id"
                    element={<AdminBanking page="wallet-detail" />}
                  />
                  <Route
                    path="transfers"
                    element={<AdminBanking page="operations" />}
                  />
                  <Route
                    path="ledger"
                    element={<AdminBanking page="ledger" />}
                  />
                  <Route
                    path="ledger/journals/:id"
                    element={<AdminBanking page="journal-detail" />}
                  />
                  <Route path="audit" element={<AdminBanking page="audit" />} />
                  <Route
                    path="profile"
                    element={<Navigate to="/admin/settings" replace />}
                  />
                  <Route
                    path="customers"
                    element={<CatalogPage kind="customers" />}
                  />
                  <Route path="customers/:id" element={<CustomerDetail />} />
                  <Route
                    path="products"
                    element={<CatalogPage kind="products" />}
                  />
                  <Route path="events" element={<EventMonitor />} />
                  <Route
                    path="orders"
                    element={<TransactionList kind="orders" />}
                  />
                  <Route path="orders/new" element={<OrderForm />} />
                  <Route path="orders/:id" element={<OrderDetail />} />
                  <Route
                    path="payments"
                    element={<TransactionList kind="payments" />}
                  />
                  <Route path="payments/new" element={<PaymentForm />} />
                  <Route path="payments/:id" element={<PaymentDetail />} />
                  {adminMarketplaceRoutes.map((route) =>
                    mountRoute(route, "admin-marketplace"),
                  )}
                  {backofficeRoutes.map((route) =>
                    mountRoute(route, "backoffice"),
                  )}

                  <Route path="*" element={<Page title="Page not found" />} />
                </Route>
                {[
                  "customers",
                  "products",
                  "orders",
                  "payments",
                  "events",
                  "settings",
                  "profile",
                ].map((p) => (
                  <Route
                    key={p}
                    path={`/${p}/*`}
                    element={<LegacyRedirect />}
                  />
                ))}
                {sellerRoutes.map((route) =>
                  mountRoute(route, "seller-root", true),
                )}
                <Route element={<GuardAny />}>
                  <Route path="/bank-sim" element={<BankLayout />}>
                    <Route index element={<BankConsole page="accounts" />} />
                    <Route path="payouts" element={<BankPayouts />} />
                    <Route
                      path="transfer"
                      element={<BankConsole page="transfer" />}
                    />
                    <Route
                      path="failures"
                      element={<BankConsole page="failures" />}
                    />
                    <Route path="*" element={<BankConsole page="accounts" />} />
                  </Route>
                </Route>
                <Route path="*" element={<Page title="Page not found" />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
          <OfflineNotice />
          <Toaster duration={3500} />
          <ToastRouteReset />
          {import.meta.env.DEV && (
            <ReactQueryDevtools
              initialIsOpen={false}
              buttonPosition="bottom-left"
            />
          )}
        </AuthProvider>
      </QueryClientProvider>
    </MotionConfig>
  );
}
