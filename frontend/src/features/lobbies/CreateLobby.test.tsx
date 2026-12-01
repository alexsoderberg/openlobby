import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, ApiProvider, type ApiClient } from "../../api";
import { en } from "../../i18n/messages/en";
import { chooseOption, optionNames } from "../../test/chooseOption";
import { fakeApiClient } from "../../test/fakeApiClient";
import { expectGameLogoBeforeName } from "../../test/gameLogoBeforeName";
import { CreateLobby } from "./CreateLobby";

// Wednesday 4 November 2026, 12:00 local time.
const NOW = new Date(2026, 10, 4, 12, 0);
const games = [
  { id: "g-chess", name: "Chess", defaultMaxPlayers: null, genre: null },
  {
    id: "g-catan",
    name: "Catan",
    defaultMaxPlayers: 4,
    genre: null,
    logoVersion: "v1",
  },
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

function renderForm(overrides: Partial<ApiClient> = {}) {
  const client = fakeApiClient({
    listGroupGames: vi.fn(() => Promise.resolve(games)),
    createLobby: vi.fn(() =>
      Promise.resolve({
        id: "new",
        gameName: "Catan",
        gameGenre: null,
        maxPlayers: 4,
        startsAt: "",
        endsAt: "",
        createdByUserId: "u1",
        playerCount: 1,
        joinedByMe: true,
      }),
    ),
    ...overrides,
  });
  const onCreated = vi.fn();
  render(
    <ApiProvider client={client}>
      <CreateLobby
        groupId="g1"
        onCreated={onCreated}
        onCancel={vi.fn()}
        onUnauthenticated={vi.fn()}
      />
    </ApiProvider>,
  );
  return { client, onCreated };
}

const field = (label: string) =>
  screen.findByLabelText<HTMLInputElement & HTMLSelectElement>(label);
const set = (element: HTMLElement, value: string) =>
  fireEvent.change(element, { target: { value } });
const submit = () =>
  fireEvent.click(screen.getByRole("button", { name: en.lobbyCreateSubmit }));

/** Fills the form for tomorrow, 18:00 to 20:00, with a listed game. */
async function fillValid(times: { start?: string; end?: string } = {}) {
  await chooseOption(await field(en.lobbyGameLabel), "Catan");
  set(await field(en.lobbyDateLabel), "2026-11-05");
  set(await field(en.lobbyStartLabel), times.start ?? "18:00");
  set(await field(en.lobbyEndLabel), times.end ?? "20:00");
}

describe("game choice", () => {
  it("lists the group's games in the server's order with Other last", async () => {
    renderForm();

    const select = await field(en.lobbyGameLabel);
    expect(await optionNames(select)).toEqual([
      en.lobbyGameNone,
      "Chess",
      "Catan",
      "Other",
    ]);
  });

  it("shows each game's logo or monogram before its name, and none for no game or Other", async () => {
    renderForm();
    const select = await field(en.lobbyGameLabel);
    fireEvent.keyDown(select, { key: "Enter" });

    const option = (name: string) => screen.getByRole("option", { name });
    const logoBefore = (name: string) =>
      expectGameLogoBeforeName(option(name), name);
    expect(logoBefore("Chess").getAttribute("data-shows")).toBe("monogram");
    expect(logoBefore("Catan").getAttribute("data-shows")).toBe("logo");
    expect(logoBefore("Catan").getAttribute("aria-hidden")).toBe("true");
    for (const name of [en.lobbyGameNone, "Other"])
      expect(option(name).querySelector('[data-slot="game-logo"]')).toBeNull();
  });

  it("shows the chosen game's logo in the closed field, named by the game only", async () => {
    renderForm();
    const select = await field(en.lobbyGameLabel);

    await chooseOption(select, "Catan");
    expect(
      expectGameLogoBeforeName(select, "Catan").getAttribute("data-shows"),
    ).toBe("logo");
    // The logo is an image with no text, so the field reads the game name only.
    expect(select.querySelector("img")?.getAttribute("alt")).toBe("");
    expect(select.textContent).toBe("Catan");
  });

  it("fills max players from the game and replaces it when the game changes", async () => {
    renderForm();
    const select = await field(en.lobbyGameLabel);
    const max = await field(en.lobbyMaxPlayersLabel);

    await chooseOption(select, "Catan");
    expect((await field(en.lobbyMaxPlayersLabel)).value).toBe("4");
    set(await field(en.lobbyMaxPlayersLabel), "6");
    await chooseOption(select, "Chess");
    expect((await field(en.lobbyMaxPlayersLabel)).value).toBe("");
    expect(max.isConnected).toBe(false);
  });

  it("asks for a name only when Other is chosen", async () => {
    renderForm();
    expect(screen.queryByLabelText(en.lobbyCustomGameLabel)).toBeNull();

    await chooseOption(await field(en.lobbyGameLabel), "Other");

    expect(await field(en.lobbyCustomGameLabel)).toBeTruthy();
    expect((await field(en.lobbyMaxPlayersLabel)).value).toBe("");
  });

  it("shows the error with a retry when the games cannot be loaded", async () => {
    const listGroupGames = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(503, "service_unavailable"))
      .mockResolvedValue(games);
    renderForm({ listGroupGames });

    expect((await screen.findByRole("alert")).textContent).toContain(
      en.errors.service_unavailable,
    );
    fireEvent.click(screen.getByRole("button", { name: en.tryAgain }));
    expect(await field(en.lobbyGameLabel)).toBeTruthy();
  });
});

