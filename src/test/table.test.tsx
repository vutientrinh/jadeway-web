import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { DataTable } from "../components/DataTable";
function Location() {
  return <output data-testid="location">{useLocation().search}</output>;
}
describe("DataTable", () => {
  it("stores search and pagination in the URL", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/?page=1"]}>
        <DataTable
          data={[{ name: "Alpha" }]}
          columns={[{ accessorKey: "name", header: "Name" }]}
          total={60}
          onRetry={() => {}}
        />
        <Location />
      </MemoryRouter>,
    );
    await user.type(screen.getByRole("textbox", { name: "Search" }), "abc");
    expect(screen.getByTestId("location")).toHaveTextContent("?q=abc");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByTestId("location")).toHaveTextContent("page=1");
  });

  it("keeps the column menu open while toggling and closes it outside or on Esc", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <DataTable
          data={[{ name: "Alpha", city: "Hue" }]}
          columns={[
            { accessorKey: "name", header: "Name" },
            { accessorKey: "city", header: "City" },
          ]}
          total={1}
          onRetry={() => {}}
        />
        <Location />
      </MemoryRouter>,
    );
    const trigger = screen.getByRole("button", { name: "Columns" });
    await user.click(trigger);
    await user.click(screen.getByRole("checkbox", { name: "City" }));
    expect(screen.getByTestId("location")).toHaveTextContent("hidden=city");
    expect(screen.getByRole("dialog", { name: "Columns" })).toBeVisible();

    await user.click(screen.getByText("Alpha"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(trigger);
    expect(screen.getByRole("checkbox", { name: "City" })).not.toBeChecked();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});
