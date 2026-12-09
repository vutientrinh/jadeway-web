import {
  configure,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, Outlet, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { AuthProvider } from "../features/banking/AuthContext";
import { setSession } from "../features/banking/client";
import type { Tokens } from "../features/banking/types";
import {
  adminMarketplaceNav,
  adminMarketplaceRoutes,
} from "../features/admin-marketplace/routes";
import type { AdminReturnDetail } from "../features/commerce/types";
import {
  adminMarketplaceHandlers,
  resetAdminMarketplace,
} from "../mocks/admin-marketplace";
import { bankingHandlers, resetBanking } from "../mocks/banking";
import { commerceHandlers } from "../mocks/commerce";
import { getDB, resetCommerceDB } from "../mocks/commerce/db";
import { server } from "./setup";

configure({ asyncUtilTimeout: 5000 });
const LOAD = { timeout: 8000 };
const url = (path: string) => new URL(`/api${path}`, window.location.origin);
let token = "";
async function api<T>(path: string, body?: unknown) {
  const response = await fetch(url(path), {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  expect(response.status).toBeLessThan(300);
  return (await response.json()) as T;
}
async function signIn(login: string) {
  token = "";
  const tokens = await api<Tokens>("/auth/login", {
    login,
    password: "demo123",
  });
  token = tokens.accessToken;
  setSession(tokens);
}
function mount(path: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createMemoryRouter(
    [{ path: "/admin", element: <Outlet />, children: adminMarketplaceRoutes }],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return router;
}
const disputed = () =>
  (getDB().returns ?? []).find((r) => r.status === "DISPUTED")!;

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  resetBanking();
  resetCommerceDB();
  resetAdminMarketplace();
  server.use(
    ...adminMarketplaceHandlers,
    ...commerceHandlers,
    ...bankingHandlers,
  );
  await signIn("admin");
});

describe("A-16 returns", () => {
  it("registers the routes and the sidebar entry", () => {
    const paths = adminMarketplaceRoutes.map((r) => r.path);
    expect(paths).toContain("marketplace/returns");
    expect(paths).toContain("marketplace/returns/:id");
    expect(adminMarketplaceNav.map((n) => n.to)).toContain(
      "/admin/marketplace/returns",
    );
  });

  it("lists disputed returns by default and filters by status", async () => {
    const user = userEvent.setup();
    const router = mount("/admin/marketplace/returns");
    const target = disputed();
    expect(
      await screen.findByText(target.returnNumber, undefined, LOAD),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Disputed" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await user.click(screen.getByRole("button", { name: "Refunded" }));
    await waitFor(() =>
      expect(router.state.location.search).toContain("REFUNDED"),
    );
    await waitFor(() =>
      expect(screen.queryByText(target.returnNumber)).not.toBeInTheDocument(),
    );
    await user.click(screen.getByRole("button", { name: "All" }));
    expect(
      await screen.findByText(target.returnNumber, undefined, LOAD),
    ).toBeInTheDocument();
  });

  it("opens a dispute and refunds the buyer after a confirm dialog with a note", async () => {
    const user = userEvent.setup();
    const target = disputed();
    mount(`/admin/marketplace/returns/${target.id}`);
    expect(
      await screen.findByText(`Return ${target.returnNumber}`, undefined, LOAD),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("I received a different colour.").length,
    ).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: "Refund buyer" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Refund buyer" }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      /reason/i,
    );
    await user.type(within(dialog).getByLabelText("Reason"), "Buyer is right");
    await user.click(
      within(dialog).getByRole("button", { name: "Refund buyer" }),
    );
    await waitFor(
      () =>
        expect(
          screen.queryByRole("button", { name: "Refund buyer" }),
        ).not.toBeInTheDocument(),
      LOAD,
    );
    const detail = await api<AdminReturnDetail>(`/admin/returns/${target.id}`);
    expect(detail.status).toBe("REFUNDED");
    expect(detail.dispute?.outcome).toBe("REFUND");
    const audit = await api<{ action: string; reason?: string }[]>(
      "/admin/marketplace-audit",
    );
    expect(audit[0]).toMatchObject({
      action: "return.decide",
      reason: "Buyer is right",
    });
  });

  it("releases to the seller", async () => {
    const user = userEvent.setup();
    const target = disputed();
    mount(`/admin/marketplace/returns/${target.id}`);
    await user.click(
      await screen.findByRole("button", { name: "Release to seller" }, LOAD),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Reason"), "Seller is right");
    await user.click(
      within(dialog).getByRole("button", { name: "Release to seller" }),
    );
    await waitFor(
      async () =>
        expect(
          (await api<AdminReturnDetail>(`/admin/returns/${target.id}`)).status,
        ).toBe("CLOSED"),
      LOAD,
    );
  });

  it("hides the decision buttons from finance, who can only read", async () => {
    await signIn("finance");
    const target = disputed();
    mount(`/admin/marketplace/returns/${target.id}`);
    expect(
      await screen.findByText(`Return ${target.returnNumber}`, undefined, LOAD),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Refund buyer" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/read disputes/);
    expect(screen.queryByLabelText("Message")).not.toBeInTheDocument();
  });

  it("shows not found for an unknown return", async () => {
    mount("/admin/marketplace/returns/nope");
    expect(
      await screen.findByRole("heading", { name: "Return not found" }, LOAD),
    ).toBeInTheDocument();
  });
});
