import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { request } from "../banking/client";
import type {
  AdminReturnDetail,
  AdminReturnSummary,
  Cart,
  Campaign,
  CatalogHome,
  Category,
  CategoryTreeItem,
  CheckoutQuote,
  CheckoutRequest,
  CheckoutResult,
  InventoryMovement,
  InventoryRow,
  Onboarding,
  OnboardingStep,
  OnboardingSteps,
  OrderSummary,
  OrderDetail,
  PageResponse,
  PaymentIntent,
  ReturnCreate,
  ReturnDetail,
  ReturnSummary,
  Returnable,
  SellerReturnDetail,
  SellerReturnSummary,
  ProductDetail,
  ProductSummary,
  ProductWrite,
  SellerDashboard,
  SellerOrderDetail,
  SellerProduct,
  SellerProfile,
  SellerSettings,
  ShopperNotification,
  ShopperOrder,
  UnreadCount,
} from "./types";
export const commerceKeys = {
  all: ["commerce"] as const,
  catalog: (params: Record<string, string | number | undefined> = {}) =>
    ["commerce", "catalog", params] as const,
  cart: ["commerce", "cart"] as const,
  campaigns: ["commerce", "campaigns"] as const,
  categories: ["commerce", "categories"] as const,
  notifications: (params: Params = {}) =>
    ["commerce", "notifications", params] as const,
  unreadCount: ["commerce", "notifications", "unread-count"] as const,
  orderSummary: ["commerce", "orders", "summary"] as const,
  payment: (id: string) => ["commerce", "payment", id] as const,
  orders: (params: Record<string, string | number | undefined> = {}) =>
    ["commerce", "orders", params] as const,
  seller: (
    resource: string,
    params: Record<string, string | number | undefined> = {},
  ) => ["commerce", "seller", resource, params] as const,
};
type Params = Record<string, string | number | boolean | undefined>;
function query(params: Params = {}) {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "") p.set(key, String(value));
  });
  return p.size ? `?${p}` : "";
}
function json(method: string, value?: unknown, key?: string): RequestInit {
  return {
    method,
    ...(value === undefined ? {} : { body: JSON.stringify(value) }),
    ...(key ? { headers: { "Idempotency-Key": key } } : {}),
  };
}
function useCommerceMutation<TInput, TOutput>(
  execute: (input: TInput) => Promise<TOutput>,
  /**
   * `quiet`: the caller shows its own success message instead of the global one.
   * `message`: the success toast text (default "Changes saved"); may depend on the input.
   */
  options: {
    quiet?: boolean;
    invalidateWallet?: (output: TOutput, input: TInput) => boolean;
    message?: string | ((input: TInput) => string);
  } = {},
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: execute,
    meta: options.quiet
      ? { suppressSuccessToast: true }
      : options.message
        ? { successMessage: options.message }
        : undefined,
    onSuccess: (output, input) =>
      Promise.all([
        client.invalidateQueries({ queryKey: commerceKeys.all }),
        ...(options.invalidateWallet?.(output, input)
          ? [client.invalidateQueries({ queryKey: ["wallet"] })]
          : []),
      ]),
  });
}
const isPaidWithWallet = (payment: PaymentIntent) =>
  payment.method === "WALLET" && payment.status === "SUCCEEDED";

export const useCategories = () =>
  useQuery({
    queryKey: commerceKeys.categories,
    queryFn: () => request<Category[]>("/catalog/categories"),
  });
export function buildCategoryTree(categories: Category[]): CategoryTreeItem[] {
  const childrenByParent = new Map<string, Category[]>();
  for (const category of categories) {
    if (category.parentId === null) continue;
    const children = childrenByParent.get(category.parentId) ?? [];
    children.push(category);
    childrenByParent.set(category.parentId, children);
  }
  return categories
    .filter((category) => category.parentId === null)
    .map((category) => ({
      ...category,
      children: childrenByParent.get(category.id) ?? [],
    }));
}
export const useCategoryTree = () =>
  useQuery({
    queryKey: commerceKeys.categories,
    queryFn: () => request<Category[]>("/catalog/categories"),
    select: buildCategoryTree,
  });
