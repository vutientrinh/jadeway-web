import { render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "../app/App";
import { request, setSession } from "../features/banking/client";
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

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetDB();
  resetBanking();
  resetCommerceDB();
  server.use(...handlers);
});

const T = { timeout: 10000 };

describe("info cards beside narrow forms (TASK-074 phase 1)", () => {
  it("top-up shows the steps and the limits from the wallet", async () => {
    await openSignedIn("/wallet/top-up");
    expect(await screen.findByText("How top-up works", {}, T)).toBeVisible();
    expect(screen.getByText(/Create a VietQR/)).toBeVisible();
    expect(await screen.findByText("Code valid for", {}, T)).toBeVisible();
    expect(screen.getByText("Monthly limit left")).toBeVisible();
  });
  it("send shows 'Before you send' with the per-transaction limit", async () => {
    await openSignedIn("/wallet/send");
    expect(await screen.findByText("Before you send", {}, T)).toBeVisible();
    expect(await screen.findByText(/You can send up to/, {}, T)).toBeVisible();
  });
  it("my QR explains how to use the code", async () => {
    await openSignedIn("/wallet/qr");
    expect(await screen.findByText("How to use your QR", {}, T)).toBeVisible();
  });
  it("profile has the account card; verify has the tier comparison", async () => {
    await openSignedIn("/me/profile");
    expect(await screen.findByText("Your account", {}, T)).toBeVisible();
    expect(screen.getByText(/Wallet tier/)).toBeVisible();
  });
  it("verify compares the tiers and shows monthly usage", async () => {
    await openSignedIn("/me/verify");
    expect(await screen.findByText("Verification tiers", {}, T)).toBeVisible();
    expect(await screen.findByText(/used this month/, {}, T)).toBeVisible();
    expect(screen.getByRole("meter")).toBeInTheDocument();
  });
  it("addresses show the checkout tip once there is an address", async () => {
    const login = await fetch(
      new URL("/api/auth/login", window.location.origin),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login: "0900000001", password: "demo123" }),
      },
    );
    setSession((await login.json()) as Tokens);
    await request("/me/addresses", {
      method: "POST",
      body: JSON.stringify({
        recipient: "An",
        phone: "0900000001",
        address: "1 Le Loi, Ben Nghe, District 1, HCM",
        isDefault: true,
      }),
    });
    render(
      <MemoryRouter initialEntries={["/me/addresses"]}>
        <App />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText(/pre-selected at checkout/, {}, T),
    ).toBeVisible();
  });
  it("the login page lists trust lines for shoppers", async () => {
    render(
      <MemoryRouter initialEntries={["/login"]}>
        <App />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText("Codes sent to your phone", {}, T),
    ).toBeVisible();
  });
});
