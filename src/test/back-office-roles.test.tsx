import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACCESS, canOpen, navFor, primaryRole } from "../app/backOfficeRoles";
import { AppShell } from "../app/AppShell";
import { searchRecords } from "../app/paletteSearch";

const auth = vi.hoisted(() => ({ roles: ["ADMIN"] as string[] }));
vi.mock("../features/banking/AuthContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../features/banking/AuthContext")>()),
  useAuth: () => ({
    user: { id: "u1", fullName: "Sam", phone: "0", roles: auth.roles },
    loading: false,
    signOut: vi.fn(() => Promise.resolve()),
    signIn: vi.fn(),
  }),
}));

const mounted = vi.fn();
function Probe({ name }: { name: string }) {
  mounted(name);
  return <h1>{name}</h1>;
}

function renderAt(role: string, path: string) {
  auth.roles = [role];
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin" element={<AppShell />}>
            <Route index element={<Probe name="home" />} />
            <Route path="*" element={<Probe name="page" />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const navLabels = () =>
  Array.from(screen.getAllByRole("navigation")[0].querySelectorAll("a")).map(
    (a) => a.textContent?.trim(),
  );

afterEach(() => {
  mounted.mockClear();
  vi.restoreAllMocks();
});

describe("back office role table", () => {
  it("has one row per path", () => {
    const paths = ACCESS.map((e) => e.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it.each([
    ["ADMIN", "/admin/marketplace/moderation", true],
    ["ADMIN", "/admin/ledger", true],
    ["ADMIN", "/admin/ledger/journals/abc", true],
    ["SUPPORT", "/admin/ledger", false],
    ["FINANCE", "/admin/ledger/journals/abc", true],
    ["FINANCE", "/admin/marketplace/moderation", false],
    ["FINANCE", "/admin/audit", false],
    ["SUPPORT", "/admin/marketplace/returns/r1", true],
    ["SUPPORT", "/admin/payments", false],
    ["SUPPORT", "/admin/wallets/w1", false],
    ["SUPPORT", "/admin/finance/refunds", false],
    ["FINANCE", "/admin/finance/refunds", true],
    ["SUPPORT", "/admin/support/customers", true],
    ["SUPPORT", "/admin/settings/", true],
    ["SHOPPER", "/admin", false],
  ])("%s opening %s -> %s", (role, path, expected) => {
    expect(canOpen([role], path)).toBe(expected);
  });

  it("lets unknown paths through to the not-found page", () => {
    expect(canOpen(["SUPPORT"], "/admin/nothing-here")).toBe(true);
  });

  it("gives people with several roles the union and the first role as home", () => {
    expect(primaryRole(["SUPPORT", "FINANCE"])).toBe("FINANCE");
    expect(canOpen(["SUPPORT", "FINANCE"], "/admin/ledger")).toBe(true);
    expect(canOpen(["SUPPORT", "FINANCE"], "/admin/support")).toBe(true);
    expect(navFor(["SUPPORT", "FINANCE"]).map((n) => n.label)).toEqual(
      expect.arrayContaining(["Ledger explorer", "Returns & disputes"]),
    );
  });
});

describe("back office shell by role", () => {
  it.each([
    ["ADMIN", "Admin", ["Sellers", "Moderation", "Audit log"]],
    ["FINANCE", "Finance", ["Ledger explorer", "Wallets", "Fees & commission"]],
    ["SUPPORT", "Support", ["Returns & disputes", "Shoppers"]],
  ])("%s sees its own chip and nav", (role, chip, present) => {
    renderAt(role, "/admin");
    expect(screen.getByTestId("role-chip")).toHaveTextContent(chip);
    for (const label of present) expect(navLabels()).toContain(label);
  });

  it("puts Lookup first in the Support group", () => {
    const labels = navFor(["SUPPORT"])
      .filter((n) => n.group === "Support")
      .map((n) => n.label);
    expect(labels[0]).toBe("Lookup");
  });

  it("hides other roles' modules from the nav", () => {
    renderAt("SUPPORT", "/admin");
    for (const label of ["Ledger explorer", "Wallets", "Audit log", "Sellers"])
      expect(navLabels()).not.toContain(label);
    renderAt("FINANCE", "/admin");
  });

  it("shows a 403 page and never mounts the page for another role's URL", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    renderAt("SUPPORT", "/admin/ledger");
    expect(
      screen.getByRole("heading", { name: "You can't open this page" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/support role/)).toBeInTheDocument();
    expect(mounted).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(
      within(screen.getByRole("main")).getByRole("link", {
        name: "Back to your home",
      }),
    ).toHaveAttribute("href", "/admin");
  });

  it("renders the page for a role that may open it", () => {
    renderAt("FINANCE", "/admin/ledger");
    expect(mounted).toHaveBeenCalledWith("page");
    expect(screen.queryByText("You can't open this page")).toBeNull();
  });
});

describe("command palette record search", () => {
  const asked = async (roles: string[]) => {
    const urls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return Promise.resolve(
        new Response(JSON.stringify({ content: [] }), {
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
    await searchRecords(roles, "abc");
    return urls.map((u) => new URL(u).pathname);
  };

  it("asks only for what the role may open", async () => {
    const support = await asked(["SUPPORT"]);
    expect(support).toEqual(
      expect.arrayContaining([
        "/api/admin/customers",
        "/api/admin/marketplace-orders",
        "/api/admin/returns",
      ]),
    );
    expect(support.some((p) => /ledger|payments/.test(p))).toBe(false);

    const finance = await asked(["FINANCE"]);
    expect(finance).toEqual(
      expect.arrayContaining(["/api/admin/ledger/journals", "/api/payments"]),
    );
    expect(finance.some((p) => /customers|marketplace-orders/.test(p))).toBe(
      false,
    );
  });
});
