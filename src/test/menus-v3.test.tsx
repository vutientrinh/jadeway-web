import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { DataTable } from "../components/DataTable";
import { DropdownMenu } from "../components/DropdownMenu";
import { PopoverPanel } from "../components/PopoverPanel";
import { Button } from "../components/ui/button";

function Where() {
  const l = useLocation();
  return <p data-testid="loc">{l.search}</p>;
}

describe("theme scope", () => {
  it("copies the trigger's .light scope onto a portalled panel inside a dark page", async () => {
    document.documentElement.classList.add("dark");
    try {
      render(
        <div className="light">
          <PopoverPanel label="Menu" trigger={<Button>Open</Button>}>
            <p>Body</p>
          </PopoverPanel>
        </div>,
      );
      await userEvent
        .setup()
        .click(screen.getByRole("button", { name: "Open" }));
      const panel = screen.getByRole("dialog", { name: "Menu" });
      expect(panel).toHaveClass("light");
      expect(panel).not.toHaveClass("dark");
    } finally {
      document.documentElement.classList.remove("dark");
    }
  });
  it("copies a .dark scope for DropdownMenu", async () => {
    render(
      <div className="dark">
        <DropdownMenu label="Actions" items={[{ label: "Edit" }]} />
      </div>,
    );
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Actions" }));
    expect(screen.getByRole("menu", { name: "Actions" })).toHaveClass("dark");
  });
});

describe("DropdownMenu structure", () => {
  it("puts a destructive item last after a divider and shows a check for the chosen one", async () => {
    render(
      <MemoryRouter>
        <DropdownMenu
          label="Actions"
          items={[
            { label: "Newest", checked: true, group: "Sort" },
            { label: "Oldest", checked: false, group: "Sort" },
            { label: "Delete", destructive: true },
          ]}
        />
      </MemoryRouter>,
    );
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Actions" }));
    const menu = screen.getByRole("menu");
    expect(within(menu).getByText("Sort")).toBeInTheDocument();
    expect(within(menu).getAllByRole("separator")).toHaveLength(1);
    expect(
      within(menu).getByRole("menuitemradio", { name: "Newest" }),
    ).toHaveAttribute("aria-checked", "true");
    const items = [
      ...within(menu).getAllByRole("menuitemradio"),
      ...within(menu).getAllByRole("menuitem"),
    ];
    expect(items.at(-1)).toHaveTextContent("Delete");
    expect(items.at(-1)!.className).toContain("text-destructive");
  });
});

describe("DataTable column chooser", () => {
  const data = [{ name: "Alpha", city: "Hue", zip: "1" }];
  const columns = [
    { accessorKey: "name", header: "Name" },
    { accessorKey: "city", header: "City" },
    {
      id: "zip",
      accessorKey: "zip",
      header: () => "x",
      meta: { label: "Postal code" },
    },
  ];
  function setup() {
    render(
      <MemoryRouter>
        <DataTable data={data} columns={columns} total={1} onRetry={() => {}} />
        <Where />
      </MemoryRouter>,
    );
  }
  it("lists header text, not ids, and honours meta.label", async () => {
    setup();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: /Columns/ }));
    expect(screen.getByRole("checkbox", { name: "Name" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "City" })).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: "Postal code" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "city" })).toBeNull();
  });
  it("shows a count chip when columns are hidden and Show all resets them", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole("button", { name: /Columns/ }));
    const showAll = screen.getByRole("button", { name: "Show all" });
    expect(showAll).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "City" }));
    expect(screen.getByTestId("loc")).toHaveTextContent("hidden=city");
    expect(screen.getByRole("button", { name: /Columns/ })).toHaveTextContent(
      "2/3",
    );
    await user.click(screen.getByRole("button", { name: "Show all" }));
    expect(screen.getByTestId("loc")).not.toHaveTextContent("hidden");
    expect(screen.getByRole("checkbox", { name: "City" })).toBeChecked();
    expect(
      screen.getByRole("button", { name: /Columns/ }),
    ).not.toHaveTextContent("/3");
  });
});
