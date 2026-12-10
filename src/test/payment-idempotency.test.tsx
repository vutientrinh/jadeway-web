import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { server } from "./setup";
import { resetDB, getDB } from "../mocks/db";
import { handlers } from "../mocks/handlers";
import PaymentForm from "../features/payments/PaymentForm";

const keys: (string | null)[] = [];
let failNext = 0;

function mount(path: string) {
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
          },
        })
      }
    >
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/payments/new" element={<PaymentForm />} />
          <Route path="/admin/payments/:id" element={<p>Payment created</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function submit(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    await screen.findByRole("button", { name: "Review payment" }),
  );
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm" }),
  );
}

beforeEach(() => {
  keys.length = 0;
  failNext = 0;
  localStorage.clear();
  resetDB();
  server.use(
    http.post("*/api/payments", ({ request }) => {
      keys.push(request.headers.get("Idempotency-Key"));
      if (failNext-- > 0)
        return HttpResponse.json(
          { title: "Unavailable", status: 503 },
          { status: 503 },
        );
    }),
    ...handlers,
  );
});

describe("P0 payment form idempotency", () => {
  it("sends an Idempotency-Key and reuses it when the same attempt is retried", async () => {
    const user = userEvent.setup();
    const order = getDB().orders.find((o) => o.status === "PENDING")!;
    failNext = 1;
    mount(`/payments/new?orderId=${order.id}`);
    await submit(user);
    await screen.findByRole("alert");
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("keeps the key on retry and makes a new one for a different method", async () => {
    const user = userEvent.setup();
    const order = getDB().orders.find((o) => o.status === "PENDING")!;
    failNext = 2;
    mount(`/payments/new?orderId=${order.id}`);
    await submit(user);
    await screen.findByRole("alert");
    await submit(user);
    await waitFor(() => expect(keys).toHaveLength(2));
    expect(keys[1]).toBe(keys[0]);
    // A different method is a different attempt.
    await user.click(screen.getByRole("radio", { name: /Bank transfer/ }));
    await submit(user);
    await waitFor(() => expect(keys).toHaveLength(3));
    expect(keys[2]).not.toBe(keys[0]);
  });
});
