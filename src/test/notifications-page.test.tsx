import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationsPanel } from "../features/banking/NotificationBell";
import NotificationsPage from "../features/banking/NotificationsPage";

const { requestMock, control } = vi.hoisted(() => ({
  requestMock: vi.fn(),
  control: { fail: false },
}));
// A plain wrapper: vitest 5 flags rejected promises returned by vi.fn() mocks as test failures.
vi.mock("../features/banking/client", () => ({
  request: (...args: unknown[]) =>
    control.fail ? Promise.reject(new Error("boom")) : requestMock(...args),
}));

const page = (content: unknown[]) => ({
  content,
  page: 0,
  size: 50,
  totalElements: content.length,
  totalPages: 1,
});
const note = (id: string, createdAt: string, readAt: string | null) => ({
  id,
  kind: "ORDER",
  title: `Title ${id}`,
  body: "Body",
  href: "/me/orders/1",
  createdAt,
  readAt,
});

function renderPage(panel = false) {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter>
        {panel ? (
          <NotificationsPanel onClose={() => undefined} />
        ) : (
          <NotificationsPage />
        )}
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("NotificationsPage", () => {
  beforeEach(() => {
    requestMock.mockReset();
    control.fail = false;
  });

  it("groups Today / Earlier and marks all read", async () => {
    requestMock.mockImplementation((path: string) => {
      if (path === "/me/notifications/read") return Promise.resolve(undefined);
      return Promise.resolve(
        page([
          note("a", new Date().toISOString(), null),
          note("b", "2020-01-01T10:00:00Z", "2020-01-02T10:00:00Z"),
        ]),
      );
    });
    renderPage();
    expect(await screen.findByText("Title a")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Today" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Earlier" })).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Mark all read" }),
    );
    expect(requestMock).toHaveBeenCalledWith(
      "/me/notifications/read",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it.each([false, true])(
    "marks money requests read without exposing the app-only link (panel: %s)",
    async (panel) => {
      const requestNote = {
        ...note("request", new Date().toISOString(), null),
        kind: "WALLET",
        title: "Money request",
        href: "/wallet/request",
      };
      requestMock.mockResolvedValue(
        page([requestNote, note("order", requestNote.createdAt, null)]),
      );
      renderPage(panel);
      expect(await screen.findByText("Money request")).toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: /Money request/ }),
      ).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Title order/ })).toHaveAttribute(
        "href",
        "/me/orders/1",
      );
      await userEvent.click(
        screen.getByRole("button", { name: "Mark Money request read" }),
      );
      expect(requestMock).toHaveBeenCalledWith(
        "/me/notifications/read",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ ids: ["request"] }),
        }),
      );
    },
  );

  it("shows the empty and error states", async () => {
    requestMock.mockResolvedValue(page([]));
    renderPage();
    expect(
      await screen.findByText("You’re all caught up."),
    ).toBeInTheDocument();
  });

  it("offers retry on error", async () => {
    control.fail = true;
    renderPage();
    expect(
      await screen.findByRole("button", { name: "Retry" }),
    ).toBeInTheDocument();
  });
});
