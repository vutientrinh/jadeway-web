import { afterEach, describe, expect, it, vi } from "vitest";
import { retryApiOn502 } from "../mocks/keepAlive";

const realFetch = window.fetch;
afterEach(() => {
  window.fetch = realFetch;
  vi.restoreAllMocks();
});

describe("retryApiOn502 (dev mocks)", () => {
  it("re-activates the worker and retries an /api call once after a 502", async () => {
    const calls: number[] = [];
    window.fetch = vi.fn(async () => {
      calls.push(calls.length);
      return new Response(null, { status: calls.length === 1 ? 502 : 200 });
    }) as typeof fetch;
    const post = vi.fn();
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { controller: { postMessage: post } },
    });
    retryApiOn502();
    const response = await fetch("http://localhost/api/seller/products", {
      method: "POST",
      body: JSON.stringify({ a: 1 }),
    });
    expect(response.status).toBe(200);
    expect(calls).toHaveLength(2);
    expect(post).toHaveBeenCalledWith("MOCK_ACTIVATE");
    expect((window as unknown as { __mock502: number }).__mock502).toBe(1);
  });

  it("leaves other statuses and non-API urls alone", async () => {
    const fake = vi.fn(async () => new Response(null, { status: 502 }));
    window.fetch = fake as unknown as typeof fetch;
    retryApiOn502();
    expect((await fetch("http://localhost/api/x")).status).toBe(502); // retried once, still 502
    expect(fake).toHaveBeenCalledTimes(2);
    fake.mockClear();
    expect((await fetch("http://localhost/assets/app.js")).status).toBe(502);
    expect(fake).toHaveBeenCalledTimes(1);
  });
});