export const useCategoryPreview = (slug: string | null) =>
  useQuery({
    queryKey: commerceKeys.catalog({
      category: slug ?? "",
      sort: "best_selling",
      size: 4,
    }),
    queryFn: () =>
      request<PageResponse<ProductSummary>>(
        `/catalog/products${query({ category: slug ?? undefined, sort: "best_selling", size: 4 })}`,
      ),
    enabled: !!slug,
    staleTime: 5 * 60 * 1000,
  });
export const useCatalogHome = () =>
  useQuery({
    queryKey: ["commerce", "home"],
    queryFn: () => request<CatalogHome>("/catalog/home"),
  });
export const useCampaigns = () =>
  useQuery({
    queryKey: commerceKeys.campaigns,
    queryFn: () => request<Campaign[]>("/campaigns"),
  });
/** The mock sends categories and sellers on each product. Prefer distinct facets when supplied. */
type FacetOption = Pick<Category, "slug" | "name">;
export function useCatalogOptions(sellerSlug?: string) {
  return useQuery({
    queryKey: ["commerce", "catalog-options", sellerSlug],
    staleTime: 300000,
    queryFn: async ({ signal }) => {
      const options = new Map<string, FacetOption>();
      for (let page = 0; ; page++) {
        const result = await request<
          PageResponse<ProductSummary> & { facets?: FacetOption[] }
        >(
          "/catalog/products" +
            query({
              sellerSlug,
              page,
              size: 100,
              facet: sellerSlug ? "category" : "seller",
            }),
          { signal },
        );
        if (result.facets) return result.facets;
        for (const p of result.content) {
          const option = sellerSlug ? p.category : p.seller;
          if (option) options.set(option.slug, option);
        }
        if (!result.content.length || page + 1 >= result.totalPages)
          return [...options.values()];
      }
    },
  });
}
export const useCatalogProducts = (params: Params = {}) =>
  useQuery({
    queryKey: ["commerce", "catalog", params],
    queryFn: () =>
      request<PageResponse<ProductSummary>>(
        `/catalog/products${query(params)}`,
      ),
  });
export const useProduct = (slug: string) =>
  useQuery({
    queryKey: ["commerce", "product", slug],
    queryFn: () =>
      request<ProductDetail>(`/catalog/products/${encodeURIComponent(slug)}`),
    enabled: !!slug,
  });
// Product detail facts share the same cached request; these selectors keep
// consumers focused without adding endpoints or duplicate network requests.
export const useProductSpecs = (slug: string) => {
  const product = useProduct(slug);
  return { ...product, data: product.data?.specs };
};
export const useProductReviews = (slug: string) => {
  const product = useProduct(slug);
  return { ...product, data: product.data?.reviews };
};
export const useProductRatingBreakdown = (slug: string) => {
  const product = useProduct(slug);
  return { ...product, data: product.data?.ratingBreakdown };
};
export const useProductShippingEstimate = (slug: string) => {
  const product = useProduct(slug);
  return { ...product, data: product.data?.shippingEstimate };
};
export const useSellerProfile = (slug: string) =>
  useQuery({
    queryKey: ["commerce", "shop", slug],
    queryFn: () =>
      request<SellerProfile>(`/catalog/sellers/${encodeURIComponent(slug)}`),
    enabled: !!slug,
  });
export const useCart = () =>
  useQuery({
    queryKey: commerceKeys.cart,
    queryFn: () => request<Cart>("/cart"),
  });
export const useAddCartItem = () =>
  useCommerceMutation(
    (input: { variantId: string; quantity: number }) =>
      request<Cart>("/cart/items", json("POST", input)),
    { quiet: true },
  );
