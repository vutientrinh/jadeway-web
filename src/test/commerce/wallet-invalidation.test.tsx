import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { expect, it } from "vitest";
import { useCancelMarketplaceOrder } from "../../features/admin-marketplace/api";
import {
  useCheckout,
  useDecideReturn,
  useRetryPayment,
  useSellerOrderAction,
  useSellerReturnAction,
  useShopperOrderAction,
} from "../../features/commerce/api";
import { server } from "../setup";

const walletKeys = [
  ["wallet"],
  ["wallet", "me"],
  ["wallet", "transactions", "recent"],
];
const paidWithWallet = { method: "WALLET", status: "SUCCEEDED" };

function scenario<TInput>(
  name: string,
  path: string,
  useMutation: () => { mutateAsync: (input: TInput) => Promise<unknown> },
  input: TInput,
  response: Record<string, unknown>,
  invalidatesWallet = true,
) {
  return {
    name,
    path,
    response,
    invalidatesWallet,
    useRequest() {
      const mutation = useMutation();
      return () => mutation.mutateAsync(input);
    },
  };
}

const retry = {
  parentOrderId: "parent",
  paymentMethod: "WALLET",
  idempotencyKey: "retry",
} as const;

it.each([
  scenario(
    "immediate checkout",
    "/checkout",
    useCheckout,
    {
      addressId: "address",
      cartItemIds: ["cart-item"],
      shippingOptionIds: {},
      paymentMethod: "WALLET",
      idempotencyKey: "checkout",
    },
    { paymentIntent: paidWithWallet },
  ),
  scenario(
    "settled retry",
    "/me/orders/parent/pay",
    useRetryPayment,
    retry,
    paidWithWallet,
  ),
  scenario(
    "retry awaiting a code",
    "/me/orders/parent/pay",
    useRetryPayment,
    retry,
    { ...paidWithWallet, status: "REQUIRES_ACTION" },
    false,
  ),
  scenario(
    "shopper cancellation",
    "/me/orders/order/cancel",
    useShopperOrderAction,
    { id: "order", action: "cancel", reason: "Changed my mind" },
    { status: "CANCELLED" },
  ),
  scenario(
    "seller rejection",
    "/seller/orders/order/reject",
    useSellerOrderAction,
    { id: "order", action: "reject", reason: "Out of stock" },
    { status: "CANCELLED" },
  ),
  scenario(
    "staff cancellation",
    "/admin/marketplace-orders/order/cancel",
    useCancelMarketplaceOrder,
    { id: "order", reason: "Cancelled by staff" },
    { ok: true },
  ),
  scenario(
    "seller return refund",
    "/seller/returns/return/confirm-received",
    useSellerReturnAction,
    { id: "return", action: "confirm-received" },
    { status: "REFUNDED" },
  ),
  scenario(
    "staff dispute refund",
    "/admin/returns/return/decide",
    useDecideReturn,
    { id: "return", outcome: "REFUND", note: "Refund approved" },
    { status: "REFUNDED" },
  ),
])(
  "handles the wallet query family after $name",
  async ({ path, response, invalidatesWallet, useRequest }) => {
    const url = new URL(`/api${path}`, window.location.origin);
    server.use(http.post(url.href, () => HttpResponse.json(response)));
    const client = new QueryClient({
      defaultOptions: { queries: { staleTime: 30_000 } },
    });
    for (const key of walletKeys) client.setQueryData(key, "cached");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(useRequest, { wrapper });
    await act(async () => {
      await result.current();
    });
    for (const key of walletKeys) {
      expect(client.getQueryState(key)?.isInvalidated).toBe(invalidatesWallet);
    }
  },
);
