import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { Profiler } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  ApiProvider,
  type ApiClient,
  type Group,
  type Lobby,
} from "../../api";
import { en } from "../../i18n/messages/en";
import {
  CHANGE_MARKER_DURATION_MS,
  LIVE_COALESCE_WINDOW_MS,
  LiveProvider,
} from "../../live";
import { cssRules } from "../../test/cssTokens";
import { fakeApiClient, testUser } from "../../test/fakeApiClient";
import { fakeLiveSource, setPageVisible } from "../../test/fakeLiveSource";
import { Lobbies } from "./Lobbies";

// Wednesday 4 November 2026, 12:00 local time. The week runs Monday 2 to Sunday 8 November.
const NOW = new Date(2026, 10, 4, 12, 0);
const local = (day: number, hour: number) =>
  new Date(2026, 10, day, hour).toISOString();

const members: Group["members"] = [
  { userId: testUser.userId, displayName: "Maja Lind", role: "admin" },
];

function lobby(overrides: Partial<Lobby> & Pick<Lobby, "id" | "gameName">) {
  return {
    gameGenre: null,
    maxPlayers: 4,
    startsAt: local(5, 18),
    endsAt: local(5, 20),
    createdByUserId: testUser.userId,
    playerCount: 1,
    joinedByMe: false,
    ...overrides,
  } satisfies Lobby;
}

const catan = lobby({ id: "l1", gameName: "Catan" });
const chess = lobby({
  id: "l2",
  gameName: "Chess",
  startsAt: local(6, 18),
  endsAt: local(6, 20),
});

/** The server's list, which a test changes before it sends the signal. A fresh copy per request, as JSON gives. */
function upcomingServer(first: Lobby[]) {
  let lobbies = first;
  return {
    set: (next: Lobby[]) => (lobbies = next),
    listUpcomingLobbies: vi.fn(() => Promise.resolve(structuredClone(lobbies))),
  };
}

function renderLobbies(
  server: ReturnType<typeof upcomingServer>,
  overrides: Partial<ApiClient> = {},
) {
  const live = fakeLiveSource();
  const onRender = vi.fn();
  const client = fakeApiClient({
    listUpcomingLobbies: server.listUpcomingLobbies,
    listGroupGames: vi.fn(() =>
      Promise.resolve([
        { id: "g-catan", name: "Catan", defaultMaxPlayers: 4, genre: null },
      ]),
    ),
    ...overrides,
  });
  render(
    <ApiProvider client={client}>
      <LiveProvider source={live.source}>
        <Profiler id="lobbies" onRender={onRender}>
          <Lobbies
            groupId="g1"
            groupName="Friday crew"
            members={members}
            renderHeader={({ createButton }) => <header>{createButton}</header>}
            onUnauthenticated={vi.fn()}
          />
        </Profiler>
      </LiveProvider>
    </ApiProvider>,
  );
  return { live, onRender, client };
}

/** A signal for the group, then the coalescing window and the reload it starts. */
async function signal(live: ReturnType<typeof fakeLiveSource>, groupId = "g1") {
  live.groupChanged(groupId);
  await act(async () => vi.advanceTimersByTime(LIVE_COALESCE_WINDOW_MS));
}

const link = (name: string) => screen.getByRole("link", { name });
const rowOf = (name: string) => link(name).closest("li")!;
const marker = (row: HTMLElement) => within(row).queryByText(en.live.changed);
const blockOf = (label: string) =>
  screen.getByRole("link", { name: new RegExp(`^${label},`) }).closest("li")!;
const calendarButton = () =>
  screen.getByRole("button", { name: en.lobbyViewCalendar });