export const useUpdateCartItem = () =>
  useCommerceMutation(
    ({ id, ...input }: { id: string; quantity?: number; selected?: boolean }) =>
      request<Cart>(`/cart/items/${id}`, json("PATCH", input)),
    { quiet: true },
  );
export const useDeleteCartItem = () =>
  useCommerceMutation(
    (id: string) => request<Cart>(`/cart/items/${id}`, json("DELETE")),
    { quiet: true },
  );
export const useCheckoutQuote = () =>
  useCommerceMutation(
    (input: {
      cartItemIds: string[];
      addressId: string;
      shippingOptionIds?: Record<string, string>;
      voucherCode?: string;
    }) => request<CheckoutQuote>("/checkout/quote", json("POST", input)),
    { quiet: true },
  );
export const useCheckout = () =>
  useCommerceMutation(
    ({
      idempotencyKey,
      ...input
    }: CheckoutRequest & { idempotencyKey: string }) =>
      request<CheckoutResult>("/checkout", json("POST", input, idempotencyKey)),
    {
      message: "Order placed",
      invalidateWallet: ({ paymentIntent }) => isPaidWithWallet(paymentIntent),
    },
  );
export const usePaymentIntent = (id: string) =>
  useQuery({
    queryKey: commerceKeys.payment(id),
    queryFn: () => request<PaymentIntent>(`/payment-intents/${id}`),
    enabled: !!id,
    refetchInterval: (q) =>
      q.state.data &&
      ["CREATED", "PROCESSING", "REQUIRES_ACTION"].includes(q.state.data.status)
        ? 3000
        : false,
  });
export const useConfirmPayment = () =>
  useCommerceMutation(
    ({
      id,
      ...input
    }: {
      id: string;
      otpId: string;
      code: string;
      idempotencyKey: string;
    }) =>
      request<PaymentIntent>(
        `/payment-intents/${id}/confirm`,
        json(
          "POST",
          { otpId: input.otpId, code: input.code },
          input.idempotencyKey,
        ),
      ),
    { message: "Payment confirmed", invalidateWallet: isPaidWithWallet },
  );
export const useCancelPayment = () =>
  useCommerceMutation(
    (id: string) =>
      request<PaymentIntent>(`/payment-intents/${id}/cancel`, json("POST")),
    { message: "Payment cancelled" },
  );
export const useSimulatePayment = () =>
  useCommerceMutation(
    ({ id, outcome }: { id: string; outcome: "SUCCEEDED" | "FAILED" }) =>
      request<PaymentIntent>(
        `/dev/payment-intents/${id}/simulate`,
        json("POST", { outcome }),
      ),
    {
      message: ({ outcome }) =>
        outcome === "SUCCEEDED"
          ? "Payment simulated"
          : "Payment failure simulated",
    },
  );
export const useShopperOrders = (params: Params = {}) =>
  useQuery({
    queryKey: ["commerce", "orders", params],
    queryFn: () =>
      request<PageResponse<ShopperOrder>>(`/me/orders${query(params)}`),
  });
export const useOrderSummary = () =>
  useQuery({
    queryKey: commerceKeys.orderSummary,
    queryFn: () => request<OrderSummary>("/me/orders/summary"),
  });
export const useNotifications = (params: Params = {}) =>
  useQuery({
    queryKey: commerceKeys.notifications(params),
    queryFn: () =>
      request<PageResponse<ShopperNotification>>(
        `/me/notifications${query(params)}`,
      ),
  });
export const useUnreadCount = () =>
  useQuery({
    queryKey: commerceKeys.unreadCount,
    queryFn: () => request<UnreadCount>("/me/notifications/unread-count"),
  });
export const useMarkNotificationsRead = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { ids: string[] } | { all: true }) =>
      request<void>("/me/notifications/read", json("POST", input)),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ["commerce", "notifications"] }),
        client.invalidateQueries({ queryKey: commerceKeys.unreadCount }),
      ]),
  });
};
export const useShopperOrder = (id: string) =>
  useQuery({
    queryKey: ["commerce", "order", id],
    queryFn: () => request<OrderDetail>(`/me/orders/${id}`),
    enabled: !!id,
  });
