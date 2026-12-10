import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ImageGallery } from "../features/storefront/components/ImageGallery";

vi.mock("../lib/motion", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/motion")>()),
  useReducedMotion: () => true,
}));

describe("product video with reduced motion (TASK-060 A4)", () => {
  it("shows the controls after the click but never starts playing", async () => {
    const user = userEvent.setup();
    const play = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockResolvedValue(undefined);
    render(
      <ImageGallery
        images={["a.svg"]}
        alt="Power bank"
        video={{ url: "/v.mp4", posterUrl: "a.svg", durationSeconds: 12 }}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: "Play video: Power bank" }),
    );
    expect(document.querySelector("video")).toHaveAttribute("controls");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(play).not.toHaveBeenCalled();
  });
});
