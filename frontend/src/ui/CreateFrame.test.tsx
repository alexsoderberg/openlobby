import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CreateFrame } from "./CreateFrame";

/** Puts a visual viewport on window, as a phone browser has, that the test moves as the keyboard would. */
function stubViewport(height: number) {
  const viewport = Object.assign(new EventTarget(), { height, offsetTop: 0 });
  Object.defineProperty(window, "visualViewport", {
    value: viewport,
    configurable: true,
  });
  return (nextHeight: number) => {
    viewport.height = nextHeight;
    viewport.dispatchEvent(new Event("resize"));
  };
}

function frame(open: boolean) {
  return (
    <CreateFrame
      label="Create group"
      open={open}
      origin={{ x: 0, y: 0 }}
      frameRef={{ current: null }}
      onClose={() => {}}
    >
      <input aria-label="Name" />
    </CreateFrame>
  );
}

const dialog = () => screen.getByRole("dialog", { hidden: true });
const bottom = () =>
  dialog().style.getPropertyValue("--visual-viewport-bottom");

describe("CreateFrame", () => {
  afterEach(() => {
    Reflect.deleteProperty(window, "visualViewport");
  });

  it("is fitted to the visible area above the keyboard", () => {
    const keyboard = stubViewport(800);
    render(frame(true));

    expect(dialog().style.getPropertyValue("--visual-viewport-top")).toBe(
      "0px",
    );
    expect(bottom()).toBe("800px");

    act(() => keyboard(450));
    expect(bottom()).toBe("450px");
  });

  it("keeps following the visible area while it closes, so the exit does not jump", () => {
    const keyboard = stubViewport(450);
    const { rerender } = render(frame(true));

    rerender(frame(false));
    expect(bottom()).toBe("450px");

    act(() => keyboard(800));
    expect(bottom()).toBe("800px");
  });

  it("uses the plain window where the browser has no visual viewport", () => {
    render(frame(true));

    expect(screen.getByRole("dialog", { name: "Create group" })).toBe(dialog());
    expect(bottom()).toBe("");
  });
});
