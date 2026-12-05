import { act } from "@testing-library/react";
import { vi } from "vitest";
import type { LiveEvents, LiveSource } from "../live";

/** A fake of the live source port: the test plays the server. `opens` counts the streams opened so far. */
export function fakeLiveSource() {
  let events: LiveEvents | undefined;
  const close = vi.fn(() => {
    events = undefined;
  });
  const source: LiveSource = {
    open: vi.fn((next: LiveEvents) => {
      events = next;
      return close;
    }),
  };
  const send = (deliver: (events: LiveEvents) => void) =>
    act(() => {
      if (!events) throw new Error("No stream is open");
      deliver(events);
    });
  return {
    source,
    close,
    isOpen: () => events !== undefined,
    opened: () => send((stream) => stream.onOpen()),
    groupChanged: (groupId: string) =>
      send((stream) => stream.onGroupChanged(groupId)),
    interrupted: () => send((stream) => stream.onInterrupted()),
    stopped: () => send((stream) => stream.onStopped()),
  };
}

/** Sets the page's visibility as the browser would, and tells the page. */
export function setPageVisible(visible: boolean) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => (visible ? "visible" : "hidden"),
  });
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}
