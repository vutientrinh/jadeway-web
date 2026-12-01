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
const tab = (name: string) =>
  screen.findByRole("button", { name, pressed: true }, { timeout: 10000 });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetDB();
  resetBanking();
  resetCommerceDB();
  server.use(...handlers);
});

describe("shopper account routes", () => {
  it("redirects /me/addresses to the Addresses tab", async () => {
    await openSignedIn("/me/addresses");
    expect(await tab("Addresses")).toBeVisible();
    expect(location()).toHaveTextContent("/me?tab=addresses");
  });

  it("redirects /me/security to the account Profile tab", async () => {
    await openSignedIn("/me/security");
    expect(await tab("Profile")).toBeVisible();
    expect(location().textContent).toBe("/me");
    expect(
      screen.getByRole("heading", { name: "Change password" }),
    ).toBeVisible();
  });

  it("opens Addresses from the account menu while on /me, and Back returns", async () => {
    const user = userEvent.setup();
    await openSignedIn("/me");
    await tab("Profile");
    const openMenu = async () =>
      user.click(screen.getAllByRole("button", { name: /^Account menu/ })[0]);

    await openMenu();
    await user.click(screen.getByRole("link", { name: "Addresses" }));
    expect(await tab("Addresses")).toBeVisible();
    expect(location()).toHaveTextContent("/me?tab=addresses");

    // Choosing the same item again closes the menu.
    await openMenu();
    await user.click(screen.getByRole("link", { name: "Addresses" }));
    expect(
      screen.queryByRole("link", { name: "Addresses" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Verification" }));
    expect(location()).toHaveTextContent("/me?tab=verification");
    await user.click(screen.getByRole("button", { name: "Browser back" }));
    expect(await tab("Addresses")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Browser back" }));
    expect(await tab("Profile")).toBeVisible();
    expect(location().textContent).toBe("/me");
  });
});
