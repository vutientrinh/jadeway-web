import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import {
  DeliveryReturnsCard,
  HomeInfoStrip,
  PopularStores,
} from "../features/storefront/components/InfoCards";
import type { ProductDetail, ProductSummary } from "../features/commerce/types";

const seller = (n: number) => ({
  id: `s${n}`,
  slug: `shop-${n}`,
  name: `Shop ${n}`,
  location: "Hanoi",
  rating: "4.5",
});

describe("TASK-074 info cards", () => {
  it("home strip takes the return window from data", () => {
    render(<HomeInfoStrip returnWindowDays={7} />);
    expect(screen.getByText("Paid safely")).toBeInTheDocument();
    expect(
      screen.getByText("Return items within 7 days of delivery."),
    ).toBeInTheDocument();
    expect(screen.getByText("Top up by VietQR for 0 ₫.")).toBeInTheDocument();
  });

  it("home strip does not invent a number when the API sends none", () => {
    render(<HomeInfoStrip />);
    expect(screen.queryByText(/within \d+ day/)).not.toBeInTheDocument();
  });

  it("popular stores lists each seller once, capped, linking to the shop", () => {
    const products = [1, 1, 2, 3, 4, 5, 6, 7].map(
      (n) => ({ seller: seller(n) }) as ProductSummary,
    );
    render(
      <MemoryRouter>
        <PopularStores products={products} />
      </MemoryRouter>,
    );
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(6);
    expect(links[0]).toHaveAttribute("href", "/shop/shop-1");
  });

  it("PDP card shows delivery estimate, return window and the buyer protection link", () => {
    const product = {
      seller: seller(1),
      returnWindowDays: 7,
      shippingEstimate: {
        destination: "Ho Chi Minh City",
        minDays: 2,
        maxDays: 4,
        fee: "25000",
      },
    } as ProductDetail;
    render(
      <MemoryRouter>
        <DeliveryReturnsCard product={product} />
      </MemoryRouter>,
    );
    expect(
      screen.getByText(/Ho Chi Minh City in 2–4 days/),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Return within 7 days of delivery."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Buyer protection" }),
    ).toHaveAttribute("href", "/help#buyer-protection");
  });
});
