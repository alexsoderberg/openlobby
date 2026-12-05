import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHANGE_MARKER_DURATION_MS } from "./liveTiming";
import { useChangedIds } from "./useChangedIds";

type Item = { id: string; players: number };
const a: Item = { id: "a", players: 1 };
const b: Item = { id: "b", players: 1 };

function renderChanges(first: Item[]) {
  return renderHook(({ items }) => useChangedIds(items), {
    initialProps: { items: first },
  });
}

describe("useChangedIds", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("marks nothing on the first load", () => {
    expect(renderChanges([a, b]).result.current.size).toBe(0);
  });

  it("marks a changed and a new item, not an unchanged or a removed one", () => {
    const view = renderChanges([a, b]);
    view.rerender({
      items: [
        { ...a, players: 2 },
        { id: "c", players: 0 },
      ],
    });
    expect([...view.result.current]).toEqual(["a", "c"]);
  });

  it("ends each mark its own duration after its change", () => {
    const changedA = { ...a, players: 2 };
    const view = renderChanges([a, b]);
    view.rerender({ items: [changedA, b] });
    act(() => vi.advanceTimersByTime(CHANGE_MARKER_DURATION_MS / 2));
    view.rerender({ items: [changedA, { ...b, players: 2 }] });

    act(() => vi.advanceTimersByTime(CHANGE_MARKER_DURATION_MS / 2));
    expect([...view.result.current]).toEqual(["b"]);
    act(() => vi.advanceTimersByTime(CHANGE_MARKER_DURATION_MS / 2));
    expect(view.result.current.size).toBe(0);
  });

  it("marks only the new item when it is inserted at the front of a loaded list", () => {
    const view = renderChanges([a, b]);
    // useLoad keeps unchanged items as they were (hooks/keepUnchanged), so a and b stay the same objects.
    view.rerender({ items: [{ id: "c", players: 0 }, a, b] });
    expect([...view.result.current]).toEqual(["c"]);
  });
});
