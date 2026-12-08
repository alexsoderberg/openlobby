import { useContext, useEffect, useRef } from "react";
import { LiveContext } from "./liveContext";
import { LIVE_COALESCE_WINDOW_MS } from "./liveTiming";

/**
 * Calls `onChange` when a lobby of one of `groupIds` changed, or when the stream (re)opened. Signals within
 * LIVE_COALESCE_WINDOW_MS give one call. A signal for another group is ignored (ADR 0019 Amendment point 7).
 */
export function useGroupChanges(
  groupIds: readonly string[],
  onChange: () => void,
) {
  const { subscribe } = useContext(LiveContext);
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });
  // A key, so a new array with the same IDs keeps the subscription.
  const key = JSON.stringify(groupIds);

  useEffect(() => {
    const ids = new Set<string>(JSON.parse(key));
    let pending: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribe((groupId) => {
      if (pending !== undefined || (groupId !== null && !ids.has(groupId)))
        return;
      pending = setTimeout(() => {
        pending = undefined;
        latest.current();
      }, LIVE_COALESCE_WINDOW_MS);
    });
    return () => {
      unsubscribe();
      clearTimeout(pending);
    };
  }, [subscribe, key]);
}
