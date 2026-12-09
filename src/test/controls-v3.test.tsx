import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ColumnDef } from "@tanstack/react-table";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { DataTable } from "../components/DataTable";
import { Button, IconButton } from "../components/ui/button";
import { Field } from "../components/ui/field";
import { Input } from "../components/ui/input";
import { Select } from "../components/ui/select";
import { SegmentedControl } from "../components/ui/segmented-control";

describe("Button", () => {
  it("is a type=button by default and keeps the old default size", () => {
    render(<Button size="default">Save</Button>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toHaveAttribute("type", "button");
    expect(button.className).toContain("h-10");
  });
  it("loading: busy, label kept, spinner shown, click ignored", async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Pay now
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Pay now" });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button.querySelector("svg")).not.toBeNull();
    await userEvent.setup().click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
  it("disabled does not fire", async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Nope
      </Button>,
    );
    await userEvent.setup().click(screen.getByRole("button"));
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.getByRole("button").className).toContain(
      "disabled:opacity-50",
    );
  });
  it("asChild renders the child element with the button styles", () => {
    render(
      <MemoryRouter>
        <Button asChild variant="soft">
          <a href="/x">Go</a>
        </Button>
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: "Go" });
    expect(link).toHaveAttribute("href", "/x");
    expect(link).not.toHaveAttribute("type");
    expect(link.className).toContain("bg-primary-soft");
  });
  it("IconButton needs and exposes its aria-label", () => {
    render(
      <IconButton aria-label="Settings">
        <span />
      </IconButton>,
    );
    expect(
      screen.getByRole("button", { name: "Settings" }).className,
    ).toContain("size-10");
  });
});

