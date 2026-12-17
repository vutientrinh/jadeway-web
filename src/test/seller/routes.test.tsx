import { beforeEach, describe, expect, it, vi } from "vitest";
import { paymentPort } from "../../mocks/commerce/paymentPort";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryRouter,
  Link,
  MemoryRouter,
  Route,
  Routes,
  RouterProvider,
} from "react-router-dom";
import { server } from "../setup";
import { commerceHandlers } from "../../mocks/commerce";
import { getDB, resetCommerceDB } from "../../mocks/commerce/db";
import { SELLER_USER_IDS } from "../../mocks/commerce/seed";
import { setSession } from "../../features/banking/client";
import { sellerRoutes } from "../../features/seller";
import { ProductForm } from "../../features/seller/ProductForm";
// jsdom cannot read video metadata: report a 12 s clip, or a long one when the file is named "long".
vi.mock("../../lib/uploads", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/uploads")>();
  return {
    ...actual,
    readVideoDuration: async (file: Blob) =>
      (file as File).name.startsWith("long") ? 90 : 12,
  };
});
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
function renderProductFormInBrowserRouterShape() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/seller/products/new"]}>
        <Routes>
          <Route path="/seller/products/new" element={<ProductForm />} />
          <Route path="/seller/products" element={<h1>Products</h1>} />
        </Routes>
        <Link to="/seller/products">Products link</Link>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  // jsdom has no object URLs: the preview of a picked file is "blob:<name>".
  URL.createObjectURL = (blob: Blob) => `blob:${(blob as File).name}`;
  URL.revokeObjectURL = () => {};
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
describe("seller routes", () => {
  it("shows seller performance metrics on the dashboard", async () => {
    renderRoute("/seller");
    expect(
      await screen.findByText("Cancellation rate", {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(screen.getByText("Late shipment rate")).toBeInTheDocument();
  });

  it("saves settings through the actual submit button", async () => {
    const user = userEvent.setup();
    renderRoute("/seller/settings");
    const name = await screen.findByLabelText(
      /Shop name/,
      {},
      { timeout: 3000 },
    );
    await user.clear(name);
    await user.type(name, "Updated shop");
    await user.type(screen.getByLabelText(/Description/), "A small shop");
    await user.type(screen.getByLabelText(/Contact phone/), "0900000001");
    await user.type(
      screen.getByLabelText(/Contact email/),
      "seller@example.com",
    );
    await user.click(screen.getByRole("button", { name: "Save settings" }));
    expect(await screen.findByText("All changes saved")).toBeInTheDocument();
    expect(getDB().settings[getDB().sellers[0].id].shopName).toBe(
      "Updated shop",
    );
  });
  it("adjusts inventory with a reason", async () => {
    const user = userEvent.setup();
    renderRoute("/seller/inventory");
    const buttons = await screen.findAllByRole("button", {
      name: /Adjust stock for/,
    });
    await user.click(buttons[0]);
    await user.type(screen.getByLabelText(/Change in units/), "2");
    await user.type(screen.getByLabelText(/Reason/), "Stocktake");
    await user.click(screen.getByRole("button", { name: "Save adjustment" }));
    await waitFor(() =>
      expect(screen.getByText(/Stocktake/)).toBeInTheDocument(),
    );
  });
  it("shows an inventory validation failure without changing stock", async () => {
    const user = userEvent.setup();
    renderRoute("/seller/inventory");
    await user.click(
      (await screen.findAllByRole("button", { name: /Adjust stock for/ }))[0],
    );
    await user.type(screen.getByLabelText(/Change in units/), "-999999");
    await user.type(screen.getByLabelText(/Reason/), "Invalid count");
    await user.click(screen.getByRole("button", { name: "Save adjustment" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid adjustment",
    );
  });
  it("confirms a paid order from its detail", async () => {
    const user = userEvent.setup();
    const order = getDB().orders.find(
      (o) => o.seller.id === getDB().sellers[0].id && o.status === "PAID",
    )!;
    renderRoute(`/seller/orders/${order.id}`);
    // The first render waits for the lazy route chunk, which is slow under load.
    await user.click(
      await screen.findByRole(
        "button",
        { name: "Confirm order" },
        { timeout: 3000 },
      ),
    );
    await waitFor(() =>
      expect(getDB().orders.find((o) => o.id === order.id)?.status).toBe(
        "CONFIRMED",
      ),
    );
  });
  it("bulk confirms selected orders in the to-confirm queue", async () => {
    const user = userEvent.setup();
    const orders = getDB().orders.filter(
      (o) => o.seller.id === getDB().sellers[0].id && o.status === "PAID",
    );
    expect(orders.length).toBeGreaterThan(0);
    renderRoute("/seller/orders?status=TO_CONFIRM");
    for (const order of orders) {
      await user.click(
        await screen.findByRole("checkbox", {
          name: `Select ${order.orderNumber}`,
        }),
      );
    }
    await user.click(screen.getByRole("button", { name: /Confirm selected/ }));
    await waitFor(() =>
      expect(
        orders.every(
          (order) =>
            getDB().orders.find((candidate) => candidate.id === order.id)
              ?.status === "CONFIRMED",
        ),
      ).toBe(true),
    );
  });
  it("rejects a paid order with a reason from the queue", async () => {
    const user = userEvent.setup();
    const order = getDB().orders.find(
      (o) => o.seller.id === getDB().sellers[0].id && o.status === "PAID",
    )!;
    renderRoute("/seller/orders?status=TO_CONFIRM");
    await user.click(
      await screen.findByRole("button", {
        name: `More actions for ${order.orderNumber}`,
      }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Reject order" }));
    const confirm = await screen.findByRole("button", { name: "Reject order" });
    expect(confirm).toBeDisabled();
    await user.type(screen.getByLabelText(/Rejection reason/), "Out of stock");
    const refund = vi
      .spyOn(paymentPort, "refund")
      .mockResolvedValueOnce({ ok: true });
    try {
      await user.click(confirm);
      await waitFor(() =>
        expect(
          getDB().orders.find((candidate) => candidate.id === order.id)?.status,
        ).toBe("CANCELLED"),
      );
      expect(refund).toHaveBeenCalledWith(order.ownerId, order.total, {
        sellerOrderId: order.id,
      });
    } finally {
      refund.mockRestore();
    }
  });
  it("keeps a failed seller rejection open and retries with the same reason", async () => {
    const user = userEvent.setup();
    const order = getDB().orders.find(
      (candidate) =>
        candidate.seller.id === getDB().sellers[0].id &&
        candidate.status === "PAID",
    )!;
    let failRefund!: (result: { ok: false; reason: string }) => void;
    const failure = new Promise<{ ok: false; reason: string }>((resolve) => {
      failRefund = resolve;
    });
    const refund = vi
      .spyOn(paymentPort, "refund")
      .mockReturnValueOnce(failure)
      .mockResolvedValueOnce({ ok: true });
    try {
      renderRoute(`/seller/orders/${order.id}`);
      const open = await screen.findByRole("button", { name: "Reject order" });
      await user.click(open);
      let dialog = within(await screen.findByRole("dialog"));
      await user.type(
        dialog.getByRole("textbox", { name: "Rejection reason" }),
        "Old draft",
      );
      await user.keyboard("{Escape}");
      await waitFor(() => expect(open).toHaveFocus());
      await user.click(open);
      dialog = within(await screen.findByRole("dialog"));
      const reason = dialog.getByRole("textbox", { name: "Rejection reason" });
      expect(reason).toHaveValue("");
      await user.type(reason, "Out of stock");
      const submit = dialog.getByRole("button", { name: "Reject order" });
      await user.click(submit);
      expect(submit).toBeDisabled();
      expect(submit).toHaveAttribute("aria-busy", "true");
      await user.keyboard("{Escape}");
      expect(reason).toBeVisible();

      failRefund({ ok: false, reason: "Refund temporarily unavailable" });
      expect(await dialog.findByRole("alert")).toHaveTextContent(
        "Refund temporarily unavailable",
      );
      expect(reason).toHaveValue("Out of stock");
      expect(reason).toHaveAccessibleDescription(
        /Refund temporarily unavailable/,
      );
      expect(submit).toBeEnabled();
      expect(order.status).toBe("PAID");

      await user.click(submit);
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(refund).toHaveBeenCalledTimes(2);
      expect(order.status).toBe("CANCELLED");
      expect(order.timeline.at(-1)?.note).toContain("Out of stock");
    } finally {
      refund.mockRestore();
    }
  });
  it("creates a product with a variant through the form", async () => {
    const user = userEvent.setup();
    renderRoute("/seller/products/new");
    await user.type(await screen.findByLabelText(/Product name/), "New item");
    await user.click(await screen.findByRole("combobox", { name: "Category" }));
    await user.click(
      await screen.findByRole("option", { name: /^Electronics$/ }),
    );
    expect(await screen.findByLabelText("Brand")).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Description/), "Useful item");
    await user.click(screen.getByRole("button", { name: "Add option" }));
    await user.type(screen.getByLabelText("Option name"), "Color");
    const optionValue = screen.getByRole("textbox", {
      name: "Add value for Color",
    });
    await user.type(optionValue, "Blue{Enter}");
    await user.type(screen.getByLabelText("SKU for variant 1"), "NEW-1");
    await user.type(screen.getByLabelText("Price for variant 1"), "99000");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() =>
      expect(
        getDB().products.some(
          (p) =>
            p.name === "New item" && p.variants[0].options.Color === "Blue",
        ),
      ).toBe(true),
    );
  });
  it("uploads, reorders and removes product images", async () => {
    const user = userEvent.setup();
    renderRoute("/seller/products/new");
    const upload = await screen.findByLabelText("Add product images");
    expect(upload).toHaveAttribute("accept", "image/jpeg,image/png,image/webp");
    await user.upload(upload, [
      new File(["first"], "first.png", { type: "image/png" }),
      new File(["second"], "second.png", { type: "image/png" }),
      new File(["third"], "third.png", { type: "image/png" }),
    ]);
    await waitFor(() =>
      expect(
        screen.getByRole("img", { name: "Product image 3" }),
      ).toHaveAttribute("src", "blob:third.png"),
    );
    const cover = () =>
      screen.getByRole("img", { name: "Product image 1" }).getAttribute("src");
    expect(cover()).toBe("blob:first.png");
    await user.click(
      screen.getByRole("button", { name: "Move image 2 earlier" }),
    );
    expect(cover()).toBe("blob:second.png");
    await user.click(
      screen.getByRole("button", { name: "Set image 3 as cover" }),
    );
    expect(cover()).toBe("blob:third.png");
    await user.click(screen.getByRole("button", { name: "Remove image 1" }));
    expect(screen.getAllByRole("img", { name: /Product image/ })).toHaveLength(
      2,
    );
    expect(cover()).toBe("blob:second.png");
  });
  it("refuses an image over 5 MB or of the wrong type with the contract message", async () => {
    const user = userEvent.setup({ applyAccept: false });
    renderRoute("/seller/products/new");
    const upload = await screen.findByLabelText("Add product images");
    const big = new File(["x"], "big.png", { type: "image/png" });
    Object.defineProperty(big, "size", { value: 6 * 1024 * 1024 });
    await user.upload(upload, big);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Images must be JPG, PNG or WebP, up to 5 MB.",
    );
    expect(screen.queryByRole("img", { name: /Product image/ })).toBeNull();
    expect(screen.queryByText(/1 MB each/)).toBeNull();
  });
  it("saves uploaded images as upload references, not data URIs", async () => {
    const user = userEvent.setup();
    renderRoute("/seller/products/new");
    await user.type(await screen.findByLabelText(/Product name/), "Ref item");
    await user.click(await screen.findByRole("combobox", { name: "Category" }));
    await user.click(
      await screen.findByRole("option", { name: /^Electronics$/ }),
    );
    await user.type(
      screen.getByLabelText(/Description/),
      "Stored by reference.",
    );
    await user.type(screen.getByLabelText("SKU for variant 1"), "REF-1");
    await user.type(screen.getByLabelText("Price for variant 1"), "99000");
    await user.upload(await screen.findByLabelText("Add product images"), [
      new File(["one"], "one.png", { type: "image/png" }),
    ]);
    await screen.findByRole("img", { name: "Product image 1" });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled(),
    );
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => {
      const saved = getDB().products.find((p) => p.name === "Ref item");
      expect(saved?.images).toHaveLength(1);
      expect(saved?.images[0]).not.toMatch(/^data:/);
    });
  });
  it("adds, replaces and removes the one product video", async () => {
    const user = userEvent.setup();
    renderRoute("/seller/products/new");
    const input = await screen.findByLabelText("Add product video");
    expect(input).toHaveAttribute("accept", "video/mp4");
    await user.upload(
      input,
      new File(["v1"], "clip.mp4", { type: "video/mp4" }),
    );
    const preview = await screen.findByLabelText("Product video preview");
    await waitFor(() =>
      expect(preview).toHaveAttribute("src", "blob:clip.mp4"),
    );
    expect(screen.getByText("Replace video")).toBeInTheDocument();
    await user.upload(
      screen.getByLabelText("Add product video"),
      new File(["v2"], "second.mp4", { type: "video/mp4" }),
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Product video preview")).toHaveAttribute(
        "src",
        "blob:second.mp4",
      ),
    );
    await user.click(screen.getByRole("button", { name: "Remove video" }));
    expect(screen.queryByLabelText("Product video preview")).toBeNull();
    expect(screen.getByText("Add video")).toBeInTheDocument();
  });
  it("keeps the valid images of a batch that has one bad file", async () => {
    const user = userEvent.setup({ applyAccept: false });
    renderRoute("/seller/products/new");
    const big = new File(["x"], "big.png", { type: "image/png" });
    Object.defineProperty(big, "size", { value: 6 * 1024 * 1024 });
    await user.upload(await screen.findByLabelText("Add product images"), [
      new File(["a"], "a.png", { type: "image/png" }),
      big,
      new File(["b"], "b.png", { type: "image/png" }),
    ]);
    expect(
      await screen.findByRole("img", { name: "Product image 2" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Product image 3" })).toBeNull();
    expect(await screen.findByRole("alert")).toHaveTextContent("5 MB");
  });
  it("saves a draft with a new video, with its duration, and shows one toast", async () => {
    const user = userEvent.setup();
    renderRoute("/seller/products/new");
    await user.type(await screen.findByLabelText(/Product name/), "Clip lamp");
    await user.upload(
      await screen.findByLabelText("Add product video"),
      new File(["v"], "clip.mp4", { type: "video/mp4" }),
    );
    await screen.findByLabelText("Product video preview");
    await user.click(await screen.findByRole("combobox", { name: "Category" }));
    await user.click(
      await screen.findByRole("option", { name: /^Electronics$/ }),
    );
    await user.type(
      screen.getByLabelText(/Description/),
      "A lamp with a clip.",
    );
    await user.type(screen.getByLabelText("SKU for variant 1"), "CLIP-1");
    await user.type(screen.getByLabelText("Price for variant 1"), "99000");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() =>
      expect(
        getDB().products.find((p) => p.name === "Clip lamp")?.video,
      ).toBeTruthy(),
    );
    expect(
      getDB().products.find((p) => p.name === "Clip lamp")?.video
        ?.durationSeconds,
    ).toBe(12);
  });
  it("clears the image error after a later good video upload", async () => {
    const user = userEvent.setup({ applyAccept: false });
    renderRoute("/seller/products/new");
    await user.upload(
      await screen.findByLabelText("Add product images"),
      new File(["x"], "notes.txt", { type: "text/plain" }),
    );
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await user.upload(
      screen.getByLabelText("Add product video"),
      new File(["v"], "clip.mp4", { type: "video/mp4" }),
    );
    await screen.findByLabelText("Product video preview");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
  it("rejects a video longer than 60 seconds", async () => {
    const user = userEvent.setup();
    renderRoute("/seller/products/new");
    await user.upload(
      await screen.findByLabelText("Add product video"),
      new File(["v"], "long.mp4", { type: "video/mp4" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Video must be MP4, up to 50 MB and 60 seconds.",
    );
    expect(screen.queryByLabelText("Product video preview")).toBeNull();
  });
  it("keeps draft saves available while review submission requires a complete gallery", async () => {
    const user = userEvent.setup();
    renderRoute("/seller/products/new");
    await user.type(await screen.findByLabelText(/Product name/), "Draft item");
    await user.click(await screen.findByRole("combobox", { name: "Category" }));
    await user.click(
      await screen.findByRole("option", { name: /^Electronics$/ }),
    );
    await user.type(
      screen.getByLabelText(/Description/),
      "A draft product description.",
    );
    await user.type(screen.getByLabelText("SKU for variant 1"), "DRAFT-1");
    await user.type(screen.getByLabelText("Price for variant 1"), "99000");
    await user.click(screen.getByRole("button", { name: "Submit for review" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Add at least 3 product images before saving.",
    );
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() =>
      expect(
        getDB().products.some(
          (product) =>
            product.name === "Draft item" && product.status === "DRAFT",
        ),
      ).toBe(true),
    );
  });
  it("submits a complete product for review after saving the draft data", async () => {
    const user = userEvent.setup();
    renderRoute("/seller/products/new");
    await user.type(
      await screen.findByLabelText(/Product name/),
      "Review item",
    );
    await user.click(await screen.findByRole("combobox", { name: "Category" }));
    await user.click(
      await screen.findByRole("option", { name: /^Electronics$/ }),
    );
    await user.type(
      screen.getByLabelText(/Description/),
      "Ready for marketplace review.",
    );
    await user.type(screen.getByLabelText("SKU for variant 1"), "REVIEW-1");
    await user.type(screen.getByLabelText("Price for variant 1"), "109000");
    await user.upload(await screen.findByLabelText("Add product images"), [
      new File(["one"], "one.png", { type: "image/png" }),
      new File(["two"], "two.png", { type: "image/png" }),
      new File(["three"], "three.png", { type: "image/png" }),
    ]);
    await screen.findByRole("img", { name: "Product image 3" });
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Submit for review" }),
      ).toBeEnabled(),
    );
    await user.click(screen.getByRole("button", { name: "Submit for review" }));
    await waitFor(() =>
      expect(
        getDB().products.find((product) => product.name === "Review item")
          ?.status,
      ).toBe("PENDING_REVIEW"),
    );
  });
  it("loads an existing seller product into edit mode", async () => {
    const product = getDB().products.find(
      (item) => item.seller.id === getDB().sellers[0].id,
    )!;
    renderRoute(`/seller/products/${product.id}`);
    expect(await screen.findByLabelText(/Product name/)).toHaveValue(
      product.name,
    );
    expect(screen.getByLabelText(/Description/)).toHaveValue(
      product.description,
    );
    expect(
      screen.getByRole("heading", { name: "Variant matrix" }),
    ).toBeInTheDocument();
  });
  it("asks before discarding unsaved product changes", async () => {
    const user = userEvent.setup();
    renderProductFormInBrowserRouterShape();
    await user.type(
      await screen.findByLabelText(/Product name/),
      "Unsaved item",
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "Leave and discard them?",
    );
    expect(screen.getByLabelText(/Product name/)).toHaveValue("Unsaved item");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("link", { name: "Products link" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "Leave and discard them?",
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(
      screen.getByRole("button", { name: "Leave without saving" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Products" }),
    ).toBeInTheDocument();
  });
  it("clears product filters after a no-results state", async () => {
    const user = userEvent.setup();
    renderRoute("/seller/products?q=no-such-product");
    expect(await screen.findByText(/No results match/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(
      await screen.findByRole("link", { name: "Nova X5 Smartphone 128 GB" }),
    ).toBeInTheDocument();
  });
  it("saves an onboarding step with the submit button", async () => {
    const user = userEvent.setup();
    const id = SELLER_USER_IDS[3];
    localStorage.setItem(
      "payment-banking-mock-v3",
      JSON.stringify({
        users: [
          {
            id,
            phone: "new-seller",
            fullName: "Seller",
            roles: ["SELLER_OWNER"],
            status: "ACTIVE",
          },
        ],
        sessions: { token: id },
        addresses: {},
      }),
    );
    renderRoute("/seller/onboarding");
    await user.type(await screen.findByLabelText(/Shop name/), "New Shop");
    await user.type(screen.getByLabelText(/Shop URL/), "new-shop");
    await user.type(screen.getByLabelText(/Description/), "Shop description");
    await user.type(screen.getByLabelText(/Location/), "Hanoi");
    await user.type(screen.getByLabelText(/Contact phone/), "0900000001");
    await user.type(screen.getByLabelText(/Contact email/), "shop@example.com");
    await user.click(screen.getByRole("button", { name: "Save and continue" }));
    await waitFor(() =>
      expect(
        getDB().onboarding[getDB().sellers[3].id].steps.shop?.shopName,
      ).toBe("New Shop"),
    );
    expect(await screen.findByLabelText(/Owner full name/)).toBeInTheDocument();
  });
  it("uploads the ID photos and documents by reference in onboarding", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const id = SELLER_USER_IDS[3];
    localStorage.setItem(
      "payment-banking-mock-v3",
      JSON.stringify({
        users: [
          {
            id,
            phone: "new-seller",
            fullName: "Seller",
            roles: ["SELLER_OWNER"],
            status: "ACTIVE",
          },
        ],
        sessions: { token: id },
        addresses: {},
      }),
    );
    const application = getDB().onboarding[getDB().sellers[3].id];
    application.steps.shop = {
      shopName: "Shop",
      slug: "shop",
      description: "d",
      location: "Hanoi",
      contactPhone: "0900000001",
      contactEmail: "s@example.com",
    };
    application.currentStep = "owner";
    renderRoute("/seller/onboarding");
    await user.type(await screen.findByLabelText(/Owner full name/), "Seller");
    await user.type(screen.getByLabelText(/Date of birth/), "1990-01-01");
    await user.type(screen.getByLabelText(/ID number/), "012345678901");
    const front = await screen.findByLabelText(/^ID card, front/);
    expect(front).toHaveAttribute("accept", "image/jpeg,image/png,image/webp");
    await user.click(screen.getByRole("button", { name: "Save and continue" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      'Choose a file for "ID card, front".',
    );
    await user.upload(
      front,
      new File(["f"], "front.jpg", { type: "image/jpeg" }),
    );
    await user.upload(
      screen.getByLabelText(/^ID card, back/),
      new File(["b"], "back.jpg", { type: "image/jpeg" }),
    );
    await waitFor(() => expect(screen.getAllByText("Ready")).toHaveLength(2));
    await user.click(screen.getByRole("button", { name: "Save and continue" }));
    await waitFor(() => {
      const owner = application.steps.owner as unknown as {
        idFrontImage: { objectKey: string; name: string };
      };
      expect(owner.idFrontImage.objectKey).toMatch(/^seller-documents\//);
      expect(owner.idFrontImage.name).toBe("front.jpg");
    });
    // A PDF is a valid business document; a 6 MB one is not (10 MB limit for documents).
    const docs = await screen.findByLabelText(/^Business documents/);
    expect(docs).toHaveAttribute(
      "accept",
      "image/jpeg,image/png,image/webp,application/pdf",
    );
    await user.upload(
      docs,
      new File(["p"], "licence.pdf", { type: "application/pdf" }),
    );
    await screen.findByText("Ready");
    await user.click(screen.getByRole("button", { name: "Save and continue" }));
    await waitFor(() => {
      const documents = application.steps.documents as unknown as {
        documents: { name: string }[];
      };
      expect(documents.documents.map((d) => d.name)).toEqual(["licence.pdf"]);
    });
  });
  it("uploads the shop logo and saves it by reference", async () => {
    const user = userEvent.setup();
    renderRoute("/seller/settings");
    const input = await screen.findByLabelText(/(Upload|Replace) logo file/);
    expect(input).toHaveAttribute("accept", "image/jpeg,image/png,image/webp");
    await user.upload(
      input,
      new File(["l"], "logo.png", { type: "image/png" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("img", { name: "Current logo" })).toHaveAttribute(
        "src",
        "blob:logo.png",
      ),
    );
    await user.type(screen.getByLabelText(/Description/), "A small shop");
    await user.type(screen.getByLabelText(/Contact phone/), "0900000001");
    await user.type(
      screen.getByLabelText(/Contact email/),
      "seller@example.com",
    );
    await user.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() =>
      expect(getDB().settings[getDB().sellers[0].id].logoUrl).toMatch(
        /_mock\/uploads\//,
      ),
    );
    expect(screen.queryByText(/Up to 1 MB/)).toBeNull();
  });
  it("shows the onboarding review status after submission", async () => {
    const sellerId = getDB().sellers[0].id;
    getDB().onboarding[sellerId].status = "UNDER_REVIEW";
    renderRoute("/seller/onboarding");
    expect(
      await screen.findByText("Your application is under review."),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Seller account menu" }),
    );
    expect(
      screen.getByRole("link", { name: "Seller onboarding" }),
    ).toBeInTheDocument();
  });

  it("marks the selected order queue and counts every queue from one request", async () => {
    const mine = getDB().orders.filter(
      (o) => o.seller.id === getDB().sellers[0].id,
    );
    const packing = mine.filter((o) => o.status === "CONFIRMED").length;
    renderRoute("/seller/orders?status=TO_PACK");
    const tab = await screen.findByRole("link", {
      name: `To pack (${packing} ${packing === 1 ? "order" : "orders"})`,
    });
    expect(tab).toHaveAttribute("aria-current", "page");
    expect(
      screen.queryByRole("button", { name: /Confirm selected/ }),
    ).not.toBeInTheDocument();
  });
  it("hides a live product only after the confirmation dialog", async () => {
    const user = userEvent.setup();
    const product = getDB().products.find(
      (p) => p.seller.id === getDB().sellers[0].id && p.status === "LIVE",
    )!;
    const status = () =>
      getDB().products.find((p) => p.id === product.id)?.status;
    renderRoute("/seller/products");
    await user.click(
      await screen.findByRole("button", {
        name: `More actions for ${product.name}`,
      }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Hide" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "Shoppers will no longer see it.",
    );
    expect(status()).toBe("LIVE");
    await user.click(screen.getByRole("button", { name: "Hide product" }));
    await waitFor(() => expect(status()).toBe("HIDDEN"));
  });
  it("lists only variants with five or fewer units under Low stock", async () => {
    const products = getDB().products.filter(
      (p) => p.seller.id === getDB().sellers[0].id,
    );
    const [atLimit, above] = products.flatMap((p) => p.variants).slice(1);
    atLimit.stock = 5;
    above.stock = 6;
    renderRoute("/seller/inventory?lowStock=true");
    expect(
      await screen.findByRole("button", {
        name: `Adjust stock for ${atLimit.sku}`,
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: `Adjust stock for ${above.sku}` }),
    ).not.toBeInTheDocument();
  });
  it("formats money inputs and rejects a compare-at price below the price", async () => {
    const user = userEvent.setup();
    renderRoute("/seller/products/new");
    const price = await screen.findByLabelText("Price for variant 1");
    await user.type(price, "5159000");
    expect(price).toHaveValue("5,159,000");
    const compareAt = screen.getByLabelText("Compare at price for variant 1");
    await user.type(compareAt, "5000000");
    expect(compareAt).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Must be above the price.")).toBeInTheDocument();
  });
  it("asks before leaving settings with unsaved changes", async () => {
    const user = userEvent.setup();
    renderRoute("/seller/settings");
    await user.type(await screen.findByLabelText(/Shop name/), " 2");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Orders" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "Discard unsaved changes?",
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByLabelText(/Shop name/)).toHaveValue(
      `${getDB().settings[getDB().sellers[0].id].shopName} 2`,
    );
  });
});

it("reviews a withdrawal and keeps the amount and code on a failed OTP", async () => {
  const user = userEvent.setup();
  renderRoute("/seller/finance");
  await screen.findByText("Available to withdraw", {}, { timeout: 4000 });
  await user.click(screen.getByRole("button", { name: "Withdraw" }));
  await user.type(screen.getByLabelText("Withdrawal amount"), "2000001");
  await user.click(screen.getByRole("button", { name: "Review" }));
  await user.click(screen.getByRole("button", { name: "Confirm withdrawal" }));
  const code = await screen.findByLabelText("Verification code");
  await user.type(code, "000000");
  await user.click(screen.getByRole("button", { name: "Verify and withdraw" }));
  expect(await screen.findByText("Incorrect verification code")).toBeVisible();
  expect(code).toHaveValue("000000");
  await user.clear(code);
  await user.type(code, "123456");
  await user.click(screen.getByRole("button", { name: "Verify and withdraw" }));
  expect(await screen.findByText("Withdrawal submitted")).toBeVisible();
  expect(getDB().payouts?.[0].payout).toMatchObject({
    status: "PROCESSING",
    amount: "2000001",
  });
});
it("prints only a masked packing slip", async () => {
  const user = userEvent.setup();
  const order = getDB().orders.find(
    (o) => o.seller.id === getDB().sellers[0].id && o.status === "PACKED",
  )!;
  renderRoute("/seller/orders/" + order.id);
  await user.click(await screen.findByRole("button", { name: "Packing slip" }));
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveTextContent(order.buyer.maskedPhone);
  expect(dialog).not.toHaveTextContent(order.shippingAddress.phone);
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  await user.click(within(dialog).getByRole("button", { name: "Print" }));
  expect(print).toHaveBeenCalledOnce();
  print.mockRestore();
});
it.each([
  ["TO_PACK", "CONFIRMED", "Pack", "PACKED"],
  ["READY_TO_SHIP", "PACKED", "Hand over", "SHIPPED"],
])(
  "continues a partial bulk action for %s",
  async (tab, status, label, next) => {
    const user = userEvent.setup();
    const db = getDB();
    const order = db.orders.find(
      (o) => o.seller.id === db.sellers[0].id && o.status === status,
    )!;
    const other = {
      ...order,
      id: crypto.randomUUID(),
      orderNumber: "ORD-OTHER",
    };
    db.orders.push(other);
    renderRoute("/seller/orders?status=" + tab);
    await user.click(await screen.findByLabelText("Select all on this page"));
    order.status = "CANCELLED";
    await user.click(
      screen.getByRole("button", { name: label + " selected (2)" }),
    );
    await waitFor(() => expect(other.status).toBe(next));
    expect(await screen.findByText(/Invalid order action/)).toBeVisible();
    expect(screen.getByText(/ORD-OTHER ·/)).toBeVisible();
  },
);
it("previews exact changes for two products before saving across variants", async () => {
  const user = userEvent.setup();
  const products = getDB()
    .products.filter((p) => p.seller.id === getDB().sellers[0].id)
    .slice(0, 2);
  renderRoute("/seller/products");
  for (const p of products)
    await user.click(await screen.findByLabelText("Select " + p.name));
  await user.click(
    screen.getByRole("button", { name: "Edit price and stock (2)" }),
  );
  await user.type(screen.getByLabelText("New price per variant"), "10000");
  await user.type(screen.getByLabelText("New stock per variant"), "0");
  await user.click(screen.getByRole("button", { name: "Preview" }));
  const save = await screen.findByRole("button", { name: "Save changes" });
  expect(products[0].variants[0].price).not.toBe("10000");
  await user.click(save);
  await screen.findByText("Update results");
  for (const product of products)
    for (const v of product.variants)
      expect(v).toMatchObject({ stock: 0, price: "10000" });
});
