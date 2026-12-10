import { NavLink, Outlet } from "react-router-dom";
import { Page } from "../../components/layout/Page";
import { ThemeSwitch } from "../../components/layout/ThemeSwitch";
export function SellerLayout() {
  return (
    <main className="p-8">
      <h1 className="text-h2 font-semibold">Seller portal</h1>
      <p className="mt-3 text-muted-foreground">Coming in P2.</p>
      <Outlet />
    </main>
  );
}
export function BankLayout() {
  return (
    <div className="min-h-screen border-t-8 border-status-processing bg-muted/40">
      <header className="border-b border-border bg-background">
        <Page
          width="wide"
          className="flex flex-wrap items-center justify-between gap-4 py-4"
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-status-processing">
              External systems
            </p>
            <h1 className="text-xl font-semibold">Bank simulator</h1>
          </div>
          <div className="flex items-center gap-3">
            <ThemeSwitch />
            <span className="rounded-full border border-status-processing px-3 py-1 text-sm font-medium text-status-processing">
              Simulator
            </span>
          </div>
        </Page>
      </header>
      <div className="md:flex">
        <nav
          aria-label="Bank simulator navigation"
          className="flex gap-2 overflow-x-auto border-b border-border bg-background p-3 md:block md:w-56 md:shrink-0 md:space-y-1 md:border-b-0 md:border-r md:p-4"
        >
          {[
            ["/bank-sim", "Accounts"],
            ["/bank-sim/transfer", "Make a transfer"],
            ["/bank-sim/failures", "Failure settings"],
          ].map(([to, label]) => (
            <NavLink
              key={to}
              end={to === "/bank-sim"}
              to={to}
              className={({ isActive }) =>
                `block min-h-11 whitespace-nowrap rounded-sm px-3 py-3 text-sm ${isActive ? "bg-muted font-semibold text-foreground" : "text-muted-foreground hover:bg-muted"}`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <main className="route-content min-w-0 flex-1 py-5 pb-10 md:py-8">
          <Page width="wide">
            <Outlet />
          </Page>
        </main>
      </div>
    </div>
  );
}
