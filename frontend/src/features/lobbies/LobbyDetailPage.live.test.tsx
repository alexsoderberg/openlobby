import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, ApiProvider, type LobbyDetail } from "../../api";
import { en } from "../../i18n/messages/en";
import { LIVE_COALESCE_WINDOW_MS, LiveProvider } from "../../live";
import { fakeApiClient, testUser } from "../../test/fakeApiClient";
import { fakeLiveSource, setPageVisible } from "../../test/fakeLiveSource";
import { LobbyDetailPage } from "./LobbyDetailPage";

const HOUR_MS = 60 * 60 * 1000;

const lobby: LobbyDetail = {
  id: "l1",
  gameName: "Catan",
  gameGenre: null,
  maxPlayers: 3,
  startsAt: new Date(Date.now() + HOUR_MS).toISOString(),
  endsAt: new Date(Date.now() + 3 * HOUR_MS).toISOString(),
  createdByUserId: "u2",
  playerCount: 1,
  joinedByMe: false,
  players: [{ userId: "u2", displayName: "Kim Berg" }],
};

/** The server's answer for the lobby, which a test changes before it sends the signal. */
function lobbyServer() {
  let answer: () => Promise<LobbyDetail> = () =>
    Promise.resolve(structuredClone(lobby));
  return {
    set: (next: LobbyDetail) =>
      (answer = () => Promise.resolve(structuredClone(next))),
    gone: () =>
      (answer = () => Promise.reject(new ApiError(404, "lobby_not_found"))),
    getLobby: vi.fn(() => answer()),
  };
}

function renderPage(server: ReturnType<typeof lobbyServer>) {
  const live = fakeLiveSource();
  render(
    <ApiProvider client={fakeApiClient({ getLobby: server.getLobby })}>
      <LiveProvider source={live.source}>
        <LobbyDetailPage
          groupId="g1"
          lobbyId="l1"
          userId={testUser.userId}
          backHref="/groups/g1"
          onDeleted={vi.fn()}
          onUnauthenticated={vi.fn()}
        />
      </LiveProvider>
    </ApiProvider>,
  );
  return live;
}

async function signal(live: ReturnType<typeof fakeLiveSource>) {
  live.groupChanged("g1");
  await act(async () => vi.advanceTimersByTime(LIVE_COALESCE_WINDOW_MS));
}

const sam = { userId: "u3", displayName: "Sam Ek" };

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  setPageVisible(true);
});
afterEach(() => vi.useRealTimers());

describe("lobby page live updates", () => {
  it("playerListAndCountUpdate", async () => {
    const server = lobbyServer();
    const live = renderPage(server);
    await screen.findByText(en.lobbyPlayers(1, 3));

    server.set({ ...lobby, playerCount: 2, players: [...lobby.players, sam] });
    await signal(live);

    expect(screen.getByText(en.lobbyPlayers(2, 3))).toBeTruthy();
    expect(screen.getByText("Sam Ek")).toBeTruthy();
  });

  it("fullLobbyShowsNoFreeSpot", async () => {
    const server = lobbyServer();
    const live = renderPage(server);
    const join = await screen.findByRole("button", { name: en.lobbyJoin });
    join.focus();
    const full = {
      ...lobby,
      playerCount: 3,
      players: [...lobby.players, sam, { userId: "u4", displayName: "Ida" }],
    };

    server.set(full);
    await signal(live);

    // The same control stays, focused, marked unavailable, with the text beside it.
    const control = screen.getByRole("button", { name: en.lobbyJoin });
    expect(control).toBe(join);
    expect(document.activeElement).toBe(join);
    expect(control.getAttribute("aria-disabled")).toBe("true");
    expect(control.hasAttribute("disabled")).toBe(false);
    expect(screen.getByText(en.lobbyNoFreeSpot)).toBeTruthy();

    server.set({
      ...full,
      joinedByMe: true,
      players: [
        ...full.players.slice(0, 2),
        { userId: testUser.userId, displayName: "Maja Lind" },
      ],
    });
    await signal(live);
    expect(screen.getByRole("button", { name: en.lobbyLeave })).toBeTruthy();
    expect(screen.queryByText(en.lobbyNoFreeSpot)).toBeNull();
  });

  it("deletedLobbyShowsLobbyGone", async () => {
    const server = lobbyServer();
    const live = renderPage(server);
    await screen.findByRole("button", { name: en.lobbyJoin });

    server.gone();
    await signal(live);

    expect(screen.getByRole("heading", { name: en.lobbyGone })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      screen.queryByRole("heading", { name: en.lobbyNotFoundHeading }),
    ).toBeNull();
  });

  it("endedLobbyShowsNotFoundText", async () => {
    const server = lobbyServer();
    const live = renderPage(server);
    await screen.findByRole("button", { name: en.lobbyJoin });

    // Past the end time the server answers lobby_not_found too; the page knows the lobby ended.
    vi.setSystemTime(Date.parse(lobby.endsAt) + 1);
    server.gone();
    await signal(live);

    expect(
      screen.getByRole("heading", { name: en.lobbyNotFoundHeading }),
    ).toBeTruthy();
    expect(screen.getByText(en.lobbyNotFoundText)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: en.lobbyGone })).toBeNull();
  });

  it("failedLiveReloadKeepsLobbyAndShowsNotice", async () => {
    const server = lobbyServer();
    const live = renderPage(server);
    await screen.findByText(en.lobbyPlayers(1, 3));

    server.getLobby.mockRejectedValueOnce(
      new ApiError(503, "service_unavailable"),
    );
    await signal(live);

    expect(screen.getByText(en.lobbyPlayers(1, 3))).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(en.live.paused)).toBeTruthy();
  });
});
