import { useEffect, useMemo, useState, type ReactNode } from "react";
import { LiveContext, type LiveListener } from "./liveContext";
import type { LiveSource } from "./liveSource";
import { LIVE_RETRY_DELAY_MS, PAUSED_NOTICE_DELAY_MS } from "./liveTiming";

const isHidden = () => document.visibilityState === "hidden";

/**
 * One live updates stream per tab, open only while the page is visible (ADR 0019 point 7, REQ-0017). Every open
 * tells all listeners to load again, so a reconnect or a return to the tab catches up. A refused stream shows the
 * Paused notice and is tried again after LIVE_RETRY_DELAY_MS or when the page is shown again.
 */
export function LiveProvider({
  source,
  children,
}: {
  source: LiveSource;
  children: ReactNode;
}) {
  const [listeners] = useState(() => new Set<LiveListener>());
  // Stable, so a change of `paused` does not make the screens subscribe again and drop a pending reload.
  const [subscribe] = useState(() => (listener: LiveListener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  });
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    let close: (() => void) | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let pause: ReturnType<typeof setTimeout> | undefined;
    const notify = (groupId: string | null) =>
      listeners.forEach((listener) => listener(groupId));
    const stop = () => {
      close?.();
      close = undefined;
      clearTimeout(retry);
      clearTimeout(pause);
      pause = undefined;
    };
    const connect = () => {
      stop();
      close = source.open({
        onOpen: () => {
          clearTimeout(pause);
          pause = undefined;
          setPaused(false);
          notify(null);
        },
        onGroupChanged: notify,
        onInterrupted: () => {
          pause ??= setTimeout(() => setPaused(true), PAUSED_NOTICE_DELAY_MS);
        },
        onStopped: () => {
          stop();
          setPaused(true);
          retry = setTimeout(connect, LIVE_RETRY_DELAY_MS);
        },
      });
    };
    // Hidden: no connection at all. Shown: a fresh stream, whose open reloads the screen.
    const followVisibility = () => {
      if (isHidden()) {
        stop();
        setPaused(false);
      } else connect();
    };
    if (!isHidden()) connect();
    document.addEventListener("visibilitychange", followVisibility);
    return () => {
      document.removeEventListener("visibilitychange", followVisibility);
      stop();
    };
  }, [source, listeners]);

  const connection = useMemo(
    () => ({ paused, subscribe }),
    [paused, subscribe],
  );
  return <LiveContext value={connection}>{children}</LiveContext>;
}
