import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../app/App";
import { useAreaTitle, useDocumentTitle } from "../app/titles";
import AuthPage from "../features/banking/AuthPage";
import { Meter } from "../components/ui/meter";
import { DateField } from "../components/ui/date-field";

const { requestMock, authState } = vi.hoisted(() => ({
  requestMock: vi.fn(),
  authState: {
    user: null as null | {
      id: string;
      fullName: string;
      phone: string;
      roles: string[];
    },
    loading: false,
    signIn: vi.fn(),
    signOut: vi.fn(() => Promise.resolve()),
  },
}));
vi.mock("../features/banking/client", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  request: requestMock,
}));
vi.mock("../features/banking/AuthContext", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => authState,
  useOptionalAuth: () => authState,
}));

function Probe() {
  const { pathname } = useLocation();
  return <output data-testid="path">{pathname}</output>;
}
const as = (roles: string[]) => {
  authState.user = { id: "u1", fullName: "Lan Pham", phone: "0900", roles };
};
function openApp(path: string) {
  requestMock.mockImplementation((path) =>
    Promise.resolve(path === "/cart" ? { groups: [] } : []),
  );
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <Probe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  requestMock.mockReset();
  authState.signIn.mockReset();
  authState.user = null;
});

describe("W2 access denied", () => {
  it.each([
    [["SELLER_OWNER"], "/admin", "Go to Seller Center", "/seller"],
    [["ADMIN"], "/seller", "Go to the admin workspace", "/admin"],
    [["SHOPPER"], "/admin", "Go to your wallet", "/wallet"],
  ])("%s on %s -> %s", async (roles, path, label, href) => {
    as(roles);
    openApp(path);
    expect(
      await screen.findByRole(
        "heading",
        { name: "Access denied" },
        { timeout: 8000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: label })).toHaveAttribute(
      "href",
      href,
    );
    expect(screen.queryByText(/Sign in with a shopper account/)).toBeNull();
    // Framed by the storefront shell: it has the site header and the footer.
    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
  });
});

describe("W3 legacy product link", () => {
  it("sends a shopper from /products/<slug> to the product page", async () => {
    as(["SHOPPER"]);
    openApp("/products/tea-set");
    await waitFor(() =>
      expect(screen.getByTestId("path")).toHaveTextContent("/p/tea-set"),
    );
    expect(screen.queryByRole("heading", { name: "Access denied" })).toBeNull();
  });
});

describe("W4 titles", () => {
  function Area({ path }: { path: string }) {
    return (
      <MemoryRouter initialEntries={[path]}>
        <Titled />
      </MemoryRouter>
    );
  }
  function Titled() {
    useAreaTitle("Seller Center", [
      { to: "/seller", label: "Dashboard" },
      { to: "/seller/products", label: "Products" },
    ]);
    return null;
  }
  it.each([
    ["/seller", "Dashboard · Seller Center | Jadeway"],
    ["/seller/products", "Products · Seller Center | Jadeway"],
    ["/seller/products/7", "Products · Seller Center | Jadeway"],
    ["/seller/onboarding", "Dashboard · Seller Center | Jadeway"],
  ])("%s", (path, title) => {
    render(<Area path={path} />);
    expect(document.title).toBe(title);
  });
  it("names the product page with the product", () => {
    function Pdp() {
      useDocumentTitle("Aurora Headphones");
      return null;
    }
    render(<Pdp />);
    expect(document.title).toBe("Aurora Headphones | Jadeway");
  });
});

describe("W5 login with browser autofill", () => {
  function renderLogin() {
    return render(
      <MemoryRouter initialEntries={["/login"]}>
        <AuthPage mode="login" />
      </MemoryRouter>,
    );
  }
  it("submits values the browser filled in without any input event", async () => {
    requestMock.mockResolvedValue({
      accessToken: "a",
      refreshToken: "r",
      user: { id: "1", roles: ["SHOPPER"] },
    });
    renderLogin();
    // Autofill writes the DOM value and fires no React change event.
    const set = (el: HTMLElement, value: string) =>
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(el, value);
    set(screen.getByLabelText("Phone or email"), "0900000001");
    set(screen.getByLabelText("Password"), "demo123");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(requestMock).toHaveBeenCalled());
    const [path, init] = requestMock.mock.calls[0];
    expect(path).toBe("/auth/login");
    expect(JSON.parse(init.body)).toEqual({
      login: "0900000001",
      password: "demo123",
    });
  });
  it("says what is missing instead of doing nothing", async () => {
    renderLogin();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Fill in all required fields.",
    );
    expect(requestMock).not.toHaveBeenCalled();
  });
});

describe("W1 meter and date field", () => {
  it("exposes a themed meter with its values", () => {
    render(<Meter label="Monthly outflow used" value={42} valueText="42%" />);
    const meter = screen.getByRole("meter", { name: "Monthly outflow used" });
    expect(meter).toHaveAttribute("aria-valuenow", "42");
    expect(meter).toHaveAttribute("aria-valuemax", "100");
    expect(document.querySelector("progress")).toBeNull();
  });
  it("clamps the meter", () => {
    render(<Meter label="x" value={500} max={100} />);
    expect(screen.getByRole("meter")).toHaveAttribute("aria-valuenow", "100");
  });
  it("shows a placeholder while empty, not the raw browser format", () => {
    const { rerender } = render(
      <DateField aria-label="From" value="" onChange={() => {}} />,
    );
    expect(screen.getByText("Any date")).toBeInTheDocument();
    rerender(
      <DateField aria-label="From" value="2026-12-01" onChange={() => {}} />,
    );
    expect(screen.queryByText("Any date")).toBeNull();
  });
});
