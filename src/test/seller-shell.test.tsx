import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { SellerShell } from "../features/seller/SellerShell";

vi.mock("../features/banking/AuthContext", () => ({
  useAuth: () => ({ user: { fullName: "Lan Pham" }, signOut: vi.fn() }),
}));
vi.mock("../features/commerce/api", () => ({
  useSellerDashboard: () => ({ data: { toConfirm: 2 } }),
  useSellerSettings: () => ({ data: { shopName: "Lan Studio" } }),
}));
vi.mock("../features/seller/seller-utils", () => ({
  useLowStockCount: () => 1,
}));

function Location() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
}

function renderShell() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/seller"]}>
        <SellerShell />
        <Location />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("SellerShell header menus", () => {
  it.each([
    ["Notifications", /^Notifications, 2 orders/],
    ["Seller account menu", /^Seller account menu$/],
  ])("closes %s on an outside click and on Esc", async (menuName, label) => {
    const user = userEvent.setup();
    renderShell();
    const trigger = screen.getByRole("button", { name: label });
    const menu = () => screen.queryByRole("dialog", { name: menuName });
    expect(menu()).not.toBeInTheDocument();

    await user.click(trigger);
    expect(menu()).toBeVisible();
    await user.click(screen.getByTestId("location"));
    expect(menu()).not.toBeInTheDocument();

    await user.click(trigger);
    await user.keyboard("{Escape}");
    expect(menu()).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("puts focus on the first item, not on Sign out, when opened", async () => {
    const user = userEvent.setup();
    renderShell();
    screen.getByRole("button", { name: "Seller account menu" }).focus();
    await user.keyboard("{Enter}");
    const menu = screen.getByRole("dialog", { name: "Seller account menu" });
    expect(within(menu).getByRole("link", { name: "Settings" })).toHaveFocus();
  });

  it("keeps one menu open at a time and closes after following a link", async () => {
    const user = userEvent.setup();
    renderShell();
    await user.click(screen.getByRole("button", { name: /^Notifications/ }));
    await user.click(
      screen.getByRole("button", { name: "Seller account menu" }),
    );
    expect(
      screen.getByRole("dialog", { name: "Seller account menu" }),
    ).toBeVisible();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: /^Notifications/ }));
    await user.click(screen.getByRole("link", { name: /Orders to confirm/ }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/seller/orders?status=TO_CONFIRM",
    );
  });
});