describe("Field", () => {
  it("links label, hint and error to the control", () => {
    render(
      <Field label="Email" hint="Work address" error="Enter a valid email">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText("Email");
    expect(input).toHaveAttribute("aria-invalid", "true");
    const described = input.getAttribute("aria-describedby")!.split(" ");
    expect(described).toHaveLength(2);
    const text = described.map(
      (id) => document.getElementById(id)?.textContent,
    );
    expect(text).toContain("Work address");
    expect(text).toContain("Enter a valid email");
  });
  it("has no aria-invalid or description without hint/error", () => {
    render(
      <Field label="Name">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText("Name");
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input).not.toHaveAttribute("aria-describedby");
  });
  it("supports a render function", () => {
    render(<Field label="Plain">{(p) => <input {...p} />}</Field>);
    expect(screen.getByLabelText("Plain")).toBeInTheDocument();
  });
});

function Seg() {
  const [value, setValue] = useState("a");
  return (
    <SegmentedControl
      label="Period"
      value={value}
      onValueChange={setValue}
      segments={[
        { value: "a", label: "A", count: 2 },
        { value: "b", label: "B" },
        { value: "c", label: "C" },
      ]}
    />
  );
}

describe("SegmentedControl", () => {
  it("is a radiogroup with one tab stop and arrow-key navigation", async () => {
    const user = userEvent.setup();
    render(<Seg />);
    expect(screen.getByRole("radiogroup", { name: "Period" })).toBeVisible();
    const a = screen.getByRole("radio", { name: "A (2)" });
    expect(a).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "B" })).toHaveAttribute(
      "tabindex",
      "-1",
    );
    await user.tab();
    expect(a).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "B" })).toHaveFocus();
    expect(screen.getByRole("radio", { name: "B" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(screen.getByRole("radio", { name: "C" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await user.keyboard("{Home}");
    expect(screen.getByRole("radio", { name: "A (2)" })).toHaveFocus();
  });
});

interface Row {
  id: string;
  name: string;
}
const columns: ColumnDef<Row>[] = [{ accessorKey: "name", header: "Name" }];
const data: Row[] = [
  { id: "1", name: "Lan" },
  { id: "2", name: "Minh" },
];
function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

describe("DataTable rows", () => {
  it("opens a row by click and keyboard, ignoring inner buttons", async () => {
    const user = userEvent.setup();
    const onRowClick = vi.fn();
    render(
      <MemoryRouter>
        <DataTable
          data={data}
          columns={[
            ...columns,
            {
              id: "act",
              header: "Act",
              cell: () => <button type="button">Inner</button>,
            },
          ]}
          total={2}
          onRetry={() => {}}
          onRowClick={onRowClick}
          searchable={false}
        />
      </MemoryRouter>,
    );
    await user.click(screen.getByText("Lan"));
    expect(onRowClick).toHaveBeenCalledWith(data[0]);
    await user.click(screen.getAllByRole("button", { name: "Inner" })[0]);
    expect(onRowClick).toHaveBeenCalledTimes(1);
    const row = screen.getByText("Minh").closest("tr")!;
    row.focus();
    await user.keyboard("{Enter}");
    expect(onRowClick).toHaveBeenLastCalledWith(data[1]);
  });
  it("rowHref navigates and the table has no inner scroll container", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter>
        <Routes>
          <Route
            path="*"
            element={
              <>
                <DataTable
                  data={data}
                  columns={columns}
                  total={2}
                  onRetry={() => {}}
                  rowHref={(r) => `/items/${r.id}`}
                  searchable={false}
                />
                <Where />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(container.querySelector(".overflow-auto")).toBeNull();
    await user.click(screen.getByText("Minh"));
    expect(screen.getByTestId("where")).toHaveTextContent("/items/2");
    await user.keyboard("{Escape}");
  });
});

describe("SegmentedControl sliding indicator", () => {
  const offsets: Record<string, number> = { A: 0, B: 80, C: 200 };
  const widths: Record<string, number> = { A: 60, B: 100, C: 70 };
  const label = (el: HTMLElement) => (el.textContent ?? "").trim().charAt(0);
  function mockGeometry() {
    const left = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "offsetLeft",
    );
    const width = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "offsetWidth",
    );
    Object.defineProperty(HTMLElement.prototype, "offsetLeft", {
      configurable: true,
      get(this: HTMLElement) {
        return offsets[label(this)] ?? 0;
      },
    });
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
      configurable: true,
      get(this: HTMLElement) {
        return widths[label(this)] ?? 0;
      },
    });
    return () => {
      if (left)
        Object.defineProperty(HTMLElement.prototype, "offsetLeft", left);
      if (width)
        Object.defineProperty(HTMLElement.prototype, "offsetWidth", width);
    };
  }

  it("follows the selection (transform and width), also by keyboard", async () => {
    const restore = mockGeometry();
    try {
      const user = userEvent.setup();
      render(<Seg />);
      const pill = screen.getByTestId("segmented-indicator");
      expect(pill.style.transform).toBe("translateX(0px)");
      expect(pill.style.width).toBe("60px");
      await user.click(screen.getByRole("radio", { name: "B" }));
      expect(pill.style.transform).toBe("translateX(80px)");
      expect(pill.style.width).toBe("100px");
      await user.keyboard("{ArrowRight}");
      expect(pill.style.transform).toBe("translateX(200px)");
      expect(pill.style.width).toBe("70px");
    } finally {
      restore();
    }
  });

  it("has no transition under prefers-reduced-motion", async () => {
    const restore = mockGeometry();
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    try {
      const user = userEvent.setup();
      render(<Seg />);
      await user.click(screen.getByRole("radio", { name: "B" }));
      // let the post-first-paint "animate" flag flip
      await new Promise((r) => setTimeout(r, 50));
      await user.click(screen.getByRole("radio", { name: "C" }));
      expect(screen.getByTestId("segmented-indicator").style.transition).toBe(
        "none",
      );
    } finally {
      window.matchMedia = original;
      restore();
    }
  });

  it("animates transform and width when motion is allowed", async () => {
    const restore = mockGeometry();
    try {
      const user = userEvent.setup();
      render(<Seg />);
      await new Promise((r) => setTimeout(r, 80));
      await user.click(screen.getByRole("radio", { name: "B" }));
      expect(
        screen.getByTestId("segmented-indicator").style.transition,
      ).toContain("200ms");
    } finally {
      restore();
    }
  });
});

describe("Select wrapperClassName", () => {
  it("is block w-full by default and takes width classes on the wrapper, not the field", () => {
    const { rerender } = render(
      <Select aria-label="Sort by">
        <option>Newest</option>
      </Select>,
    );
    const wrapper = () => screen.getByLabelText("Sort by").parentElement;
    expect(wrapper()).toHaveClass("block", "w-full");
    rerender(
      <Select aria-label="Sort by" wrapperClassName="w-auto" className="pr-12">
        <option>Newest</option>
      </Select>,
    );
    expect(wrapper()).toHaveClass("w-auto");
    expect(wrapper()).not.toHaveClass("w-full");
    expect(screen.getByLabelText("Sort by")).not.toHaveClass("w-auto");
  });
});
