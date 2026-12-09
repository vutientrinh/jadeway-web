import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import ShopperShell from "../features/banking/ShopperShell";

vi.mock("../features/banking/client", () => ({
  request: vi.fn(() => Promise.resolve([])),
}));
vi.mock("../features/banking/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "s1", fullName: "Minh An", phone: "0", roles: ["SHOPPER"] },
    signOut: vi.fn(),
  }),
}));

describe("ShopperShell document title", () => {
  it.each([
    ["/search?q=tea", "Search | Jadeway"],
    ["/cart", "Cart | Jadeway"],
    ["/unknown-page", "Jadeway"],
  ])("%s -> %s (the brand is never repeated)", async (route, title) => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[route]}>
          <ShopperShell />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(document.title).toBe(title));
  });
});
