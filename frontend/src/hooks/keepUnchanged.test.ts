import { describe, expect, it } from "vitest";
import { keepUnchanged } from "./keepUnchanged";

describe("keepUnchanged", () => {
  it("gives back the previous value when nothing changed", () => {
    const previous = { a: [1, { b: "x" }], c: null };
    expect(keepUnchanged(previous, { a: [1, { b: "x" }], c: null })).toBe(
      previous,
    );
  });

  it("keeps unchanged parts and takes the changed ones", () => {
    const previous = { kept: { n: 1 }, changed: { n: 1 } };
    const next = keepUnchanged(previous, { kept: { n: 1 }, changed: { n: 2 } });
    expect(next).not.toBe(previous);
    expect(next.kept).toBe(previous.kept);
    expect(next.changed).toEqual({ n: 2 });
  });

  it("sees a removed key, a shorter array and a changed type as changes", () => {
    expect(keepUnchanged({ a: 1, b: 2 }, { a: 1 })).toEqual({ a: 1 });
    expect(keepUnchanged([1, 2], [1])).toEqual([1]);
    expect(keepUnchanged([1], { 0: 1 })).toEqual({ 0: 1 });
  });

  it("pairs list items by id, so an insert or delete at the front keeps the others", () => {
    const a = { id: "a", n: 1 };
    const b = { id: "b", n: 1 };
    const inserted = keepUnchanged(
      [a, b],
      [{ id: "new", n: 0 }, { ...a }, { ...b }],
    );
    expect(inserted[1]).toBe(a);
    expect(inserted[2]).toBe(b);

    const deleted = keepUnchanged([a, b], [{ ...b }]);
    expect(deleted[0]).toBe(b);
  });

  it("pairs by index when the items have no string id", () => {
    const first = [{ n: 1 }];
    expect(keepUnchanged([first[0]], [{ n: 1 }])[0]).toBe(first[0]);
  });
});
