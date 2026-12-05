import type { LiveSource } from "./liveSource";

/** The stream of the contract's `streamLiveUpdates` (api/calendar/openapi.yaml), through the gateway. */
const LIVE_UPDATES_PATH = "/api/live-updates";
const GROUP_CHANGED_EVENT = "groupChanged";

/**
 * The adapter of the live source on the browser's EventSource, the only code that touches it. The session cookie
 * goes along because the route is on the page's own origin. EventSource retries a broken connection itself; it
 * closes for good only when the server refuses the stream (an HTTP error), which is the one case it reports as
 * stopped (ADR 0019 point 7).
 */
export function createEventSourceLive(): LiveSource {
  return {
    open(events) {
      const stream = new EventSource(LIVE_UPDATES_PATH);
      stream.addEventListener("open", () => events.onOpen());
      stream.addEventListener(GROUP_CHANGED_EVENT, (event) =>
        events.onGroupChanged((event as MessageEvent<string>).data),
      );
      stream.addEventListener("error", () => {
        if (stream.readyState === EventSource.CLOSED) events.onStopped();
        else events.onInterrupted();
      });
      return () => stream.close();
    },
  };
}
