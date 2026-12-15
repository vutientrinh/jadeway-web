import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import userEvent from "@testing-library/user-event";
import { App } from "../app/App";
import { handlers } from "../mocks/handlers";
import { resetDB } from "../mocks/db";
import { resetBanking } from "../mocks/banking";
import { resetCommerceDB } from "../mocks/commerce/db";
import { server } from "./setup";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetDB();
  resetBanking();
  resetCommerceDB();
  server.use(...handlers);
});

describe("missing pages", () => {
  it("opens every footer link without a 404", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/help"]}>
        <App />
      </MemoryRouter>,
    );
    const footer = await screen.findByRole(
      "navigation",
      { name: "Footer" },
      { timeout: 10000 },
    );
    const links = within(footer).getAllByRole("link");
    const hrefs = links.map((l) => l.getAttribute("href") as string);
    expect(hrefs).toEqual(
      expect.arrayContaining([
        "/help",
        "/help#buyer-protection",
        "/help#returns",
        "/legal/terms",
        "/legal/privacy",
      ]),
    );
    // "Sell on Jadeway" leaves the storefront shell; the rest must stay inside it.
    const destinations = links
      .filter((l) => !l.getAttribute("href")?.startsWith("/seller"))
      .map((link) => ({
        name: link.textContent ?? "",
        level: link.getAttribute("href")?.includes("#") ? 2 : 1,
      }));
    for (const { name, level } of destinations) {
      const nav = await screen.findByRole("navigation", { name: "Footer" });
      await user.click(within(nav).getByRole("link", { name }));
      await waitFor(
        () =>
          expect(screen.getByRole("heading", { name, level })).toBeInTheDocument(),
        { timeout: 5000 },
      );
      expect(
        screen.queryByRole("heading", { name: "Page not found" }),
      ).not.toBeInTheDocument();
    }
  });

  it("shows a storefront 404 with a way back to the shop", async () => {
    render(
      <MemoryRouter initialEntries={["/nope/at/all"]}>
        <App />
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole(
        "heading",
        { name: "Page not found" },
        { timeout: 10000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to shop" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(
      screen.queryByRole("link", { name: "Return to dashboard" }),
    ).not.toBeInTheDocument();
    // JSDOM exposes both responsive header variants without Tailwind's media styles.
    for (const headerSearch of screen.getAllByRole("search", {
      name: "Shop search",
    })) {
      expect(
        within(headerSearch).getByLabelText("Search products"),
      ).toBeInTheDocument();
    }
    expect(
      within(
        screen.getByRole("search", { name: "Search from this page" }),
      ).getByLabelText("Search the shop"),
    ).toBeInTheDocument();
  });
});