export const useRetryPayment = () =>
  useCommerceMutation(
    ({
      parentOrderId,
      paymentMethod,
      idempotencyKey,
    }: {
      parentOrderId: string;
      paymentMethod: "WALLET" | "VIETQR";
      idempotencyKey: string;
    }) =>
      request<PaymentIntent>(
        `/me/orders/${parentOrderId}/pay`,
        json("POST", { paymentMethod }, idempotencyKey),
      ),
    { message: "Payment started", invalidateWallet: isPaidWithWallet },
  );
export const useShopperOrderAction = () =>
  useCommerceMutation(
    ({
      id,
      action,
      reason,
    }: {
      id: string;
      action: "cancel" | "confirm-received";
      reason?: string;
    }) =>
      request<OrderDetail>(
        `/me/orders/${id}/${action}`,
        json("POST", action === "cancel" ? { reason } : undefined),
      ),
    {
      quiet: true,
      invalidateWallet: (_order, { action }) => action === "cancel",
    },
  );
export const useOnboarding = () =>
  useQuery({
    queryKey: commerceKeys.seller("onboarding"),
    queryFn: () => request<Onboarding>("/seller/onboarding"),
  });
export const useSaveOnboarding = () =>
  useCommerceMutation(
    ({
      step,
      data,
    }: {
      step: OnboardingStep;
      data: NonNullable<OnboardingSteps[OnboardingStep]>;
    }) => request<Onboarding>(`/seller/onboarding/${step}`, json("PUT", data)),
    { message: "Step saved" },
  );
export const useSubmitOnboarding = () =>
  useCommerceMutation(
    () => request<Onboarding>("/seller/onboarding/submit", json("POST")),
    { message: "Submitted for review" },
  );
export const useApproveOnboarding = () =>
  useCommerceMutation(
    () => request<Onboarding>("/dev/seller/onboarding/approve", json("POST")),
    { message: "Shop approved" },
  );
export const useSellerDashboard = () =>
  useQuery({
    queryKey: commerceKeys.seller("dashboard"),
    queryFn: () => request<SellerDashboard>("/seller/dashboard"),
  });
export const useSellerProducts = (params: Params = {}) =>
  useQuery({
    queryKey: ["commerce", "seller", "products", params],
    queryFn: () =>
      request<PageResponse<SellerProduct>>(`/seller/products${query(params)}`),
  });
export const useSellerProduct = (id: string) =>
  useQuery({
    queryKey: ["commerce", "seller", "product", id],
    queryFn: () => request<ProductDetail>(`/seller/products/${id}`),
    enabled: !!id,
  });
export const useSaveSellerProduct = () =>
  useCommerceMutation(
    ({ id, data }: { id?: string; data: ProductWrite }) =>
      request<ProductDetail>(
        id ? `/seller/products/${id}` : "/seller/products",
        json(id ? "PUT" : "POST", data),
      ),
    { quiet: true },
  );
export const useDuplicateSellerProduct = () =>
  useCommerceMutation(
    async (id: string) => {
      const original = await request<ProductDetail>(`/seller/products/${id}`);
      const data: ProductWrite = {
        name: `${original.name} (copy)`,
        categorySlug: original.category.slug,
        description: original.description,
        images: original.images.map((url) => ({ url })),
        attributes: original.attributes,
        options: original.options,
        variants: original.variants.map((variant) => ({
          ...variant,
          id: undefined,
          sku: `${variant.sku}-COPY-${crypto.randomUUID().slice(0, 8)}`,
        })),
      };
      return request<ProductDetail>("/seller/products", json("POST", data));
    },
    { message: "Product duplicated" },
  );