describe("saving a lobby", () => {
  it("sends the game, max players and local times, and hands over", async () => {
    const { client, onCreated } = renderForm();
    await fillValid();

    submit();

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(client.createLobby).toHaveBeenCalledWith("g1", {
      gameId: "g-catan",
      maxPlayers: 4,
      startsAt: new Date(2026, 10, 5, 18).toISOString(),
      endsAt: new Date(2026, 10, 5, 20).toISOString(),
    });
  });

  it("sends a free-text game with the unlimited max as null", async () => {
    const { client } = renderForm();
    await fillValid();
    await chooseOption(await field(en.lobbyGameLabel), "Other");
    set(await field(en.lobbyCustomGameLabel), "  Dominion ");

    submit();

    await waitFor(() => expect(client.createLobby).toHaveBeenCalled());
    expect(client.createLobby).toHaveBeenCalledWith(
      "g1",
      expect.objectContaining({ customGameName: "Dominion", maxPlayers: null }),
    );
    expect(vi.mocked(client.createLobby).mock.calls[0][1]).not.toHaveProperty(
      "gameId",
    );
  });

  it("creates an open lobby with no game when none is chosen", async () => {
    const { client, onCreated } = renderForm();
    await fillValid();
    await chooseOption(await field(en.lobbyGameLabel), en.lobbyGameNone);

    submit();

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(client.createLobby).toHaveBeenCalledWith("g1", {
      maxPlayers: null,
      startsAt: new Date(2026, 10, 5, 18).toISOString(),
      endsAt: new Date(2026, 10, 5, 20).toISOString(),
    });
  });

  it("reads an end clock time before the start as the next day", async () => {
    const { client } = renderForm();
    await fillValid({ start: "22:00", end: "02:00" });

    submit();

    await waitFor(() => expect(client.createLobby).toHaveBeenCalled());
    expect(client.createLobby).toHaveBeenCalledWith(
      "g1",
      expect.objectContaining({
        startsAt: new Date(2026, 10, 5, 22).toISOString(),
        endsAt: new Date(2026, 10, 6, 2).toISOString(),
      }),
    );
  });
});

