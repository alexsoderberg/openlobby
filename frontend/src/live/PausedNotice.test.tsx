import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { en } from "../i18n/messages/en";
import { fakeLiveSource, setPageVisible } from "../test/fakeLiveSource";
import { LiveProvider } from "./LiveProvider";
import { PausedNotice } from "./PausedNotice";

function renderNotice(stale: boolean) {
  setPageVisible(true);
  const live = fakeLiveSource();
  render(
    <LiveProvider source={live.source}>
      <PausedNotice stale={stale} />
    </LiveProvider>,
  );
  live.opened();
}

describe("PausedNotice", () => {
  it("showsTextWhenStale", () => {
    renderNotice(true);
    expect(screen.getByRole("status").textContent).toBe(en.live.paused);
  });

  it("emptyWhenLiveAndNotStale", () => {
    renderNotice(false);
    expect(screen.getByRole("status").textContent).toBe("");
  });
});