const scroller = () =>
  screen.getByRole("region", { name: en.runningOrder.scrollLabel });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
  setPageVisible(true);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Lobbies live updates", () => {
  it("lineUpAndCalendarUpdate", async () => {
    const server = upcomingServer([catan]);
    const { live } = renderLobbies(server);
    await screen.findByRole("link", { name: "Catan" });

    server.set([{ ...catan, playerCount: 3 }, chess]);
    await signal(live);

    expect(within(rowOf("Catan")).getByText("3/4")).toBeTruthy();
    expect(link("Chess")).toBeTruthy();
    fireEvent.click(calendarButton());
    server.set([catan]);
    await signal(live);
    expect(screen.queryByRole("link", { name: /^Chess,/ })).toBeNull();
    expect(blockOf("Catan")).toBeTruthy();
  });

  it("createFrameTextAndViewKept", async () => {
    const server = upcomingServer([catan]);
    const { live, client } = renderLobbies(server);
    await screen.findByRole("link", { name: "Catan" });
    fireEvent.click(calendarButton());
    fireEvent.click(screen.getByRole("button", { name: en.calendarNextWeek }));
    const week = screen.getByRole("heading", { level: 3, name: /Week/i });
    const weekText = week.textContent;
    fireEvent.click(
      screen.getAllByRole("button", { name: en.lobbyCreateButton })[0],
    );
    const start = await screen.findByLabelText<HTMLInputElement>(
      en.lobbyStartLabel,
    );
    fireEvent.change(start, { target: { value: "18:00" } });

    server.set([{ ...catan, playerCount: 2 }]);
    await signal(live);

    expect(client.listUpcomingLobbies).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText<HTMLInputElement>(en.lobbyStartLabel)).toBe(
      start,
    );
    expect(start.value).toBe("18:00");
    expect(calendarButton().getAttribute("aria-pressed")).toBe("true");
    expect(week.textContent).toBe(weekText);
  });

  it("severalChangesShowEachLobbyOnce", async () => {
    const server = upcomingServer([catan]);
    const { live } = renderLobbies(server);
    await screen.findByRole("link", { name: "Catan" });

    server.set([catan, chess]);
    live.groupChanged("g1");
    live.groupChanged("g1");
    await signal(live);
    await signal(live);

    expect(screen.getAllByRole("link", { name: "Catan" })).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: "Chess" })).toHaveLength(1);
  });

  it("unchangedLobbiesNotRerendered", async () => {
    // The running order: same node, same scroll, no render at all.
    const server = upcomingServer([catan, chess]);
    const { live, onRender, client } = renderLobbies(server);
    await screen.findByRole("link", { name: "Catan" });
    fireEvent.click(calendarButton());
    const view = scroller();
    view.scrollLeft = 240;
    onRender.mockClear();

    await signal(live);

    expect(client.listUpcomingLobbies).toHaveBeenCalledTimes(2);
    expect(onRender).not.toHaveBeenCalled();
    expect(scroller()).toBe(view);
    expect(view.scrollLeft).toBe(240);
  });

  // The Line-up's counterpart of ADR 0019's `unchangedFeedNotRerendered`: the Group feed does not exist yet (F-036).
  it("unchangedLineUpNotRerendered", async () => {
    const server = upcomingServer([catan, chess]);
    const { live, onRender } = renderLobbies(server);
    await screen.findByRole("link", { name: "Catan" });
    const row = rowOf("Catan");
    onRender.mockClear();

    await signal(live);

    expect(onRender).not.toHaveBeenCalled();
    expect(rowOf("Catan")).toBe(row);
    expect(marker(row)).toBeNull();
  });

  it("changeMarkerOnChangedRowOnly", async () => {
    const server = upcomingServer([catan, chess]);
    const { live } = renderLobbies(server);
    await screen.findByRole("link", { name: "Catan" });

    server.set([catan, { ...chess, playerCount: 2 }]);
    await signal(live);

    expect(marker(rowOf("Chess"))).not.toBeNull();
    expect(marker(rowOf("Catan"))).toBeNull();
    fireEvent.click(calendarButton());
    server.set([
      { ...catan, playerCount: 2 },
      { ...chess, playerCount: 2 },
    ]);
    await signal(live);
    expect(blockOf("Catan").dataset.changed).toBe("true");
    expect(blockOf("Chess").dataset.changed).toBeUndefined();
  });

  it("firstLoadHasNoMarker", async () => {
    renderLobbies(upcomingServer([catan, chess]));
    await screen.findByRole("link", { name: "Catan" });

    expect(screen.queryByText(en.live.changed)).toBeNull();
    fireEvent.click(calendarButton());
    expect(blockOf("Catan").dataset.changed).toBeUndefined();
  });

  it("markerEndsAfterDuration", async () => {
    const server = upcomingServer([catan]);
    const { live } = renderLobbies(server);
    await screen.findByRole("link", { name: "Catan" });
    server.set([{ ...catan, playerCount: 2 }]);
    await signal(live);

    act(() => vi.advanceTimersByTime(CHANGE_MARKER_DURATION_MS - 1));
    expect(marker(rowOf("Catan"))).not.toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(marker(rowOf("Catan"))).toBeNull();
  });

  // A style-contract check: jsdom applies no media query, so this checks the two halves: the marker's only motion is a CSS opacity
  // transition, which the reduced motion rule turns off, and its start and end come from a JavaScript timer.
  it("reducedMotionSameEndTime", async () => {
    const markerRules = cssRules.filter((rule) =>
      rule.selector.includes("[data-changed]"),
    );
    expect(markerRules.length).toBeGreaterThan(0);
    const fades = cssRules.filter(
      (rule) =>
        rule.selector.includes(".lobby-row::before") &&
        /transition: opacity/.test(rule.body),
    );
    expect(fades).toHaveLength(1);
    const reduced = cssRules.find(
      (rule) =>
        rule.scopes.includes("@media (prefers-reduced-motion: reduce)") &&
        rule.selector.includes("*::before"),
    );
    expect(reduced?.body).toMatch(/transition: none !important/);
    expect(reduced?.body).toMatch(/animation: none !important/);

    const server = upcomingServer([catan]);
    const { live } = renderLobbies(server);
    await screen.findByRole("link", { name: "Catan" });
    server.set([{ ...catan, playerCount: 2 }]);
    await signal(live);
    expect(marker(rowOf("Catan"))).not.toBeNull();
    act(() => vi.advanceTimersByTime(CHANGE_MARKER_DURATION_MS));
    expect(marker(rowOf("Catan"))).toBeNull();
  });

  it("insertAtFrontMarksOnlyTheNewRow", async () => {
    const server = upcomingServer([catan, chess]);
    const { live } = renderLobbies(server);
    await screen.findByRole("link", { name: "Catan" });
    const catanRow = rowOf("Catan");

    const sooner = lobby({
      id: "l0",
      gameName: "Go",
      startsAt: local(5, 14),
      endsAt: local(5, 16),
    });
    server.set([sooner, catan, chess]);
    await signal(live);

    expect(marker(rowOf("Go"))).not.toBeNull();
    expect(marker(rowOf("Catan"))).toBeNull();
    expect(marker(rowOf("Chess"))).toBeNull();
    expect(rowOf("Catan")).toBe(catanRow);
    server.set([catan, chess]);
    await signal(live);
    expect(screen.queryByRole("link", { name: "Go" })).toBeNull();
    expect(marker(rowOf("Chess"))).toBeNull();
  });

  it("ownChangeShowsChangeMarker", async () => {
    // The viewer creates a lobby; the reload after the save marks it (ADR 0019 Amendment point 11).
    const server = upcomingServer([catan]);
    renderLobbies(server, {
      createLobby: vi.fn(() => {
        server.set([catan, chess]);
        return Promise.resolve(chess);
      }),
    });
    await screen.findByRole("link", { name: "Catan" });
    fireEvent.click(screen.getByRole("button", { name: en.lobbyCreateButton }));
    const set = async (label: string, value: string) =>
      fireEvent.change(await screen.findByLabelText(label), {
        target: { value },
      });
    await set(en.lobbyGameLabel, "g-catan");
    await set(en.lobbyStartLabel, "18:00");
    await set(en.lobbyEndLabel, "20:00");
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: en.lobbyCreateSubmit,
      }),
    );

    await waitFor(() => expect(link("Chess")).toBeTruthy());
    expect(marker(rowOf("Chess"))).not.toBeNull();
  });

  it("aSignalForAnotherGroupLoadsNothing", async () => {
    const server = upcomingServer([catan]);
    const { live, client } = renderLobbies(server);
    await screen.findByRole("link", { name: "Catan" });

    await signal(live, "other");

    expect(client.listUpcomingLobbies).toHaveBeenCalledOnce();
  });

  it("failedLiveReloadKeepsLineUpAndShowsNotice", async () => {
    const server = upcomingServer([catan, chess]);
    const { live } = renderLobbies(server);
    await screen.findByRole("link", { name: "Catan" });

    server.listUpcomingLobbies.mockRejectedValueOnce(
      new ApiError(503, "service_unavailable"),
    );
    await signal(live);

    expect(link("Catan")).toBeTruthy();
    expect(link("Chess")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(en.live.paused)).toBeTruthy();
    fireEvent.click(calendarButton());
    expect(blockOf("Catan")).toBeTruthy();
    expect(screen.getByText(en.live.paused)).toBeTruthy();
  });
});