describe("local checks", () => {
  async function expectDenied(message: string, focused: string) {
    submit();
    expect((await screen.findByRole("alert")).textContent).toBe(message);
    expect(document.activeElement).toBe(await field(focused));
  }

  it("denies a start that has passed", async () => {
    const { client } = renderForm();
    await fillValid();
    set(await field(en.lobbyDateLabel), "2026-11-04");
    set(await field(en.lobbyStartLabel), "09:00");

    await expectDenied(en.errors.lobby_in_past, en.lobbyDateLabel);
    expect(client.createLobby).not.toHaveBeenCalled();
  });

  it("denies an end equal to the start", async () => {
    const { client } = renderForm();
    await fillValid({ start: "18:00", end: "18:00" });

    await expectDenied(en.errors.lobby_end_not_after_start, en.lobbyDateLabel);
    expect(client.createLobby).not.toHaveBeenCalled();
  });

  it("denies a missing time", async () => {
    renderForm();
    await fillValid({ end: "" });

    await expectDenied(en.lobbyTimeMissing, en.lobbyDateLabel);
  });

  it.each(["", "x".repeat(51)])(
    "denies Other with the name %j",
    async (name) => {
      const { client } = renderForm();
      await fillValid();
      await chooseOption(await field(en.lobbyGameLabel), "Other");
      set(await field(en.lobbyCustomGameLabel), name);

      await expectDenied(en.errors.invalid_game, en.lobbyCustomGameLabel);
      expect(client.createLobby).not.toHaveBeenCalled();
    },
  );

  it("denies a max players that is not a whole number from 1", async () => {
    const { client } = renderForm();
    await fillValid();
    set(await field(en.lobbyMaxPlayersLabel), "0");

    await expectDenied(en.errors.invalid_capacity, en.lobbyMaxPlayersLabel);
    expect(client.createLobby).not.toHaveBeenCalled();
  });
});

describe("server errors", () => {
  it.each([
    ["lobby_too_long", en.lobbyDateLabel],
    ["lobby_in_past", en.lobbyDateLabel],
    ["lobby_end_not_after_start", en.lobbyDateLabel],
    ["invalid_game", en.lobbyGameLabel],
    ["invalid_capacity", en.lobbyMaxPlayersLabel],
    ["group_not_found", en.lobbyDateLabel],
  ] as const)("shows %s and keeps the input", async (code, focused) => {
    const { onCreated } = renderForm({
      createLobby: vi.fn(() => Promise.reject(new ApiError(400, code))),
    });
    await fillValid();

    submit();

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(en.errors[code]);
    expect(document.activeElement).toBe(await field(focused));
    expect((await field(en.lobbyStartLabel)).value).toBe("18:00");
    expect(onCreated).not.toHaveBeenCalled();
  });
});

describe("opening", () => {
  it("focuses the game field", async () => {
    renderForm();

    const game = await field(en.lobbyGameLabel);
    expect(document.activeElement).toBe(game);
  });
});

describe("date and time pickers", () => {
  const timeLabels = [en.lobbyDateLabel, en.lobbyStartLabel, en.lobbyEndLabel];
  afterEach(() => {
    delete (HTMLInputElement.prototype as Partial<HTMLInputElement>).showPicker;
  });

  it.each(timeLabels)(
    "opens the picker on a click anywhere in %s",
    async (label) => {
      const showPicker = vi.fn();
      HTMLInputElement.prototype.showPicker = showPicker;
      renderForm();

      fireEvent.click(await field(label));
      expect(showPicker).toHaveBeenCalledOnce();
    },
  );

  it("keeps the field usable when the browser refuses to open the picker", async () => {
    HTMLInputElement.prototype.showPicker = () => {
      throw new DOMException("Not allowed", "NotAllowedError");
    };
    const { client } = renderForm();

    fireEvent.click(await field(en.lobbyDateLabel));
    await fillValid();
    submit();
    await waitFor(() => expect(client.createLobby).toHaveBeenCalledOnce());
  });
});
