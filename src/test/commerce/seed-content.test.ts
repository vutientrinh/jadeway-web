import { beforeEach, describe, expect, it } from "vitest";
import {
  SEED_VERSION,
  getDB,
  reloadCommerceDB,
  resetCommerceDB,
  seed,
} from "../../mocks/commerce/db";

const KEY = "payment-commerce-db-v4";

describe("seed content (TASK-058 D1)", () => {
  const products = seed().products;

  it("has no placeholder copy, option names, slugs or discounts", () => {
    expect(products).toHaveLength(40);
    for (const p of products) {
      expect(p.description).not.toMatch(/a useful/i);
      expect(p.description.length).toBeGreaterThan(40);
      for (const v of p.variants)
        for (const value of Object.values(v.options))
          expect(value).not.toMatch(/^Option \d/);
      expect(p.slug).toBe(
        p.name
          .toLowerCase()
          .replaceAll(/[^a-z0-9]+/g, "-")
          .replaceAll(/^-|-$/g, ""),
      );
      expect(p.slug).not.toMatch(/^product-\d+$/);
      expect(Number(p.price)).toBeGreaterThanOrEqual(89000);
      if (p.compareAtPrice) {
        const off = 1 - Number(p.price) / Number(p.compareAtPrice);
        expect(off).toBeGreaterThanOrEqual(0.05);
      }
    }
    expect(new Set(products.map((p) => p.slug)).size).toBe(40);
  });

  it("prices a smartphone like a smartphone and draws headphones, not a phone", () => {
    const phone = products.find((p) => p.name.includes("Smartphone"))!;
    const headphones = products.find((p) => p.name.includes("Headphones"))!;
    expect(Number(phone.price)).toBeGreaterThan(5000000);
    expect(headphones.images[0]).not.toBe(phone.images[0]);
    const svg = decodeURIComponent(headphones.images[0].split(",")[1]);
    expect(svg).toContain('rx="20"');
    expect(svg).not.toContain("M286 180h68");
  });

  it("labels order lines with the real variant, not Option 1", () => {
    const labels = seed().orders.flatMap((o) =>
      o.items.map((i) => i.variantLabel),
    );
    expect(labels.some((l) => /^Option/.test(l ?? ""))).toBe(false);
  });
});

describe("seed version (TASK-058 D2)", () => {
  beforeEach(() => {
    localStorage.clear();
    resetCommerceDB();
  });

  it("stamps the stored DB with the current version and keeps it across reloads", () => {
    expect(JSON.parse(localStorage.getItem(KEY)!).seedVersion).toBe(
      SEED_VERSION,
    );
    const id = getDB().products[0].id;
    reloadCommerceDB();
    expect(getDB().products[0].id).toBe(id);
  });

  it("re-seeds automatically when the stored version differs or is missing", () => {
    for (const stale of [SEED_VERSION - 1, undefined]) {
      const old = JSON.parse(localStorage.getItem(KEY)!);
      old.seedVersion = stale;
      old.products[0].name = "Home item 2";
      localStorage.setItem(KEY, JSON.stringify(old));
      reloadCommerceDB();
      expect(getDB().products[0].name).not.toBe("Home item 2");
      expect(JSON.parse(localStorage.getItem(KEY)!).seedVersion).toBe(
        SEED_VERSION,
      );
    }
  });
});
