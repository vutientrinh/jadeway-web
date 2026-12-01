import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeSwitch } from "../components/layout/ThemeSwitch";
import { initializeTheme } from "../app/theme";

afterEach(() => {
  localStorage.removeItem("payment-theme");
  document.documentElement.classList.remove("dark");
  vi.restoreAllMocks();
});

describe("ThemeSwitch", () => {
  it("offers Light, Dark, and System and persists each selection", async () => {
    const user = userEvent.setup();
    render(<ThemeSwitch />);

    expect(screen.getByLabelText("Theme: system. Change theme")).toBeVisible();
    for (const theme of ["Light", "Dark", "System"] as const) {
      await user.click(screen.getByLabelText(/Theme: .* Change theme/));
      await user.click(screen.getByRole("button", { name: theme }));
      expect(localStorage.getItem("payment-theme")).toBe(theme.toLowerCase());
      expect(document.documentElement.classList.contains("dark")).toBe(
        theme === "Dark",
      );
      expect(
        screen.getByLabelText(`Theme: ${theme.toLowerCase()}. Change theme`),
      ).toBeVisible();
    }
  });

  it("closes on an outside click without changing the theme", async () => {
    const user = userEvent.setup();
    render(
      <>
        <ThemeSwitch />
        <p>Page content</p>
      </>,
    );
    const trigger = screen.getByRole("button", { name: /Change theme/ });
    await user.click(trigger);
    expect(screen.getByRole("dialog", { name: "Theme" })).toBeVisible();

    await user.click(screen.getByText("Page content"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(localStorage.getItem("payment-theme")).toBeNull();
  });

  it("works from the keyboard and returns focus to the button on Esc", async () => {
    const user = userEvent.setup();
    render(<ThemeSwitch />);
    const trigger = screen.getByRole("button", { name: /Change theme/ });

    await user.tab();
    expect(trigger).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Light" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());

    await user.keyboard("{Enter}");
    await user.tab();
    await user.keyboard("{Enter}");
    expect(localStorage.getItem("payment-theme")).toBe("dark");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("closes when another header menu is opened", async () => {
    const user = userEvent.setup();
    render(
      <>
        <ThemeSwitch />
        <details>
          <summary>User menu</summary>
          <button type="button">Profile</button>
        </details>
      </>,
    );
    await user.click(screen.getByRole("button", { name: /Change theme/ }));
    await user.click(screen.getByText("User menu"));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("User menu").parentElement).toHaveAttribute("open");
  });

  it("updates the applied theme when the system preference changes", async () => {
    let preferenceListener: ((event: MediaQueryListEvent) => void) | undefined;
    const media = {
      matches: true,
      addEventListener: vi.fn((_type: string, listener: EventListener) => {
        preferenceListener = listener as (event: MediaQueryListEvent) => void;
      }),
      removeEventListener: vi.fn(),
    } as unknown as MediaQueryList;
    vi.spyOn(window, "matchMedia").mockReturnValue(media);
    initializeTheme();

    const user = userEvent.setup();
    render(<ThemeSwitch />);
    await user.click(screen.getByLabelText(/Theme: .* Change theme/));
    await user.click(screen.getByRole("button", { name: "System" }));
    expect(document.documentElement).toHaveClass("dark");

    Object.defineProperty(media, "matches", {
      configurable: true,
      value: false,
    });
    preferenceListener?.(new Event("change") as MediaQueryListEvent);
    expect(document.documentElement).not.toHaveClass("dark");
    expect(localStorage.getItem("payment-theme")).toBe("system");
  });
});
