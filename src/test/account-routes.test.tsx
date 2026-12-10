import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "../app/App";
import { setSession } from "../features/banking/client";
import type { Tokens } from "../features/banking/types";
import { resetBanking } from "../mocks/banking";
import { resetCommerceDB } from "../mocks/commerce/db";
import { resetDB } from "../mocks/db";
import { handlers } from "../mocks/handlers";
import { server } from "./setup";

function RouterProbe() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="location">{pathname + search}</output>
      <button type="button" onClick={() => navigate(-1)}>
        Browser back
      </button>
    </>
  );
}

async function openSignedIn(path: string) {
  const response = await fetch(
    new URL("/api/auth/login", window.location.origin),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login: "0900000001", password: "demo123" }),
    },
  );
  setSession((await response.json()) as Tokens);
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <RouterProbe />
    </MemoryRouter>,
  );
}

const location = () => screen.getByTestId("location");
const tabLink = (name: string) =>
  screen.findByRole("link", { name, current: "page" }, { timeout: 10000 });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetDB();
  resetBanking();
  resetCommerceDB();
  server.use(...handlers);
});

describe("shopper account routes", () => {
  it("renders /me as a hub with the order strip, wallet and account rows", async () => {
    await openSignedIn("/me");
    const strip = await screen.findByRole(
      "link",
      { name: /^To pay/ },
      { timeout: 10000 },
    );
    expect(strip).toHaveAttribute("href", "/me/orders?status=TO_PAY");
    expect(screen.getByRole("link", { name: /^To receive/ })).toHaveAttribute(
      "href",
      "/me/orders?status=SHIPPING",
    );
    expect(screen.getByRole("link", { name: /^To confirm/ })).toHaveAttribute(
      "href",
      "/me/orders?status=DELIVERED",
    );
    for (const [name, href] of [
      ["Profile", "/me/profile"],
      ["Addresses", "/me/addresses"],
      ["Verification", "/me/verify"],
      ["Help", "/help"],
    ] as const)
      expect(
        screen
          .getAllByRole("link", { name: new RegExp(`^${name}`) })
          .map((link) => link.getAttribute("href")),
      ).toContain(href);
    expect(screen.getByRole("radiogroup", { name: "Theme" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeVisible();
    expect(
      (await screen.findAllByLabelText("Balance hidden")).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByRole("button", { name: "Show balance" })[0],
    ).toBeVisible();
  });

  it("redirects the legacy /me?tab=addresses link", async () => {
    await openSignedIn("/me?tab=addresses");
    expect(await tabLink("Addresses")).toBeVisible();
    expect(location().textContent).toBe("/me/addresses");
  });

  it("opens /me/addresses and /me/verify as routes with a tab row of links", async () => {
    const user = userEvent.setup();
    await openSignedIn("/me/addresses");
    expect(await tabLink("Addresses")).toBeVisible();
    await user.click(screen.getByRole("link", { name: "Verification" }));
    expect(await tabLink("Verification")).toBeVisible();
    expect(location().textContent).toBe("/me/verify");
    await user.click(screen.getByRole("link", { name: "Profile" }));
    expect(await tabLink("Profile")).toBeVisible();
    expect(location().textContent).toBe("/me/profile");
    await user.click(screen.getByRole("button", { name: "Browser back" }));
    expect(await tabLink("Verification")).toBeVisible();
  });

  it("offers a back link to the hub and redirects /me/security to Profile", async () => {
    const user = userEvent.setup();
    await openSignedIn("/me/security");
    expect(await tabLink("Profile")).toBeVisible();
    expect(location().textContent).toBe("/me/profile");
    expect(
      screen.getByRole("heading", { name: "Change password" }),
    ).toBeVisible();
    await user.click(screen.getByRole("link", { name: /^Account$/ }));
    expect(location().textContent).toBe("/me");
  });

  it("opens Addresses from the account menu", async () => {
    const user = userEvent.setup();
    await openSignedIn("/me");
    await screen.findByRole("link", { name: /^To pay/ }, { timeout: 10000 });
    await user.click(
      screen.getAllByRole("button", { name: /^Account menu/ })[0],
    );
    await user.click(screen.getAllByRole("link", { name: "Addresses" })[0]);
    expect(await tabLink("Addresses")).toBeVisible();
    expect(location().textContent).toBe("/me/addresses");
  });
});