export const useSellerProductAction = (options: { quiet?: boolean } = {}) =>
  useCommerceMutation(
    ({ id, action }: { id: string; action: "submit" | "hide" | "unhide" }) =>
      request<ProductDetail>(`/seller/products/${id}/${action}`, json("POST")),
    {
      ...options,
      message: ({ action }) =>
        ({
          submit: "Submitted for review",
          hide: "Product hidden",
          unhide: "Product visible again",
        })[action],
    },
  );
export const useInventory = (params: Params = {}) =>
  useQuery({
    queryKey: ["commerce", "seller", "inventory", params],
    queryFn: () => request<InventoryRow[]>(`/seller/inventory${query(params)}`),
  });
export const useInventoryMovements = (id: string) =>
  useQuery({
    queryKey: ["commerce", "seller", "movements", id],
    queryFn: () =>
      request<InventoryMovement[]>(`/seller/inventory/${id}/movements`),
    enabled: !!id,
  });
export const useAdjustInventory = () =>
  useCommerceMutation(
    ({ id, ...data }: { id: string; delta: number; reason: string }) =>
      request(`/seller/inventory/${id}/adjust`, json("POST", data)),
    { message: "Stock updated" },
  );
export const useSellerOrders = (params: Params = {}) =>
  useQuery({
    queryKey: ["commerce", "seller", "orders", params],
    queryFn: () =>
      request<PageResponse<SellerOrderDetail>>(
        `/seller/orders${query(params)}`,
      ),
  });
export const useSellerOrder = (id: string) =>
  useQuery({
    queryKey: ["commerce", "seller", "order", id],
    queryFn: () => request<SellerOrderDetail>(`/seller/orders/${id}`),
    enabled: !!id,
  });
export const useSellerOrderAction = () =>
  useCommerceMutation(
    ({
      id,
      action,
      reason,
    }: {
      id: string;
      action: "confirm" | "reject" | "pack" | "handover";
      reason?: string;
    }) =>
      request<SellerOrderDetail>(
        `/seller/orders/${id}/${action}`,
        json("POST", action === "reject" ? { reason } : undefined),
      ),
    {
      message: ({ action }) =>
        ({
          confirm: "Order confirmed",
          reject: "Order rejected",
          pack: "Order packed",
          handover: "Handed over to the carrier",
        })[action],
      invalidateWallet: (_order, { action }) => action === "reject",
    },
  );
export const useSellerSettings = () =>
  useQuery({
    queryKey: commerceKeys.seller("settings"),
    queryFn: () => request<SellerSettings>("/seller/settings"),
  });
export const useSaveSellerSettings = () =>
  useCommerceMutation(
    (data: SellerSettings) =>
      request<SellerSettings>("/seller/settings", json("PUT", data)),
    { message: "Settings saved" },
  );

// ---------- returns (TASK-040) ----------
const returnPoll = (q: {
  state: { data?: { status: string } };
}): number | false =>
  q.state.data &&
  ["REQUESTED", "APPROVED", "REJECTED", "DISPUTED"].includes(
    q.state.data.status,
  )
    ? 5000
    : false;
export const useReturnable = (orderId: string) =>
  useQuery({
    queryKey: ["commerce", "returnable", orderId],
    queryFn: () => request<Returnable>(`/me/orders/${orderId}/returnable`),
    enabled: !!orderId,
  });
export const useCreateReturn = () =>
  useCommerceMutation(
    ({ idempotencyKey, ...input }: ReturnCreate & { idempotencyKey: string }) =>
      request<ReturnDetail>("/me/returns", json("POST", input, idempotencyKey)),
    { quiet: true },
  );
export const useMyReturns = (params: Params = {}) =>
  useQuery({
    queryKey: ["commerce", "returns", params],
    queryFn: () =>
      request<PageResponse<ReturnSummary>>(`/me/returns${query(params)}`),
  });
export const useReturn = (id: string) =>
  useQuery({
    queryKey: ["commerce", "return", id],
    queryFn: () => request<ReturnDetail>(`/me/returns/${id}`),
    enabled: !!id,
    refetchInterval: returnPoll,
  });
