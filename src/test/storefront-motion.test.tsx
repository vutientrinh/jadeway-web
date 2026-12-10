import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SuccessMoment } from "../features/storefront/components/SuccessMoment";
import { flyToCart } from "../features/storefront/flyToCart";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

const rect = (x: number) =>
  ({ left: x, top: x, width: 20, height: 20 }) as DOMRect;

describe("storefront motion (TASK-030 C)", () => {
  it("flies a decorative dot to the visible cart link, never under reduced motion", () => {
    document.body.innerHTML =
      '<button id="src">Add</button><a href="/cart">Cart</a>';
    const src = document.getElementById("src")!;
    const cart = document.querySelector("a")!;
    src.getBoundingClientRect = () => rect(10);
    cart.getBoundingClientRect = () => rect(200);

    vi.spyOn(window, "matchMedia").mockReturnValue({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList);
    flyToCart(src);
    expect(document.querySelector("span[aria-hidden]")).toBeNull();

    vi.spyOn(window, "matchMedia").mockReturnValue({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList);
    flyToCart(src);
    expect(document.querySelector("span[aria-hidden]")).not.toBeNull();
  });

  it("does nothing when there is no visible cart link (jsdom zero rects)", () => {
    document.body.innerHTML = '<button id="src">Add</button>';
    flyToCart(document.getElementById("src"));
    expect(document.querySelector("span[aria-hidden]")).toBeNull();
  });

  it("SuccessMoment renders its content", () => {
    render(
      <SuccessMoment>
        <p>Paid</p>
      </SuccessMoment>,
    );
    expect(screen.getByText("Paid")).toBeVisible();
  });
});
