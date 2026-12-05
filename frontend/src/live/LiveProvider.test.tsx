import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { en } from "../i18n/messages/en";
import { fakeLiveSource, setPageVisible } from "../test/fakeLiveSource";
import {
  LIVE_COALESCE_WINDOW_MS,
  LIVE_RETRY_DELAY_MS,
  PAUSED_NOTICE_DELAY_MS,
} from "./liveTiming";
import { LiveProvider } from "./LiveProvider";
import { PausedNotice } from "./PausedNotice";
import { useGroupChanges } from "./useGroupChanges";

const SHOWN = ["g1", "g2"];

function Screen({ onChange }: { onChange: () => void }) {
  useGroupChanges(SHOWN, onChange);
  return <PausedNotice stale={false} />;
}

function renderLive() {
  const live = fakeLiveSource();
  const onChange = vi.fn();
  render(
    <LiveProvider source={live.source}>
      <Screen onChange={onChange} />
    </LiveProvider>,
  );
  return { live, onChange };
}

const afterWindow = () =>
  act(() => vi.advanceTimersByTime(LIVE_COALESCE_WINDOW_MS));
const notice = () => screen.queryByText(en.live.paused);

describe("LiveProvider", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setPageVisible(true);
  });
  afterEach(() => vi.useRealTimers());

  it("hiddenClosesStream", () => {
    const { live } = renderLive();
    expect(live.isOpen()).toBe(true);

    setPageVisible(false);

    expect(live.close).toHaveBeenCalledOnce();
    expect(live.isOpen()).toBe(false);
  });

  it("visibleReconnectsAndReloadsOnce", () => {
    const { live, onChange } = renderLive();
    setPageVisible(false);

    setPageVisible(true);
    live.opened();
    afterWindow();

    expect(live.source.open).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("httpErrorShowsPausedNoticeAndRetries", () => {
    const { live } = renderLive();
    live.opened();

    live.stopped();

    expect(notice()).not.toBeNull();
    expect(live.isOpen()).toBe(false);
    act(() => vi.advanceTimersByTime(LIVE_RETRY_DELAY_MS - 1));
    expect(live.source.open).toHaveBeenCalledOnce();
    act(() => vi.advanceTimersByTime(1));
    expect(live.source.open).toHaveBeenCalledTimes(2);
  });

  it("restoredConnectionHidesPausedNotice", () => {
    const { live, onChange } = renderLive();
    live.stopped();
    act(() => vi.advanceTimersByTime(LIVE_RETRY_DELAY_MS));

    live.opened();
    afterWindow();

    expect(notice()).toBeNull();
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("briefInterruptionShowsNoNotice", () => {
    // The server ends each stream after about 10 minutes and the browser reconnects: no notice flickers.
    const { live } = renderLive();
    live.opened();

    live.interrupted();
    act(() => vi.advanceTimersByTime(PAUSED_NOTICE_DELAY_MS - 1));
    live.opened();
    act(() => vi.advanceTimersByTime(PAUSED_NOTICE_DELAY_MS));

    expect(notice()).toBeNull();
  });

  it("interruptionOverDelayShowsNotice", () => {
    const { live } = renderLive();
    live.opened();

    live.interrupted();
    act(() => vi.advanceTimersByTime(PAUSED_NOTICE_DELAY_MS));
    expect(notice()).not.toBeNull();

    live.opened();
    expect(notice()).toBeNull();
  });

  it("unmountClosesStreamAndTimers", () => {
    // A logout unmounts the logged-in app: no stream, no retry and no notice timer may stay behind.
    const live = fakeLiveSource();
    const view = render(
      <LiveProvider source={live.source}>
        <PausedNotice stale={false} />
      </LiveProvider>,
    );
    live.interrupted();
    view.unmount();
    expect(live.close).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("refusedStreamUnmountClearsRetry", () => {
    const live = fakeLiveSource();
    const view = render(
      <LiveProvider source={live.source}>
        <PausedNotice stale={false} />
      </LiveProvider>,
    );
    live.stopped();
    expect(vi.getTimerCount()).toBe(1);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(live.source.open).toHaveBeenCalledOnce();
  });

  it("unmountedScreenUnsubscribesAndDropsItsPendingReload", () => {
    const live = fakeLiveSource();
    const onChange = vi.fn();
    const view = render(
      <LiveProvider source={live.source}>
        <Screen onChange={onChange} />
      </LiveProvider>,
    );
    live.groupChanged("g1");
    view.rerender(<LiveProvider source={live.source}>{null}</LiveProvider>);

    expect(vi.getTimerCount()).toBe(0);
    live.groupChanged("g1");
    act(() => vi.advanceTimersByTime(LIVE_COALESCE_WINDOW_MS));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("signalForOtherGroupIsIgnored", () => {
    const { live, onChange } = renderLive();

    live.groupChanged("other");
    afterWindow();

    expect(onChange).not.toHaveBeenCalled();
  });

  it("signalsWithinWindowCoalesce", () => {
    const { live, onChange } = renderLive();

    live.groupChanged("g1");
    act(() => vi.advanceTimersByTime(LIVE_COALESCE_WINDOW_MS - 1));
    live.groupChanged("g2");
    live.groupChanged("g1");
    expect(onChange).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));

    expect(onChange).toHaveBeenCalledOnce();
  });

  it("opensNoStreamWhileHidden", () => {
    setPageVisible(false);
    const { live } = renderLive();

    expect(live.source.open).not.toHaveBeenCalled();
  });
});
