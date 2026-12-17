import {
  rememberProduct,
  recentProducts,
  clearRecent,
} from "../features/storefront/recent";
import Big from "big.js";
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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import type { CheckoutResult } from "../features/commerce/types";
import { AuthProvider } from "../features/banking/AuthContext";
import { setSession } from "../features/banking/client";
import type { Tokens } from "../features/banking/types";
import { storefrontRoutes } from "../features/storefront/routes";
import {
  bankingHandlers,
  bankingTrialBalance,
  resetBanking,
} from "../mocks/banking";
import { commerceHandlers } from "../mocks/commerce";
import { getDB, resetCommerceDB, saveDB } from "../mocks/commerce/db";
import { paymentPort } from "../mocks/commerce/paymentPort";
import { server } from "./setup";

// Lazy route chunks load slowly under full-suite load: wait longer (never retry).
configure({ asyncUtilTimeout: 5000 });
const url = (path: string) => new URL(`/api${path}`, window.location.origin);
let token = "";
/** Lazy route chunks + MSW under full-suite load can take a few seconds (no retries). */
const LOAD = { timeout: 8000 };

async function api(path: string, body?: unknown, idempotencyKey?: string) {
  const response = await fetch(url(path), {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  expect(response.ok).toBe(true);
  return response.json();
}

async function signIn(phone = "0900000001") {
  token = "";
  const tokens = (await api("/auth/login", {
    login: phone,
    password: "demo123",
  })) as Tokens;
  token = tokens.accessToken;
  setSession(tokens);
}

async function fundWallet(value: string) {
  const top = (await api(
    "/wallets/me/top-ups",
    { amount: value, method: "VIETQR" },
    `fund-${value}`,
  )) as { reference: string };
  const [account] = (await api("/bank-sim/accounts")) as { id: string }[];
  await fetch(url("/bank-sim/failure-config"), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      delayMs: 0,
      declineRate: 0,
      duplicateCallback: false,
    }),
  });
  await api(
    "/bank-sim/transfers",
    { fromAccountId: account.id, toReference: top.reference, amount: value },
    `fund-transfer-${value}`,
  );
  const wallet = (await api("/wallets/me")) as { availableBalance: string };
  expect(new Big(wallet.availableBalance).gte(value)).toBe(true);
}

const addAddress = () =>
  api("/me/addresses", {
    recipient: "Nguyen Van An",
    phone: "0900000001",
    address: "12 Le Loi, District 1, Ho Chi Minh City",
  });

/** In-stock live products, cheapest first, one per seller. */
function productsFromDifferentSellers(count: number) {
  const seen = new Set<string>();
  return getDB()
    .products.filter(
      (p) => p.status === "LIVE" && p.variants.some((v) => v.stock > 1),
    )
    .sort((a, b) => Number(a.price) - Number(b.price))
    .filter((p) => !seen.has(p.seller.id) && !!seen.add(p.seller.id))
    .slice(0, count);
}
const firstInStock = (slug: string) =>
  getDB()
    .products.find((p) => p.slug === slug)!
    .variants.find((v) => v.stock > 1)!;

