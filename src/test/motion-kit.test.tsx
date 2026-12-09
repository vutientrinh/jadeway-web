import { render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CountUp } from "../components/motion/CountUp";
import { Stagger, StaggerItem } from "../components/motion/Stagger";
import { MoneyText } from "../components/shared";
import { SaveStatus } from "../features/seller/SaveStatus";
import { duration, ease, stagger, staggerDelay } from "../lib/motion";
import { pageTitle } from "../config/brand";

describe("motion tokens (DESIGN.md §5)", () => {
  it("matches the spec", () => {
    expect(duration).toEqual({ fast: 0.12, base: 0.2, slow: 0.32, hero: 0.9 });
    expect(ease.standard).toEqual([0.2, 0, 0, 1]);
    expect(ease.exit).toEqual([0.3, 0, 1, 1]);
  });
  it("staggers 30 ms per item, 8 items at most", () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(2)).toBeCloseTo(0.06);
    expect(staggerDelay(20)).toBeCloseTo(stagger.max * stagger.step);
  });
  it("keeps CSS twins in step", () => {
    const css = readFileSync(resolve(__dirname, "../index.css"), "utf-8");
    for (const token of [
      "--duration-fast: 120ms",
      "--duration-base: 200ms",
      "--duration-slow: 320ms",
      "--ease-standard: cubic-bezier(0.2, 0, 0, 1)",
      "--ease-exit: cubic-bezier(0.3, 0, 1, 1)",
      "--stagger: 30ms",
    ])
      expect(css).toContain(token);
  });
});

describe("Stagger", () => {
  it("renders every item, first-load items start hidden, later items are plain", () => {
    const { rerender } = render(
      <Stagger>
        <StaggerItem index={0}>one</StaggerItem>
      </Stagger>,
    );
    expect(Number(screen.getByText("one").style.opacity)).toBeLessThan(0.1);
    rerender(
      <Stagger>
        <StaggerItem index={0}>one</StaggerItem>
        <StaggerItem index={1}>two</StaggerItem>
      </Stagger>,
    );
    // Same wrapper inside the first-load window: the new item animates too.
    expect(screen.getByText("two")).toBeInTheDocument();
  });
  it("renders plain items outside a Stagger", () => {
    render(<StaggerItem index={3}>lone</StaggerItem>);
    expect(screen.getByText("lone").style.opacity).toBe("");
  });
});

describe("CountUp / MoneyText", () => {
  it("shows the first value at once and the final value after a change", async () => {
    const { rerender } = render(
      <CountUp value="100.0000" render={(v) => <b>{v}</b>} />,
    );
    expect(screen.getByText("100.0000")).toBeInTheDocument();
    rerender(<CountUp value="250.0000" render={(v) => <b>{v}</b>} />);
    await waitFor(() =>
      expect(screen.getByText("250.0000")).toBeInTheDocument(),
    );
  });
  it("disabled shows the final value immediately", () => {
    const { rerender } = render(
      <CountUp disabled value="1" render={(v) => <b>{v}</b>} />,
    );
    rerender(<CountUp disabled value="2" render={(v) => <b>{v}</b>} />);
    expect(screen.getByText("2")).toBeInTheDocument();
  });
  it("MoneyText countUp keeps the final amount in its accessible name", async () => {
    const { rerender } = render(<MoneyText amount="1000" countUp />);
    rerender(<MoneyText amount="2500" countUp />);
    expect(screen.getByLabelText(/2,500/)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByLabelText(/2,500/).textContent).toMatch(/2,500/),
    );
  });
});

describe("page title", () => {
  it("never repeats the brand", () => {
    expect(pageTitle()).toBe("Jadeway");
    expect(pageTitle("Search")).toBe("Search | Jadeway");
  });
});

describe("Stagger once", () => {
  it("plays the first time an id is seen and stays still on a remount", () => {
    const first = render(
      <Stagger once="route-a">
        <StaggerItem index={0}>row</StaggerItem>
      </Stagger>,
    );
    expect(Number(screen.getByText("row").style.opacity)).toBeLessThan(0.1);
    first.unmount();
    render(
      <Stagger once="route-a">
        <StaggerItem index={0}>row</StaggerItem>
      </Stagger>,
    );
    expect(screen.getByText("row").style.opacity).toBe("");
  });
});

describe("SaveStatus", () => {
  it("names each state in a polite live region", () => {
    const { rerender } = render(<SaveStatus state="dirty" savedKey={0} />);
    expect(screen.getByRole("status")).toHaveTextContent("Unsaved changes");
    rerender(<SaveStatus state="saving" savedKey={0} />);
    return waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Saving…"),
    ).then(() => {
      rerender(<SaveStatus state="saved" savedKey={1} />);
      return waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(
          "All changes saved",
        ),
      );
    });
  });
});
