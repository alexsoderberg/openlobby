import { afterEach, describe, expect, it, vi } from "vitest";
import { createEventSourceLive } from "./eventSourceLive";

/** A stand-in for the browser's EventSource: the test fires its events. */
class FakeEventSource extends EventTarget {
  static CLOSED = 2;
  static last: FakeEventSource;
  readyState = 0;
  close = vi.fn();
  constructor(readonly url: string) {
    super();
    FakeEventSource.last = this;
  }
}

function openStream() {
  vi.stubGlobal("EventSource", FakeEventSource);
  const events = {
    onOpen: vi.fn(),
    onGroupChanged: vi.fn(),
    onInterrupted: vi.fn(),
    onStopped: vi.fn(),
  };
  const close = createEventSourceLive().open(events);
  return { events, close, stream: FakeEventSource.last };
}

describe("createEventSourceLive", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("opens the live updates route and passes on open and group signals", () => {
    const { events, stream } = openStream();
    expect(stream.url).toBe("/api/live-updates");

    stream.dispatchEvent(new Event("open"));
    stream.dispatchEvent(new MessageEvent("groupChanged", { data: "g1" }));

    expect(events.onOpen).toHaveBeenCalledOnce();
    expect(events.onGroupChanged).toHaveBeenCalledWith("g1");
  });

  it("tells a reconnecting error from a refused stream", () => {
    const { events, stream } = openStream();

    stream.dispatchEvent(new Event("error"));
    stream.readyState = FakeEventSource.CLOSED;
    stream.dispatchEvent(new Event("error"));

    expect(events.onInterrupted).toHaveBeenCalledOnce();
    expect(events.onStopped).toHaveBeenCalledOnce();
  });

  it("closes the stream", () => {
    const { close, stream } = openStream();
    close();
    expect(stream.close).toHaveBeenCalledOnce();
  });
});