function mount(
  path: string,
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  }),
) {
  const router = createMemoryRouter(
    [
      { path: "/login", element: <h1>Sign in</h1> },
      { path: "/wallet/top-up", element: <h1>Top up</h1> },
      { path: "/", element: <Outlet />, children: storefrontRoutes },
    ],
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

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  resetBanking();
  resetCommerceDB();
  server.use(...commerceHandlers, ...bankingHandlers);
  vi.spyOn(paymentPort, "available").mockResolvedValue("50000000");
  await signIn();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("storefront flow", () => {
  // A long multi-step flow (sign-in, two carts, checkout, OTP): slow when the whole suite runs in parallel.
  it(
    "browses, adds from two sellers, checks out and pays with wallet",
    { timeout: 45000 },
    async () => {
      await fundWallet("3000000");
      const user = userEvent.setup();
      const [a, b] = productsFromDifferentSellers(2);
      const router = mount(`/p/${a.slug}`);
      await user.click(
        await screen.findByRole("button", { name: "Add to cart" }, LOAD),
      );
      await waitFor(() =>
        expect(getDB().cart.some((i) => i.productSlug === a.slug)).toBe(true),
      );
      await router.navigate(`/p/${b.slug}`);
      await screen.findByRole("heading", { level: 1, name: b.name });
      await user.click(screen.getByRole("button", { name: "Buy now" }));

      expect(
        await screen.findByRole("heading", { name: "Cart" }),
      ).toBeInTheDocument();
      expect(
        await screen.findByRole("region", { name: a.seller.name }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("region", { name: b.seller.name }),
      ).toBeInTheDocument();
      expect(
        await screen.findByText(/held until you confirm delivery/i),
      ).toBeVisible();
      expect(
        await screen.findByRole("link", { name: /Wallet balance/ }),
      ).toHaveAttribute("href", "/wallet/top-up");
      await user.click(screen.getByRole("link", { name: "Check out (2)" }));

      // No saved address yet: items and their subtotal show at once, the address form is open,
      // and Place order says why it is disabled (TASK-025 C1).
      const form = await screen.findByRole("group", { name: "New address" });
      const summary = screen.getByRole("region", { name: "Order summary" });
      expect(
        within(summary).getByText("Total before shipping"),
      ).toBeInTheDocument();
      expect(within(summary).queryByText("₫0")).not.toBeInTheDocument();
      expect(
        within(summary).getByText("Add an address first"),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Place order" }),
      ).toBeDisabled();
      expect(
        screen.getByRole("button", { name: "Place order" }),
      ).toHaveAccessibleDescription(
        "Add a delivery address to place your order.",
      );
      await user.type(
        within(form).getByLabelText("Recipient"),
        "Nguyen Van An",
      );
      await user.type(within(form).getByLabelText("Phone"), "0900000001");
      await user.type(
        within(form).getByLabelText("Address"),
        "12 Le Loi, HCMC",
      );
      await user.click(
        within(form).getByRole("button", { name: "Save and use this address" }),
      );
      expect(
        await screen.findByRole("radio", { name: /12 Le Loi, HCMC/ }),
      ).toBeChecked();

      // Shipping per seller from the quote; choose express for the first seller.
      const sellerBlock = await screen.findByRole(
        "region",
        { name: a.seller.name },
        LOAD,
      );
      await user.click(
        await within(sellerBlock).findByRole(
          "radio",
          { name: /Express/ },
          LOAD,
        ),
      );
      await user.click(screen.getByRole("button", { name: "Place order" }));

      const otp = await screen
        .findByLabelText("One-time code", {}, { timeout: 3000 })
        .catch(() => null);
      if (otp) {
        await user.type(otp, "123456");
        await user.click(
          screen.getByRole("button", { name: "Confirm payment" }),
        );
      }
      expect(
        await screen.findByRole(
          "heading",
          { name: "Order placed and paid" },
          LOAD,
        ),
      ).toBeInTheDocument();
      expect(screen.getAllByRole("link", { name: "Track" })).toHaveLength(2);
      const parent = getDB().orders.at(-1)!.parentOrderId;
      const placed = getDB().orders.filter((o) => o.parentOrderId === parent);
      expect(placed.map((o) => o.status)).toEqual(["PAID", "PAID"]);
    },
  );

  it("offers a top-up when the wallet is short and allows VietQR instead", async () => {
    vi.spyOn(paymentPort, "available").mockResolvedValue("100000");
    const user = userEvent.setup();
    const [a] = productsFromDifferentSellers(1);
    await addAddress();
    await api("/cart/items", {
      variantId: firstInStock(a.slug).id,
      quantity: 1,
    });
    mount("/checkout");
    const alert = await screen.findByRole("alert", {}, LOAD);
    expect(alert).toHaveTextContent("Your wallet is short by");
    expect(within(alert).getByRole("link", { name: /Top up/ })).toHaveAttribute(
      "href",
      expect.stringMatching(/^\/wallet\/top-up\?amount=\d+$/),
    );
    expect(screen.getByRole("button", { name: "Place order" })).toBeDisabled();
    await user.click(screen.getByRole("radio", { name: /VietQR/ }));
    expect(screen.getByRole("button", { name: "Place order" })).toBeEnabled();
  });

  it("pays with VietQR through the dev simulator", async () => {
    const user = userEvent.setup();
    const [a] = productsFromDifferentSellers(1);
    await addAddress();
    await api("/cart/items", {
      variantId: firstInStock(a.slug).id,
      quantity: 1,
    });
    mount("/checkout");
    await user.click(await screen.findByRole("radio", { name: /VietQR/ }));
    const place = screen.getByRole("button", { name: "Place order" });
    await waitFor(() => expect(place).toBeEnabled(), LOAD);
    await user.click(place);
    expect(
      await screen.findByRole("heading", { name: "Pay with VietQR" }, LOAD),
    ).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent(/1[45]:\d\d/);
    await user.click(screen.getByRole("button", { name: "Simulate success" }));
    expect(
      await screen.findByRole(
        "heading",
        { name: "Order placed and paid" },
        LOAD,
      ),
    ).toBeInTheDocument();
  });

  it("settles a VietQR payment intent through the bank-sim callback into escrow", async () => {
    const [product] = productsFromDifferentSellers(1);
    const address = (await addAddress()) as { id: string };
    await api("/cart/items", {
      variantId: firstInStock(product.slug).id,
      quantity: 1,
    });
    const cart = (await api("/cart")) as {
      groups: { items: { id: string }[] }[];
    };
    const cartItemIds = cart.groups.flatMap((group) =>
      group.items.map((item) => item.id),
    );
    const quote = (await api("/checkout/quote", {
      cartItemIds,
      addressId: address.id,
    })) as {
      groups: { seller: { id: string }; selectedShippingOptionId: string }[];
    };
    const shippingOptionIds = Object.fromEntries(
      quote.groups.map((group) => [
        group.seller.id,
        group.selectedShippingOptionId,
      ]),
    );
    const checkoutResponse = await fetch(url("/checkout"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "Idempotency-Key": "bank-sim-commerce-checkout",
      },
      body: JSON.stringify({
        cartItemIds,
        addressId: address.id,
        shippingOptionIds,
        paymentMethod: "VIETQR",
      }),
    });
    expect(checkoutResponse.status).toBe(200);
    const checkout = (await checkoutResponse.json()) as {
      paymentIntent: { id: string; reference: string; amount: string };
      parentOrderId: string;
    };
    const banking = JSON.parse(
      localStorage.getItem("payment-banking-mock-v3")!,
    ) as {
      users: { id: string; phone: string }[];
      journals: {
        reference: string;
        lines: { account: string; debit: string; credit: string }[];
      }[];
    };
    const owner = banking.users.find((user) => user.phone === "0900000001")!;
    const transfer = await fetch(url("/bank-sim/transfers"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": "bank-sim-commerce-transfer",
      },
      body: JSON.stringify({
        fromAccountId: owner.id,
        toReference: checkout.paymentIntent.reference,
        amount: checkout.paymentIntent.amount,
      }),
    });
    expect(transfer.status).toBe(200);
    expect(
      getDB().intents.find((intent) => intent.id === checkout.paymentIntent.id)
        ?.status,
    ).toBe("SUCCEEDED");
    expect(
      getDB()
        .orders.filter(
          (order) => order.parentOrderId === checkout.parentOrderId,
        )
        .every(
          (order) =>
            order.status === "PAID" && order.actions.includes("CANCEL"),
        ),
    ).toBe(true);
    const saved = JSON.parse(
      localStorage.getItem("payment-banking-mock-v3")!,
    ) as typeof banking;
    const journal = saved.journals.find(
      (entry) =>
        entry.reference === `COMMERCE-VIETQR:${checkout.paymentIntent.id}`,
    )!;
    expect(journal.lines).toEqual([
      { account: "1010", debit: checkout.paymentIntent.amount, credit: "0" },
      { account: "2030", debit: "0", credit: checkout.paymentIntent.amount },
    ]);
    expect(bankingTrialBalance()).toBe("0");
  });
  async function placeVietQrForPaymentState() {
    const a = getDB().products[2];
    const address = (await addAddress()) as { id: string };
    await api("/cart/items", {
      variantId: firstInStock(a.slug).id,
      quantity: 1,
    });
    const cart = (await api("/cart")) as {
      groups: { seller: { id: string }; items: { id: string }[] }[];
    };
    const response = await fetch(url("/checkout"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "Idempotency-Key": "expiry-test",
      },
      body: JSON.stringify({
        cartItemIds: cart.groups.flatMap((g) => g.items.map((i) => i.id)),
        addressId: address.id,
        shippingOptionIds: Object.fromEntries(
          cart.groups.map((g) => [g.seller.id, "standard"]),
        ),
        paymentMethod: "VIETQR",
      }),
    });
    return (await response.json()) as CheckoutResult;
  }

  it("shows expiry and links to shopping and orders without a retry", async () => {
    const result = await placeVietQrForPaymentState();
    await api("/dev/payment-intents/" + result.paymentIntent.id + "/simulate", {
      outcome: "FAILED",
    });
    const intent = getDB().intents.find(
      (i) => i.id === result.paymentIntent.id,
    )!;
    intent.expiresAt = new Date(Date.now() - 1000).toISOString();
    saveDB();

    mount(`/pay/${intent.id}`);
    expect(
      await screen.findByRole("heading", { name: "Payment expired" }, LOAD),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Try again/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Continue shopping" }),
    ).toHaveAttribute("href", "/");
    expect(
      screen.getByRole("link", { name: "View my orders" }),
    ).toHaveAttribute("href", "/me/orders");
  });

  it("resends a failed retry with the same key and opens the new intent for the original order", async () => {
    const user = userEvent.setup();
    const checkout = await placeVietQrForPaymentState();
    const id = checkout.paymentIntent.id;
    await api("/dev/payment-intents/" + id + "/simulate", {
      outcome: "FAILED",
    });
    const endpoint = url("/me/orders/" + checkout.parentOrderId + "/pay").href;
    const keys: (string | null)[] = [];
    const observe = ({ request }: { request: Request }) => {
      if (request.url === endpoint)
        keys.push(request.headers.get("Idempotency-Key"));
    };
    server.events.on("request:start", observe);
    server.use(
      http.post(
        endpoint,
        () =>
          HttpResponse.json(
            { detail: "Payment is temporarily unavailable." },
            { status: 503 },
          ),
        { once: true },
      ),
    );
    try {
      const router = mount("/pay/" + id);
      const button = await screen.findByRole(
        "button",
        { name: "Try again with wallet" },
        LOAD,
      );
      expect(
        screen.getByText(/no money was taken and the items are still held/i),
      ).toBeInTheDocument();
      await user.click(button);
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Payment is temporarily unavailable.",
      );
      await user.click(button);
      await screen.findByRole("heading", { name: "Payment received" }, LOAD);
      const next = getDB().intents.find(
        (intent) =>
          intent.parentOrderId === checkout.parentOrderId && intent.id !== id,
      )!;
      expect(next.status).toBe("SUCCEEDED");
      expect(router.state.location.pathname).toBe("/pay/" + next.id);
      expect(keys).toHaveLength(2);
      expect(keys[0]).toBeTruthy();
      expect(keys[0]).toBe(keys[1]);
    } finally {
      server.events.removeListener("request:start", observe);
    }
  });

  it("shows released items and no retry action after cancelling a payment", async () => {
    const user = userEvent.setup();
    const checkout = await placeVietQrForPaymentState();
    mount("/pay/" + checkout.paymentIntent.id);
    await user.click(
      await screen.findByRole(
        "button",
        {
          name: "Cancel payment and release items",
        },
        LOAD,
      ),
    );
    expect(
      await screen.findByRole("heading", { name: "Payment cancelled" }, LOAD),
    ).toBeInTheDocument();
    expect(
      screen.getByText("No money was taken and the items were released."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Try again/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Continue shopping" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "View my orders" }),
    ).toBeInTheDocument();
  });

  it("asks for OTP on a tier-one wallet order above 2M and still refuses a P2P transfer", async () => {
    await fundWallet("3000000");
    const users = JSON.parse(
      localStorage.getItem("payment-banking-mock-v3")!,
    ) as {
      users: { id: string; phone: string }[];
    };
    const recipientUserId = users.users.find(
      (user) => user.phone === "0900000002",
    )!.id;
    const transfer = await fetch(url("/wallets/me/transfers"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
        "Idempotency-Key": "task-078-p2p",
      },
      body: JSON.stringify({ recipientUserId, amount: "2000001" }),
    });
    expect(transfer.status).toBe(422);
    expect((await transfer.json()).detail).toBe(
      "Per-transaction limit exceeded.",
    );

    const product = getDB().products[2];
    product.variants[0].price = "2000001";
    const address = (await addAddress()) as { id: string };
    await api("/cart/items", {
      variantId: product.variants[0].id,
      quantity: 1,
    });
    const cart = (await api("/cart")) as {
      groups: { items: { id: string }[] }[];
    };
    const checkout = (await api(
      "/checkout",
      {
        addressId: address.id,
        cartItemIds: [cart.groups[0].items[0].id],
        shippingOptionIds: { [product.seller.id]: "standard" },
        paymentMethod: "WALLET",
      },
      "task-078-wallet",
    )) as CheckoutResult;
    expect(BigInt(checkout.paymentIntent.amount)).toBeGreaterThan(2000000n);
    expect(checkout.paymentIntent.status).toBe("REQUIRES_ACTION");
    const client = new QueryClient({
      defaultOptions: { queries: { staleTime: 30_000, retry: false } },
    });
    const walletKeys = [
      ["wallet"],
      ["wallet", "me"],
      ["wallet", "transactions", "recent"],
    ];
    for (const key of walletKeys) client.setQueryData(key, "before payment");
    const user = userEvent.setup();
    mount(`/pay/${checkout.paymentIntent.id}`, client);
    await user.type(
      await screen.findByLabelText("One-time code", {}, LOAD),
      "123456",
    );
    await user.click(screen.getByRole("button", { name: "Confirm payment" }));
    expect(
      await screen.findByRole("heading", { name: "Payment received" }, LOAD),
    ).toBeVisible();
    for (const key of walletKeys)
      expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    expect(
      getDB().orders.find((order) => order.id === checkout.sellerOrders[0].id)
        ?.status,
    ).toBe("PAID");
  });

  it("clears the cancellation error when retrying and resets the dialog on reopen", async () => {
    const checkout = await placeVietQrForPaymentState();
    await api(`/dev/payment-intents/${checkout.paymentIntent.id}/simulate`, {
      outcome: "SUCCEEDED",
    });
    const { id } = checkout.sellerOrders[0];
    let finishRetry!: () => void;
    const retry = new Promise<void>((resolve) => {
      finishRetry = resolve;
    });
    let attempts = 0;
    server.use(
      http.post(url(`/me/orders/${id}/cancel`).href, async () => {
        attempts += 1;
        if (attempts === 2) await retry;
        return HttpResponse.json(
          { detail: `Refund unavailable (${attempts}).` },
          { status: 409 },
        );
      }),
    );

    const user = userEvent.setup();
    mount(`/me/orders/${id}`);
    const open = await screen.findByRole(
      "button",
      { name: "Cancel order" },
      LOAD,
    );
    await user.click(open);
    const dialog = within(await screen.findByRole("dialog"));
    await user.click(dialog.getByRole("radio", { name: "Changed my mind" }));
    const submit = dialog.getByRole("button", { name: "Cancel order" });
    await user.click(submit);
    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Refund unavailable (1).",
    );
    await user.click(submit);
    expect(submit).toBeDisabled();
    expect(
      dialog.getByRole("radio", { name: "Changed my mind" }),
    ).toBeChecked();
    expect(dialog.queryByRole("alert")).toBeNull();
    finishRetry();
    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Refund unavailable (2).",
    );

    await user.click(dialog.getByRole("button", { name: "Keep order" }));
    await user.click(open);
    const reopened = within(await screen.findByRole("dialog"));
    expect(reopened.queryByRole("alert")).toBeNull();
    for (const radio of reopened.getAllByRole("radio")) {
      expect(radio).not.toBeChecked();
    }
    expect(
      getDB().orders.find((candidate) => candidate.id === id)?.status,
    ).toBe("PAID");
  });
  it("keeps cart quantities between 1 and stock", async () => {
    const user = userEvent.setup();
    const [a] = productsFromDifferentSellers(1);
    const variant = firstInStock(a.slug);
    await api("/cart/items", { variantId: variant.id, quantity: 1 });
    mount("/cart");
    const input = await screen.findByLabelText(`Quantity of ${a.name}`, {
      selector: "input",
    });
    expect(
      screen.getByRole("button", { name: `Decrease quantity of ${a.name}` }),
    ).toBeDisabled();
    await user.clear(input);
    await user.type(input, "999");
    await user.tab();
    await waitFor(() => expect(input).toHaveValue(String(variant.stock)));
    expect(getDB().cart[0].quantity).toBe(variant.stock);
    expect(
      screen.getByRole("button", { name: `Increase quantity of ${a.name}` }),
    ).toBeDisabled();
  });

  it("sends guests to sign in when they add to cart", async () => {
    sessionStorage.clear();
    const user = userEvent.setup();
    const [a] = productsFromDifferentSellers(1);
    const router = mount(`/p/${a.slug}`);
    await user.click(
      await screen.findByRole("button", { name: "Add to cart" }, LOAD),
    );
    expect(router.state.location.pathname).toBe("/login");
  });
});