export const useCancelReturn = () =>
  useCommerceMutation(
    (id: string) =>
      request<ReturnDetail>(`/me/returns/${id}/cancel`, json("POST")),
    { quiet: true },
  );
export const useReturnMessage = () =>
  useCommerceMutation(
    ({ id, text }: { id: string; text: string }) =>
      request<ReturnDetail>(
        `/me/returns/${id}/messages`,
        json("POST", { text }),
      ),
    { message: "Message sent" },
  );
export const useEscalateReturn = () =>
  useCommerceMutation(
    ({ id, note }: { id: string; note: string }) =>
      request<ReturnDetail>(
        `/me/returns/${id}/escalate`,
        json("POST", { note }),
      ),
    { quiet: true },
  );
export const useSellerReturns = (params: Params = {}) =>
  useQuery({
    queryKey: ["commerce", "seller", "returns", params],
    queryFn: () =>
      request<PageResponse<SellerReturnSummary>>(
        `/seller/returns${query(params)}`,
      ),
  });
export const useSellerReturn = (id: string) =>
  useQuery({
    queryKey: ["commerce", "seller", "return", id],
    queryFn: () => request<SellerReturnDetail>(`/seller/returns/${id}`),
    enabled: !!id,
    refetchInterval: returnPoll,
  });
export const useSellerReturnAction = () =>
  useCommerceMutation(
    ({
      id,
      ...input
    }: { id: string } & (
      | { action: "approve"; note?: string }
      | { action: "reject"; reason: string }
      | { action: "confirm-received" }
      | { action: "messages"; text: string }
    )) => {
      const { action, ...payload } = input;
      return request<SellerReturnDetail>(
        `/seller/returns/${id}/${action}`,
        json("POST", Object.keys(payload).length ? payload : undefined),
      );
    },
    {
      message: (input) =>
        ({
          approve: "Return approved",
          reject: "Return rejected",
          "confirm-received": "Return received",
          messages: "Message sent",
        })[input.action],
      invalidateWallet: (result, { action }) =>
        action === "confirm-received" && result.status === "REFUNDED",
    },
  );
export const useExpireReturnDeadline = () =>
  useCommerceMutation(
    (id: string) =>
      request<ReturnDetail>(`/dev/returns/${id}/expire-deadline`, json("POST")),
    { message: "Return deadline expired" },
  );
/** Dev: runs the daily "complete due orders" job; `force` skips the return window. */
export const useCompleteDueOrders = () =>
  useCommerceMutation(
    (force: boolean) =>
      request<{ completed: number; orderIds: string[] }>(
        `/dev/orders/complete-due${force ? "?force=true" : ""}`,
        json("POST"),
      ),
    { quiet: true },
  );
export const useAdminReturns = (params: Params = {}) =>
  useQuery({
    queryKey: ["commerce", "admin", "returns", params],
    queryFn: () =>
      request<PageResponse<AdminReturnSummary>>(
        `/admin/returns${query(params)}`,
      ),
  });
export const useAdminReturn = (id: string) =>
  useQuery({
    queryKey: ["commerce", "admin", "return", id],
    queryFn: () => request<AdminReturnDetail>(`/admin/returns/${id}`),
    enabled: !!id,
    refetchInterval: returnPoll,
  });
export const useDecideReturn = () =>
  useCommerceMutation(
    ({
      id,
      ...input
    }: {
      id: string;
      outcome: "REFUND" | "RELEASE";
      note: string;
    }) =>
      request<AdminReturnDetail>(
        `/admin/returns/${id}/decide`,
        json("POST", input),
      ),
    {
      message: "Decision recorded",
      invalidateWallet: (result, { outcome }) =>
        outcome === "REFUND" && result.status === "REFUNDED",
    },
  );
export const useAdminReturnMessage = () =>
  useCommerceMutation(
    ({ id, text }: { id: string; text: string }) =>
      request<AdminReturnDetail>(
        `/admin/returns/${id}/messages`,
        json("POST", { text }),
      ),
    { message: "Message sent" },
  );
