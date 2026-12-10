import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "../app/AppShell";
import { AuthProvider } from "../features/banking/AuthContext";

vi.mock("../features/banking/AuthContext", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../features/banking/AuthContext")
  >()),
  useAuth: () => ({
    user: { id: "a1", fullName: "Admin", phone: "admin", roles: ["ADMIN"] },
    loading: false,
    signOut: vi.fn(() => Promise.resolve()),
    signIn: vi.fn(),
  }),
}));

function renderShell() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <MemoryRouter initialEntries={["/admin"]}>
          <AppShell />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

const searchButton = () => screen.getByRole("button", { name: /^Search/ });

afterEach(() => vi.restoreAllMocks());

describe("AppShell user menu", () => {
  it("closes on an outside click, on Esc, on selecting and for the theme menu", async () => {
    const user = userEvent.setup();
    renderShell();
    const trigger = screen.getByRole("button", { name: "User menu" });
    const menu = () => screen.queryByRole("dialog", { name: "User menu" });
    expect(menu()).not.toBeInTheDocument();

    await user.click(trigger);
    expect(menu()).toBeVisible();
    await user.click(screen.getByText(/Workspace/));
    expect(menu()).not.toBeInTheDocument();

    await user.click(trigger);
    await user.keyboard("{Escape}");
    expect(menu()).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());

    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: /Change theme/ }));
    expect(menu()).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Theme" })).toBeVisible();

    await user.click(trigger);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Settings" }));
    expect(menu()).not.toBeInTheDocument();
    expect(screen.getByText(/Workspace \/ Settings/)).toBeInTheDocument();
  });
});

describe("AppShell search shortcut", () => {
  it.each([
    ["Win32", "Ctrl K"],
    ["Linux x86_64", "Ctrl K"],
    ["MacIntel", "\u2318K"],
    ["iPad", "\u2318K"],
  ])("shows the right hint on %s", (platform, label) => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue(platform);
    renderShell();
    expect(searchButton().querySelector("kbd")).toHaveTextContent(label, {
      normalizeWhitespace: false,
    });
  });

  it.each([
    ["Ctrl K", "{Control>}k{/Control}"],
    ["Meta K", "{Meta>}k{/Meta}"],
  ])("opens search and actions with %s", async (_name, keys) => {
    const user = userEvent.setup();
    renderShell();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.keyboard(keys);
    const dialog = screen.getByRole("dialog", { name: "Search and actions" });
    expect(dialog).toHaveTextContent("New order");
    expect(dialog).toHaveTextContent("New payment");
    // Guards against UTF-8 text saved as Latin-1 (the old "plus" and "return" glyphs).
    expect(document.body.textContent).not.toMatch(
      /[\u00c2\u00c3\u00e2\u00ef\ufffd]/,
    );
  });
});

describe("AppShell navigation labels", () => {
  it("tells the two customer lists apart: Customers (workspace) and Shoppers (marketplace)", () => {
    renderShell();
    const nav = screen.getAllByRole("navigation")[0];
    const labels = Array.from(nav.querySelectorAll("a")).map((a) =>
      a.textContent?.trim(),
    );
    expect(labels.filter((l) => l === "Customers")).toHaveLength(1);
    expect(labels).toContain("Shoppers");
  });
});