describe("search URL state", () => {
  it("accepts cat and keeps seller and layout across URL updates", async () => {
    const user = userEvent.setup(),
      [product] = productsFromDifferentSellers(1);
    const router = mount("/search?cat=" + product.category.slug);
    await screen.findByRole("list", { name: "Products" });
    await user.click(
      await screen.findByRole("radio", { name: product.seller.name }),
    );
    await user.click(screen.getByRole("button", { name: "List view" }));
    expect(router.state.location.search).toContain(
      "sellerSlug=" + product.seller.slug,
    );
    expect(router.state.location.search).toContain(
      "category=" + product.category.slug,
    );
    expect(router.state.location.search).toContain("view=list");
  });
  it("filters categories within the current shop", async () => {
    const [product] = productsFromDifferentSellers(1);
    const router = mount("/shop/" + product.seller.slug);
    const select = await screen.findByLabelText(/Shop category/);
    await userEvent.selectOptions(select, product.category.slug);
    expect(router.state.location.search).toContain(
      "category=" + product.category.slug,
    );
  });
  it("shows the refunded return breakdown", async () => {
    const order = getDB().orders.find((o) => o.status === "REFUNDED")!;
    mount("/me/orders/" + order.id);
    expect(await screen.findByText("Refund breakdown")).toBeVisible();
    expect(screen.getByText("Total refunded")).toBeVisible();
    expect(screen.getByText("Refunded to")).toBeVisible();
  });
  it("deduplicates, caps and clears browsing history", () => {
    const products = getDB().products.slice(0, 14);
    products.forEach(rememberProduct);
    rememberProduct(products[3]);
    expect(recentProducts()).toHaveLength(12);
    expect(recentProducts()[0].id).toBe(products[3].id);
    clearRecent();
    expect(recentProducts()).toEqual([]);
  });
  it("shows recently viewed products after returning home", async () => {
    const [product] = productsFromDifferentSellers(1);
    const router = mount("/p/" + product.slug);
    await screen.findByRole("heading", { name: product.name });
    await router.navigate("/");
    expect(
      await screen.findByRole("heading", { name: "Recently viewed" }),
    ).toBeVisible();
  });

  it("requests a parent directly on a fresh success visit", async () => {
    server.use(
      http.get("*/api/me/orders", ({ request }) =>
        HttpResponse.json({
          content:
            new URL(request.url).searchParams.get("parentOrderId") === "old"
              ? [
                  {
                    id: "child",
                    parentOrderId: "old",
                    orderNumber: "OLD",
                    seller: { name: "Old shop" },
                    total: "1000",
                  },
                ]
              : [],
        }),
      ),
    );
    mount("/orders/success/old");
    expect(await screen.findByText("Old shop")).toBeVisible();
  });

  it("keeps sort, category, rating and page in the URL and clears them", async () => {
    const user = userEvent.setup();
    const router = mount("/search?q=e");
    expect(
      await screen.findByRole("heading", { name: "Results for “e”" }),
    ).toBeInTheDocument();
    await screen.findByRole("list", { name: "Products" }, LOAD);

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Sort by" }),
      "price_asc",
    );
    expect(router.state.location.search).toContain("sort=price_asc");

    const filters = screen.getByRole("complementary", { name: "Filters" });
    await user.click(
      await within(filters).findByRole("radio", { name: "Electronics" }),
    );
    let params = new URLSearchParams(router.state.location.search);
    expect(params.get("category")).toBe("electronics");
    expect(params.get("q")).toBe("e");
    expect(params.get("sort")).toBe("price_asc");

    await user.click(
      within(filters).getByRole("radio", { name: "4 stars & up" }),
    );
    params = new URLSearchParams(router.state.location.search);
    expect(params.get("minRating")).toBe("4");

    // Back button restores the previous filters.
    await router.navigate(-1);
    await waitFor(() =>
      expect(
        new URLSearchParams(router.state.location.search).get("minRating"),
      ).toBeNull(),
    );

    await user.click(
      within(filters).getByRole("button", { name: "Clear filters" }),
    );
    expect(router.state.location.search).toBe("?q=e");
  });

  it("category page is search pre-filtered by the path", async () => {
    const router = mount("/c/electronics");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Electronics" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("navigation", { name: "Sub-categories" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/c/electronics");
  });
});
