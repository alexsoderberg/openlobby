import { useEffect, useRef, useState } from "react";
import { CHANGE_MARKER_DURATION_MS } from "./liveTiming";

/**
 * The IDs to carry a Change marker: the items that are new or changed since the last list, each for
 * CHANGE_MARKER_DURATION_MS from its change (REQ-0017). The first list marks nothing, and a removed item just goes.
 * An item counts as changed when it is another object, so the list must keep unchanged items as they were, which
 * `useLoad` does. The viewer's own change is marked too (ADR 0019 Amendment point 11).
 */
export function useChangedIds<T extends { id: string }>(
  items: readonly T[],
): ReadonlySet<string> {
  const [previous, setPrevious] = useState(items);
  const [batches, setBatches] = useState<readonly (readonly string[])[]>([]);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  if (previous !== items) {
    setPrevious(items);
    const before = new Map(previous.map((item) => [item.id, item]));
    const changed = items
      .filter((item) => before.get(item.id) !== item)
      .map((item) => item.id);
    if (changed.length > 0) setBatches((current) => [...current, changed]);
  }

  // Each batch ends on its own timer, which a later batch does not reset.
  const latest = batches.at(-1);
  useEffect(() => {
    if (!latest) return;
    const pending = timers.current;
    const timer = setTimeout(() => {
      pending.delete(timer);
      setBatches((current) => current.filter((batch) => batch !== latest));
    }, CHANGE_MARKER_DURATION_MS);
    pending.add(timer);
  }, [latest]);
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  return new Set(batches.flat());
}
