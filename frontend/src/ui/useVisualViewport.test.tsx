import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useVisualViewport } from "./useVisualViewport";

/** A visual viewport the test moves by hand, as the keyboard would. */
function fakeViewport(height: number) {
  const viewport = Object.assign(new EventTarget(), { height, offsetTop: 0 });
  const move = (next: { height: number; offsetTop: number }, type: string) => {
    Object.assign(viewport, next);
    viewport.dispatchEvent(new Event(type));
  };
  return { viewport: viewport as unknown as VisualViewport, move };
}

function frameWithField() {
  const frame = document.createElement("div");
  const field = document.createElement("input");
  frame.append(field);
  document.body.append(frame);
  return { frame, field, ref: { current: frame } };
}

const top = (element: HTMLElement) =>
  element.style.getPropertyValue("--visual-viewport-top");
const bottom = (element: HTMLElement) =>
  element.style.getPropertyValue("--visual-viewport-bottom");

describe("useVisualViewport", () => {
  afterEach(() => document.body.replaceChildren());

  it("writes the visible area to the element", () => {
    const { frame, ref } = frameWithField();
    const { viewport } = fakeViewport(800);

    renderHook(() => useVisualViewport(ref, viewport));

    expect(top(frame)).toBe("0px");
    expect(bottom(frame)).toBe("800px");
  });

  it("follows the keyboard and the panned viewport", () => {
    const { frame, ref } = frameWithField();
    const { viewport, move } = fakeViewport(800);
    renderHook(() => useVisualViewport(ref, viewport));

    act(() => move({ height: 450, offsetTop: 0 }, "resize"));
    expect(bottom(frame)).toBe("450px");

    act(() => move({ height: 450, offsetTop: 120 }, "scroll"));
    expect(top(frame)).toBe("120px");
    expect(bottom(frame)).toBe("570px");
  });

  it("scrolls the focused field into view when the keyboard opens", () => {
    const { field, ref } = frameWithField();
    const { viewport, move } = fakeViewport(800);
    field.scrollIntoView = vi.fn();
    field.focus();
    renderHook(() => useVisualViewport(ref, viewport));

    act(() => move({ height: 450, offsetTop: 0 }, "resize"));

    expect(field.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  });

  it("stops following the viewport when unmounted", () => {
    const { frame, ref } = frameWithField();
    const { viewport, move } = fakeViewport(800);
    const { unmount } = renderHook(() => useVisualViewport(ref, viewport));

    unmount();
    move({ height: 450, offsetTop: 0 }, "resize");

    expect(bottom(frame)).toBe("800px");
  });

  it("does nothing where the browser has no visual viewport", () => {
    const { frame, ref } = frameWithField();
    expect(window.visualViewport).toBeUndefined();

    renderHook(() => useVisualViewport(ref));

    expect(bottom(frame)).toBe("");
  });
});
