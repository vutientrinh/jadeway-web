import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { server } from "../setup";
import { commerceHandlers } from "../../mocks/commerce";
import { getDB, resetCommerceDB } from "../../mocks/commerce/db";
import { SELLER_USER_IDS } from "../../mocks/commerce/seed";
import { setSession } from "../../features/banking/client";
import { sellerRoutes } from "../../features/seller";

vi.mock("../../features/banking/AuthContext", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../features/banking/AuthContext")>();
  return {
    ...actual,
    useAuth: () => ({
      user: {
        id: "seller",
        phone: "seller",
        email: "",
        fullName: "Seller",
        roles: ["SELLER_OWNER"],
        kycTier: 0,
        status: "ACTIVE",
      },
      loading: false,
      signIn: vi.fn(),
      signOut: vi.fn(async () => {}),
      setUser: vi.fn(),
    }),
  };
});

function renderRoute(path: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider
        router={createMemoryRouter(sellerRoutes, { initialEntries: [path] })}
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  const id = SELLER_USER_IDS[0];
  localStorage.setItem(
    "payment-banking-mock-v3",
    JSON.stringify({
      users: [
        {
          id,
          phone: "seller",
          fullName: "Seller",
          roles: ["SELLER_OWNER"],
          status: "ACTIVE",
        },
        ...[1, 2, 3].map((n) => ({
          id: `shopper-${n}`,
          phone: `090000000${n}`,
          fullName: `Shopper ${n}`,
          roles: ["SHOPPER"],
          status: "ACTIVE",
          kycTier: 1,
        })),
      ],
      sessions: { token: id },
      addresses: {},
    }),
  );
  setSession({
    accessToken: "token",
    refreshToken: "refresh",
    user: {
      id,
      phone: "seller",
      email: "",
      fullName: "Seller",
      roles: [],
      kycTier: 0,
      status: "ACTIVE",
    },
  });
  resetCommerceDB();
  server.use(...commerceHandlers);
});

describe("seller returns", { timeout: 20000 }, () => {
  it("lists returns by tab and links to the detail page", async () => {
    renderRoute("/seller/returns");
    expect(
      await screen.findByRole(
        "heading",
        { name: "Returns" },
        { timeout: 8000 },
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("navigation", { name: "Return status" }),
    ).toBeInTheDocument();
    expect(
      await screen.findAllByRole("link", { name: /^RET-/ }, { timeout: 8000 }),
    ).not.toHaveLength(0);
  });

  it("requires a reason to reject a requested return", async () => {
    const user = userEvent.setup();
    renderRoute("/seller/returns");
    const links = await screen.findAllByRole(
      "link",
      { name: /^RET-/ },
      { timeout: 8000 },
    );
    await user.click(links[0]);
    await user.click(
      await screen.findByRole("button", { name: "Reject return" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("button", { name: "Reject return" }),
    ).toBeDisabled();
    await user.type(
      within(dialog).getByLabelText(/Rejection reason/),
      "Used item",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Reject return" }),
    );
    expect(await screen.findByText(/Your reason:/)).toBeInTheDocument();
    expect(
      getDB().returns?.some((r) => r.rejectionReason === "Used item"),
    ).toBe(true);
  });

  it("confirms receipt of an approved return", async () => {
    const user = userEvent.setup();
    const approved = getDB().returns?.find((r) => r.status === "APPROVED");
    expect(approved).toBeDefined();
    renderRoute(`/seller/returns/${approved!.id}`);
    await user.click(
      await screen.findByRole(
        "button",
        { name: "Confirm received" },
        { timeout: 8000 },
      ),
    );
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Confirm received",
      }),
    );
    expect(
      await screen.findByText("Nothing to do on this return."),
    ).toBeInTheDocument();
    expect(getDB().returns?.find((r) => r.id === approved!.id)?.status).toBe(
      "REFUNDED",
    );
  });
});
