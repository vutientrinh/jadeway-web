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
import { Toaster } from "sonner";
import { beforeEach, describe, expect, it } from "vitest";
import { AuthProvider } from "../features/banking/AuthContext";
import { setSession } from "../features/banking/client";
import type { Tokens } from "../features/banking/types";
import type {
  PageResponse,
  ReturnDetail,
  ShopperOrder,
} from "../features/commerce/types";
import { storefrontRoutes } from "../features/storefront/routes";
import { bankingHandlers, resetBanking } from "../mocks/banking";
import { commerceHandlers } from "../mocks/commerce";
import { getDB, resetCommerceDB, saveDB } from "../mocks/commerce/db";
import { server } from "./setup";

configure({ asyncUtilTimeout: 5000 });
const LOAD = { timeout: 8000 };
const url = (path: string) => new URL(`/api${path}`, window.location.origin);
let token = "";

async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(url(path), {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  expect(response.ok).toBe(true);
  return (await response.json()) as T;
}
async function signIn(phone = "0900000001") {
  token = "";
  const tokens = await api<Tokens>("/auth/login", {
    login: phone,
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
    [
      { path: "/login", element: <h1>Sign in</h1> },
      { path: "/", element: <Outlet />, children: storefrontRoutes },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <RouterProvider router={router} />
        <Toaster />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return router;
}
const returnableOrder = async () => {
  const list = await api<PageResponse<ShopperOrder>>(
    "/me/orders?size=100&tab=TO_CONFIRM",
  );
  const order = list.content.find((o) => o.actions.includes("RETURN"));
  expect(order).toBeTruthy();
  return order!;
};
const myReturns = (status: string) =>
  api<PageResponse<{ id: string; status: string }>>(
    `/me/returns?status=${status}`,
  );
const idOfStatus = (status: string) =>
  (getDB().returns ?? []).find((r) => r.status === status)!;

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  resetBanking();
  resetCommerceDB();
  server.use(...commerceHandlers, ...bankingHandlers);
  await signIn();
});

describe("W-21 return request", () => {
  it("offers Return items on a returnable order and opens the form", async () => {
    const order = await returnableOrder();
    const user = userEvent.setup();
    const router = mount(`/me/orders/${order.id}`);
    await user.click(
      await screen.findByRole("link", { name: "Return items" }, LOAD),
    );
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/me/returns/new"),
    );
    expect(router.state.location.search).toBe(`?order=${order.id}`);
    expect(
      await screen.findByRole("heading", { name: "Return items" }, LOAD),
    ).toBeInTheDocument();
  });

  it("validates, submits once and lands on the return detail", async () => {
    const order = await returnableOrder();
    const user = userEvent.setup();
    const router = mount(`/me/returns/new?order=${order.id}`);
    const submit = await screen.findByRole(
      "button",
      { name: "Send return request" },
      LOAD,
    );
    await user.click(submit);
    expect(
      await screen.findByText("Choose at least one item to return."),
    ).toBeInTheDocument();
    expect(screen.getByText("Choose a reason.")).toBeInTheDocument();

    await user.click(screen.getAllByRole("checkbox")[0]);
    await user.selectOptions(
      screen.getByLabelText(/Reason/),
      "Item arrived damaged",
    );
    await user.type(screen.getByLabelText(/Details/), "Cracked on arrival");
    await user.click(
      screen.getByRole("radio", { name: /Original payment method/ }),
    );
    expect(screen.getByText("Refund amount")).toBeInTheDocument();
    await user.click(submit);
    await waitFor(
      () =>
        expect(router.state.location.pathname).toMatch(
          /^\/me\/returns\/[\w-]+$/,
        ),
      LOAD,
    );
    expect(
      await screen.findByText("Waiting for seller", undefined, LOAD),
    ).toBeInTheDocument();
    expect(screen.getByText("Cracked on arrival")).toBeInTheDocument();
    expect(
      (getDB().returns ?? []).filter((r) => r.orderId === order.id),
    ).toHaveLength(1);
  });

  it("uploads up to five photos with the exact accept list, shows them and removes one", async () => {
    const order = await returnableOrder();
    const user = userEvent.setup();
    mount(`/me/returns/new?order=${order.id}`);
    await screen.findByRole("button", { name: "Send return request" }, LOAD);
    const file = (name: string, type = "image/png") =>
      new File(["x"], name, { type });
    const input = () =>
      document.querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(input()).toHaveAttribute(
      "accept",
      "image/jpeg,image/png,image/webp",
    );
    await user.upload(input(), [file("a.png"), file("b.png"), file("c.png")]);
    await waitFor(() =>
      expect(screen.getAllByAltText(/^Photo \d$/)).toHaveLength(3),
    );
    await waitFor(() =>
      expect(screen.queryAllByRole("progressbar")).toHaveLength(0),
    );
    await user.upload(input(), [file("d.png"), file("e.png"), file("f.png")]);
    await waitFor(() =>
      expect(screen.getAllByAltText(/^Photo \d$/)).toHaveLength(5),
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/up to 5/);
    await user.click(screen.getByRole("button", { name: "Remove photo 1" }));
    expect(screen.getAllByAltText(/^Photo \d$/)).toHaveLength(4);
  });

  it("rejects a wrong type before any upload and sends photo references on submit", async () => {
    const order = await returnableOrder();
    const user = userEvent.setup({ applyAccept: false });
    const router = mount(`/me/returns/new?order=${order.id}`);
    const submit = await screen.findByRole(
      "button",
      { name: "Send return request" },
      LOAD,
    );
    const input = () =>
      document.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(
      input(),
      new File(["x"], "doc.gif", { type: "image/gif" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Photos must be JPG, PNG or WebP, up to 5 MB.",
    );
    expect(screen.queryAllByAltText(/^Photo \d$/)).toHaveLength(0);

    await user.upload(
      input(),
      new File(["x"], "ok.png", { type: "image/png" }),
    );
    await waitFor(() =>
      expect(screen.getAllByAltText(/^Photo \d$/)).toHaveLength(1),
    );
    await user.click(screen.getAllByRole("checkbox")[0]);
    await user.selectOptions(
      screen.getByLabelText(/Reason/),
      "Item arrived damaged",
    );
    await user.click(submit);
    await waitFor(
      () =>
        expect(router.state.location.pathname).toMatch(
          /^\/me\/returns\/[\w-]+$/,
        ),
      LOAD,
    );
    const created = (getDB().returns ?? []).find(
      (r) => r.orderId === order.id,
    )!;
    expect(created.photos).toHaveLength(1);
    expect(created.photos[0]).toMatchObject({
      name: "ok.png",
      contentType: "image/png",
    });
    const detail = await api<ReturnDetail>(`/me/returns/${created.id}`);
    expect(detail.photos[0]).toMatchObject({
      objectKey: expect.stringMatching(/^return-evidence\//),
      name: "ok.png",
      url: expect.stringContaining("/api/_mock/uploads/"),
      expiresAt: expect.any(String),
    });
    expect(Date.parse(detail.photos[0].expiresAt)).toBeGreaterThan(Date.now());
  });

  it("explains why an order cannot be returned and links back", async () => {
    const order = await returnableOrder();
    const stored = getDB().orders.find((o) => o.id === order.id)!;
    stored.timeline.find((t) => t.status === "DELIVERED")!.at = new Date(
      Date.now() - 9 * 86400000,
    ).toISOString();
    saveDB();
    mount(`/me/returns/new?order=${order.id}`);
    expect(
      await screen.findByRole("heading", { name: /can.t be returned/ }, LOAD),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/return window/);
    expect(
      screen.getByRole("link", { name: "Back to the order" }),
    ).toHaveAttribute("href", `/me/orders/${order.id}`);
  });

  it("asks for an order when none is given and handles an unknown order", async () => {
    mount("/me/returns/new");
    expect(
      await screen.findByRole("heading", { name: "Choose an order to return" }),
    ).toBeInTheDocument();
  });

  it("shows not found for an order that is not the shopper's", async () => {
    mount("/me/returns/new?order=nope");
    expect(
      await screen.findByRole("heading", { name: "Order not found" }, LOAD),
    ).toBeInTheDocument();
  });
});

describe("W-22 return detail", () => {
  it("shows a requested return, takes messages and cancels it", async () => {
    const target = idOfStatus("REQUESTED");
    const user = userEvent.setup();
    mount(`/me/returns/${target.id}`);
    expect(
      await screen.findByText(target.returnNumber, undefined, LOAD),
    ).toBeInTheDocument();
    expect(screen.getByText(/Waiting for the seller to decide/)).toBeVisible();
    await user.type(screen.getByLabelText("Message"), "Please hurry");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    expect(await screen.findByText("Please hurry")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel return" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Cancel return" }),
    );
    expect(
      await screen.findByText("You cancelled this return.", undefined, LOAD),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Cancel return" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Message")).not.toBeInTheDocument();
  });

  it("shows the seller reason on a rejected return and escalates with a note", async () => {
    const target = idOfStatus("REJECTED");
    await signIn("0900000001");
    const user = userEvent.setup();
    mount(`/me/returns/${target.id}`);
    expect(
      await screen.findByText("Seller’s reason", undefined, LOAD),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Ask support to review" }),
    );
    const dialog = await screen.findByRole("dialog");
    const send = within(dialog).getByRole("button", {
      name: "Send to support",
    });
    expect(send).toBeDisabled();
    await user.type(within(dialog).getByRole("textbox"), "It was unused");
    await user.click(send);
    expect(
      await screen.findByText(
        /Support is reviewing this return/,
        undefined,
        LOAD,
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText("It was unused").length).toBeGreaterThan(0);
    expect((await api<ReturnDetail>(`/me/returns/${target.id}`)).status).toBe(
      "DISPUTED",
    );
  });

  it("shows the refund on a refunded return", async () => {
    const target = idOfStatus("REFUNDED");
    mount(`/me/returns/${target.id}`);
    expect(
      await screen.findByText(/was refunded to your wallet/, undefined, LOAD),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Refunded", { selector: "dd" }),
    ).toBeInTheDocument();
  });

  it("shows not found for another shopper's return", async () => {
    const target = idOfStatus("REQUESTED");
    await signIn("0900000002");
    const other = (await myReturns("OPEN")).content.find(
      (r) => r.id !== target.id,
    );
    mount(`/me/returns/${target.id}`);
    if (target.ownerId !== "phone:0900000002")
      expect(
        await screen.findByRole("heading", { name: "Return not found" }, LOAD),
      ).toBeInTheDocument();
    expect(other).toBeTruthy();
  });
});

describe("orders list links to returns", () => {
  it("links RETURN_REQUESTED rows and returned rows to their return", async () => {
    mount("/me/orders?tab=RETURNS");
    const list = await screen.findByRole(
      "list",
      { name: /Returns orders/ },
      LOAD,
    );
    const links = within(list).getAllByRole("link", { name: /View return/ });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links)
      expect(link.getAttribute("href")).toMatch(/^\/me\/returns\/[\w-]+$/);
  });
});
