import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import BackOfficeHome from "../features/backoffice-home/BackOfficeHome";
import { setSession } from "../features/banking/client";
import type { Tokens } from "../features/banking/types";
import {
  adminMarketplaceHandlers,
  resetAdminMarketplace,
} from "../mocks/admin-marketplace";
import { bankingHandlers, resetBanking } from "../mocks/banking";
import { commerceHandlers } from "../mocks/commerce";
import { resetCommerceDB } from "../mocks/commerce/db";
import { handlers } from "../mocks/handlers";
import { server } from "./setup";

const slow = { timeout: 10000 };
const who = vi.hoisted(() => ({ role: "ADMIN" }));
vi.mock("../features/banking/AuthContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../features/banking/AuthContext")>()),
  useAuth: () => ({
    user: { id: "u", fullName: "Sam", phone: "0", roles: [who.role] },
    loading: false,
    signOut: vi.fn(),
    signIn: vi.fn(),
  }),
}));

async function signIn(login: string) {
  const response = await fetch(
    new URL("/api/auth/login", window.location.origin),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login, password: "demo123" }),
    },
  );
  setSession((await response.json()) as Tokens);
}

function mount(role: string, login: string) {
  who.role = role;
  return signIn(login).then(() =>
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <MemoryRouter>
          <BackOfficeHome />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetBanking();
  resetCommerceDB();
  resetAdminMarketplace();
  server.use(
    ...handlers,
    ...adminMarketplaceHandlers,
    ...commerceHandlers,
    ...bankingHandlers,
  );
});

describe("back office home by role", () => {
  it("admin: moderation, returns, health and audit", async () => {
    await mount("ADMIN", "admin");
    expect(
      await screen.findByRole("heading", { name: "Admin home" }, slow),
    ).toBeInTheDocument();
    for (const label of [
      "Products to review",
      "Sellers waiting",
      "Open returns",
      "System health",
    ])
      expect(await screen.findByText(label, {}, slow)).toBeInTheDocument();
    expect(screen.getByText("Latest audit entries")).toBeInTheDocument();
  });

  it("finance: volume, escrow, refunds and failed payments", async () => {
    await mount("FINANCE", "finance");
    expect(
      await screen.findByRole("heading", { name: "Finance home" }, slow),
    ).toBeInTheDocument();
    for (const label of [
      "Payment volume, 30 days",
      "Escrow held",
      "Refunds pending",
      "Failed or expired, 30 days",
    ])
      expect(await screen.findByText(label, {}, slow)).toBeInTheDocument();
  });

  it("support: disputes, stuck orders and a lookup form", async () => {
    await mount("SUPPORT", "support");
    expect(
      await screen.findByRole("heading", { name: "Support home" }, slow),
    ).toBeInTheDocument();
    expect(await screen.findByText("Disputes", {}, slow)).toBeInTheDocument();
    expect(screen.getAllByText("Stuck orders")).toHaveLength(2);
    expect(
      screen.getByRole("textbox", { name: /Find a customer/ }),
    ).toBeInTheDocument();
  });

  it("keeps the other cards when one request fails and offers a retry", async () => {
    server.use(
      http.get(
        new URL("/api/admin/catalog/moderation", window.location.origin).href,
        () => HttpResponse.json({ detail: "boom" }, { status: 500 }),
      ),
    );
    await mount("ADMIN", "admin");
    expect(
      (await screen.findAllByRole("button", { name: /Retry/ }, slow)).length,
    ).toBeGreaterThan(0);
    expect(
      await screen.findByText("Sellers waiting", {}, slow),
    ).toBeInTheDocument();
  });
});
