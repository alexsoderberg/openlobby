import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  ApiProvider,
  type GroupSummary,
  type Lobby,
} from "../../api";
import { en } from "../../i18n/messages/en";
import { LIVE_COALESCE_WINDOW_MS, LiveProvider } from "../../live";
import { fakeApiClient } from "../../test/fakeApiClient";
import { fakeLiveSource, setPageVisible } from "../../test/fakeLiveSource";
import { Dashboard } from "./Dashboard";

const at = (day: number, hour: number) => new Date(2026, 10, day, hour);
// Wednesday 4 November 2026, 12:00. The week runs Monday 2 to Sunday 8 November.
const NOW = at(4, 12);

const crew: GroupSummary = { id: "g1", name: "Friday crew" };
const ranked: GroupSummary = { id: "g2", name: "Ranked grind" };

const lobby = (id: string, gameName: string, day: number): Lobby => ({
  id,
  gameName,
  gameGenre: null,
  maxPlayers: 5,
  startsAt: at(day, 18).toISOString(),
  endsAt: at(day, 20).toISOString(),
  createdByUserId: "u1",
  playerCount: 3,
  joinedByMe: false,
});
const catan = lobby("l1", "Catan", 5);
const chess = lobby("l2", "Chess", 6);

/** Each group's lobbies on the server, which a test changes before it sends the signal. */
function dashboardServer(first: Record<string, Lobby[]>) {
  let lobbiesOf = first;
  return {
    set: (next: Record<string, Lobby[]>) => (lobbiesOf = next),
    listUpcomingLobbies: vi.fn((groupId: string) =>
      Promise.resolve(structuredClone(lobbiesOf[groupId] ?? [])),
    ),
  };
}

function renderHome(server: ReturnType<typeof dashboardServer>) {
  const live = fakeLiveSource();
  render(
    <ApiProvider
      client={fakeApiClient({
        listUpcomingLobbies: server.listUpcomingLobbies,
      })}
    >
      <LiveProvider source={live.source}>
        <Dashboard
          groups={{ status: "loaded", groups: [crew, ranked] }}
          onRetryGroups={vi.fn()}
          onUnauthenticated={vi.fn()}
        />
      </LiveProvider>
    </ApiProvider>,
  );
  return live;
}

async function signal(
  live: ReturnType<typeof fakeLiveSource>,
  groupId: string,
) {
  live.groupChanged(groupId);
  await act(async () => vi.advanceTimersByTime(LIVE_COALESCE_WINDOW_MS));
}

const nextUp = () =>
  within(screen.getByRole("region", { name: en.dashboard.nextUpHeading }));
const block = (label: string) =>
  screen.queryByRole("link", { name: new RegExp(`^${label},`) });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
  setPageVisible(true);
});
afterEach(() => vi.useRealTimers());

describe("Home live updates", () => {
  it("nextUpAndThisWeekUpdate", async () => {
    const server = dashboardServer({ g1: [catan] });
    const live = renderHome(server);
    await screen.findByRole("link", { name: "Catan" });

    const sooner = lobby("l3", "Go", 4);
    server.set({
      g1: [catan],
      g2: [
        {
          ...sooner,
          endsAt: at(4, 16).toISOString(),
          startsAt: at(4, 14).toISOString(),
        },
      ],
    });
    await signal(live, "g2");

    expect(nextUp().getByRole("link", { name: "Go" })).toBeTruthy();
    expect(block("Go")).not.toBeNull();
    expect(block("Catan")).not.toBeNull();
    expect(nextUp().getByText(en.live.changed)).toBeTruthy();
  });

  it("endedOrMovedLobbyLeavesScreen", async () => {
    const server = dashboardServer({ g1: [catan, chess] });
    const live = renderHome(server);
    await screen.findByRole("link", { name: "Catan" });

    // Catan has ended, so the server no longer lists it; Chess moved to next week.
    vi.setSystemTime(at(5, 21));
    server.set({
      g1: [
        {
          ...chess,
          startsAt: at(10, 18).toISOString(),
          endsAt: at(10, 20).toISOString(),
        },
      ],
    });
    await signal(live, "g1");

    expect(block("Catan")).toBeNull();
    expect(block("Chess")).toBeNull();
    expect(nextUp().getByRole("link", { name: "Chess" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("runningOrderScrollKept", async () => {
    const server = dashboardServer({ g1: [catan] });
    const live = renderHome(server);
    await screen.findByRole("link", { name: "Catan" });
    const scroller = screen.getByRole("region", {
      name: en.runningOrder.scrollLabel,
    });
    scroller.scrollLeft = 320;

    server.set({ g1: [{ ...catan, playerCount: 4 }, chess] });
    await signal(live, "g1");

    expect(block("Chess")).not.toBeNull();
    expect(
      screen.getByRole("region", { name: en.runningOrder.scrollLabel }),
    ).toBe(scroller);
    expect(scroller.scrollLeft).toBe(320);
  });

  it("aSignalForAGroupNotShownLoadsNothing", async () => {
    const server = dashboardServer({ g1: [catan] });
    const live = renderHome(server);
    await screen.findByRole("link", { name: "Catan" });

    await signal(live, "other");

    expect(server.listUpcomingLobbies).toHaveBeenCalledTimes(2);
  });

  it("failedLiveReloadKeepsLobbiesAndShowsNotice", async () => {
    const server = dashboardServer({ g1: [catan] });
    const live = renderHome(server);
    await screen.findByRole("link", { name: "Catan" });

    server.listUpcomingLobbies.mockRejectedValueOnce(
      new ApiError(503, "service_unavailable"),
    );
    await signal(live, "g1");

    expect(block("Catan")).not.toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(en.live.paused)).toBeTruthy();
  });

  it("noticeClearsOnNextLoad", async () => {
    const server = dashboardServer({ g1: [catan] });
    const live = renderHome(server);
    await screen.findByRole("link", { name: "Catan" });
    server.listUpcomingLobbies.mockRejectedValueOnce(
      new ApiError(0, "service_unavailable"),
    );
    await signal(live, "g1");
    expect(screen.getByText(en.live.paused)).toBeTruthy();

    await signal(live, "g1");

    expect(screen.queryByText(en.live.paused)).toBeNull();
    expect(block("Catan")).not.toBeNull();
  });
});
