import { describe, expect, it, vi } from "vitest";
import {
  ApiError,
  gameImageUrl,
  groupPictureUrl,
  itemIconUrl,
  type ApiClient,
} from "./client";
import { createHttpApiClient } from "./httpApiClient";

const BASE_URL = "http://gateway.test";
const errorBody = (code: string) => ({ error: { code, requestId: "r1" } });
const networkFailure = async (): Promise<Response> => {
  throw new TypeError("Failed to fetch");
};

const failingCalls: Array<[string, (api: ApiClient) => Promise<unknown>]> = [
  ["createGroup", (api) => api.createGroup("Friday crew")],
  ["listGroupOverviews", (api) => api.listGroupOverviews()],
  ["getGroup", (api) => api.getGroup("g1")],
  ["listInviteLinks", (api) => api.listInviteLinks("g1")],
  ["createInviteLink", (api) => api.createInviteLink("g1", 10)],
  ["revokeInviteLink", (api) => api.revokeInviteLink("g1", "l1")],
  ["getInvite", (api) => api.getInvite("t1")],
  ["joinInvite", (api) => api.joinInvite("t1")],
  ["listGames", (api) => api.listGames()],
  [
    "createGame",
    (api) =>
      api.createGame({ name: "Catan", defaultMaxPlayers: 4, genre: null }),
  ],
  [
    "replaceGame",
    (api) =>
      api.replaceGame("g1", {
        name: "Catan",
        defaultMaxPlayers: null,
        genre: null,
      }),
  ],
  ["deleteGame", (api) => api.deleteGame("g1")],
  ["setGameImage", (api) => api.setGameImage("g1", "logo", new Blob(["x"]))],
  ["removeGameImage", (api) => api.removeGameImage("g1", "logo")],
  ["setGroupPicture", (api) => api.setGroupPicture("g1", new Blob(["x"]))],
  ["removeGroupPicture", (api) => api.removeGroupPicture("g1")],
  ["listGroupGames", (api) => api.listGroupGames("g1")],
  ["listUpcomingLobbies", (api) => api.listUpcomingLobbies("g1")],
  ["getLobby", (api) => api.getLobby("g1", "l1")],
  [
    "createLobby",
    (api) =>
      api.createLobby("g1", {
        startsAt: "2026-11-05T18:00:00Z",
        endsAt: "2026-11-05T20:00:00Z",
        customGameName: "Chess",
      }),
  ],
  ["deleteLobby", (api) => api.deleteLobby("g1", "l1")],
  ["joinLobby", (api) => api.joinLobby("g1", "l1")],
  ["setLobbyGame", (api) => api.setLobbyGame("g1", "l1", "game1")],
  ["setLobbyMode", (api) => api.setLobbyMode("g1", "l1", "m1", null)],
  ["setLobbyActivity", (api) => api.setLobbyActivity("g1", "l1", "a1")],
  ["clearLobbyActivity", (api) => api.clearLobbyActivity("g1", "l1")],
  ["leaveLobby", (api) => api.leaveLobby("g1", "l1")],
  ["leaveGroup", (api) => api.leaveGroup("g1")],
  ["makeGroupAdmin", (api) => api.makeGroupAdmin("g1", "u1")],
  ["getPreferredGameRoles", (api) => api.getPreferredGameRoles()],
  ["replacePreferredGameRoles", (api) => api.replacePreferredGameRoles(["r1"])],
  ["listGameItems", (api) => api.listGameItems("g1")],
  ["addDropItem", (api) => api.addDropItem("g1", "a1", 19019)],
  ["removeDropItem", (api) => api.removeDropItem("g1", "a1", 19019)],
  ["getGoals", (api) => api.getGoals()],
  ["addGoal", (api) => api.addGoal("g1", 19019)],
  ["removeGoal", (api) => api.removeGoal("g1", 19019)],
];

describe("createHttpApiClient", () => {
  it("returns the logged-in user from the body", async () => {
    const user = { userId: "u1", displayName: "Maja", isSystemAdmin: false };
    const fetchImpl = vi.fn(async () => Response.json(user));

    await expect(
      createHttpApiClient(fetchImpl, BASE_URL).getCurrentUser(),
    ).resolves.toEqual(user);
  });

  it("returns the group list from the body", async () => {
    const groups = [{ id: "g1", name: "Friday crew" }];
    const fetchImpl = vi.fn(async () => Response.json(groups));

    await expect(
      createHttpApiClient(fetchImpl, BASE_URL).listGroups(),
    ).resolves.toEqual(groups);
  });

  it("gets the Group overviews from their own route", async () => {
    const overviews = [
      {
        id: "g1",
        name: "Friday crew",
        memberCount: 1,
        members: [{ userId: "u1", displayName: "Maja" }],
        nextLobby: null,
      },
    ];
    const sent: Request[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      sent.push(new Request(input));
      return Response.json(overviews);
    });

    await expect(
      createHttpApiClient(fetchImpl, BASE_URL).listGroupOverviews(),
    ).resolves.toEqual(overviews);
    expect(sent[0].url).toBe(`${BASE_URL}/api/group-overviews`);
  });

  it("posts the logout and resolves on 204", async () => {
    const sent: Request[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      sent.push(new Request(input));
      return new Response(null, { status: 204 });
    });

    await expect(
      createHttpApiClient(fetchImpl, BASE_URL).logout(),
    ).resolves.toBeUndefined();
    expect(sent[0]).toMatchObject({ method: "POST" });
  });

  it("puts the image bytes unchanged with their own type and returns the game", async () => {
    const game = { id: "g1", name: "Catan", logoVersion: "a".repeat(64) };
    const image = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47])],
      "logo.png",
      {
        type: "image/png",
      },
    );
    const sent: Request[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      sent.push(new Request(input));
      return Response.json(game);
    });

    await expect(
      createHttpApiClient(fetchImpl, BASE_URL).setGameImage(
        "g1",
        "logo",
        image,
      ),
    ).resolves.toEqual(game);
    expect(sent[0]).toMatchObject({ method: "PUT" });
    expect(new URL(sent[0].url).pathname).toBe("/api/games/g1/images/logo");
    expect(sent[0].headers.get("Content-Type")).toBe("image/png");
    expect(new Uint8Array(await sent[0].arrayBuffer())).toEqual(
      new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    );
  });

  it("deletes a game image and resolves on 204", async () => {
    const sent: Request[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      sent.push(new Request(input));
      return new Response(null, { status: 204 });
    });

    await expect(
      createHttpApiClient(fetchImpl, BASE_URL).removeGameImage("g1", "logo"),
    ).resolves.toBeUndefined();
    expect(sent[0]).toMatchObject({ method: "DELETE" });
    expect(new URL(sent[0].url).pathname).toBe("/api/games/g1/images/logo");
  });

  it("reads, adds to and removes from a drop list at their own addresses", async () => {
    const sent: Request[] = [];
    const item = { itemId: 19019, name: "Thunderfury", status: "known" };
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      sent.push(new Request(input));
      if (sent.length === 1)
        return Response.json({ items: [], nameSearchComplete: true });
      return sent.length === 2
        ? Response.json(item, { status: 201 })
        : new Response(null, { status: 204 });
    });
    const api = createHttpApiClient(fetchImpl, BASE_URL);

    await expect(
      api.listGameItems("g1", { activityId: "a1" }),
    ).resolves.toEqual({ items: [], nameSearchComplete: true });
    await expect(api.addDropItem("g1", "a1", 19019)).resolves.toEqual(item);
    await expect(
      api.removeDropItem("g1", "a1", 19019),
    ).resolves.toBeUndefined();

    const urls = sent.map((request) => new URL(request.url));
    expect(urls[0].pathname + urls[0].search).toBe(
      "/api/games/g1/items?activityId=a1",
    );
    expect(sent.slice(1).map((request) => request.method)).toEqual([
      "PUT",
      "DELETE",
    ]);
    expect(urls[1].pathname).toBe("/api/games/g1/activities/a1/items/19019");
    expect(urls[2].pathname).toBe("/api/games/g1/activities/a1/items/19019");
  });

  it("reads the goals and adds and removes one at the caller's own address", async () => {
    const sent: Request[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      sent.push(new Request(input));
      return sent.length === 1
        ? Response.json({ games: [] })
        : new Response(null, { status: 204 });
    });
    const api = createHttpApiClient(fetchImpl, BASE_URL);

    await expect(api.getGoals()).resolves.toEqual([]);
    await expect(api.addGoal("g1", 19019)).resolves.toBeUndefined();
    await expect(api.removeGoal("g1", 19019)).resolves.toBeUndefined();

    expect(sent.map((request) => request.method)).toEqual([
      "GET",
      "PUT",
      "DELETE",
    ]);
    expect(sent.map((request) => new URL(request.url).pathname)).toEqual([
      "/api/users/me/goals",
      "/api/users/me/games/g1/goals/19019",
      "/api/users/me/games/g1/goals/19019",
    ]);
  });

  it("builds the item icon URL on our own origin", () => {
    expect(itemIconUrl(19019)).toBe("/api/items/19019/icon");
  });

  it("builds the group picture URL with its version", () => {
    expect(groupPictureUrl("g1", "abc")).toBe("/api/groups/g1/picture?v=abc");
  });

  it("puts the group picture's raw bytes with their type, and deletes it, at the picture's address", async () => {
    const sent: Request[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      sent.push(new Request(input));
      return new Response(null, { status: 204 });
    });
    const api = createHttpApiClient(fetchImpl, BASE_URL);
    const image = new File([new Uint8Array([0xff, 0xd8])], "crew.jpg", {
      type: "image/jpeg",
    });

    await expect(api.setGroupPicture("g1", image)).resolves.toBeUndefined();
    await expect(api.removeGroupPicture("g1")).resolves.toBeUndefined();

    expect(sent.map((request) => request.method)).toEqual(["PUT", "DELETE"]);
    expect(sent.map((request) => new URL(request.url).pathname)).toEqual([
      "/api/groups/g1/picture",
      "/api/groups/g1/picture",
    ]);
    expect(sent[0].headers.get("Content-Type")).toBe("image/jpeg");
    expect(new Uint8Array(await sent[0].arrayBuffer())).toEqual(
      new Uint8Array([0xff, 0xd8]),
    );
  });

  it("builds the game image URL with its version", () => {
    expect(gameImageUrl("g1", "logo", "abc")).toBe(
      "/api/games/g1/images/logo?v=abc",
    );
  });

  it("posts the name to create a group and returns the created group", async () => {
    const created = { id: "g1", name: "Friday crew" };
    const sent: Request[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      sent.push(new Request(input));
      return Response.json(created, { status: 201 });
    });

    await expect(
      createHttpApiClient(fetchImpl, BASE_URL).createGroup("Friday crew"),
    ).resolves.toEqual(created);
    expect(sent[0]).toMatchObject({ method: "POST" });
    expect(new URL(sent[0].url).pathname).toBe("/api/groups");
    await expect(sent[0].json()).resolves.toEqual({ name: "Friday crew" });
  });

  it("maps a 400 from createGroup to invalid_group_name", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json(errorBody("invalid_group_name"), { status: 400 }),
    );

    const failure = await createHttpApiClient(fetchImpl, BASE_URL)
      .createGroup("")
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({
      status: 400,
      code: "invalid_group_name",
    });
  });

  it("returns the group with its members from the body", async () => {
    const group = {
      id: "g1",
      name: "Friday crew",
      members: [{ userId: "u1", displayName: "Maja", role: "admin" }],
    };
    const sent: Request[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      sent.push(new Request(input));
      return Response.json(group);
    });

    await expect(
      createHttpApiClient(fetchImpl, BASE_URL).getGroup("g1"),
    ).resolves.toEqual(group);
    expect(new URL(sent[0].url).pathname).toBe("/api/groups/g1");
  });

  it("posts the chosen max uses and returns the created link", async () => {
    const link = {
      id: "l1",
      token: "t1",
      createdByUserId: "u1",
      expiresAt: "2026-11-03T20:00:00Z",
      useCount: 0,
      maxUses: 3,
    };
    const sent: Request[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      sent.push(new Request(input));
      return Response.json(link, { status: 201 });
    });

    await expect(
      createHttpApiClient(fetchImpl, BASE_URL).createInviteLink("g1", 3),
    ).resolves.toEqual(link);
    expect(sent[0]).toMatchObject({ method: "POST" });
    expect(new URL(sent[0].url).pathname).toBe("/api/groups/g1/invite-links");
    await expect(sent[0].json()).resolves.toEqual({ maxUses: 3 });
  });

  it("puts the whole game to its own address and deletes it", async () => {
    const sent: Request[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      sent.push(new Request(input));
      return sent.length === 1
        ? Response.json({
            id: "g1",
            name: "Catan",
            defaultMaxPlayers: null,
            genre: null,
          })
        : new Response(null, { status: 204 });
    });
    const api = createHttpApiClient(fetchImpl, BASE_URL);

    await api.replaceGame("g1", {
      name: "Catan",
      defaultMaxPlayers: null,
      genre: null,
    });
    await api.deleteGame("g1");

    expect(sent.map((request) => request.method)).toEqual(["PUT", "DELETE"]);
    expect(new URL(sent[0].url).pathname).toBe("/api/games/g1");
    await expect(sent[0].json()).resolves.toEqual({
      name: "Catan",
      defaultMaxPlayers: null,
      genre: null,
    });
  });

  it("deletes the link and resolves on 204", async () => {
    const sent: Request[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      sent.push(new Request(input));
      return new Response(null, { status: 204 });
    });

    await expect(
      createHttpApiClient(fetchImpl, BASE_URL).revokeInviteLink("g1", "l1"),
    ).resolves.toBeUndefined();
    expect(sent[0]).toMatchObject({ method: "DELETE" });
    expect(new URL(sent[0].url).pathname).toBe(
      "/api/groups/g1/invite-links/l1",
    );
  });

  it.each([
    ["joinLobby", "PUT", "/api/groups/g1/lobbies/l1/players/me"],
    ["leaveLobby", "DELETE", "/api/groups/g1/lobbies/l1/players/me"],
    ["leaveGroup", "DELETE", "/api/groups/g1/membership"],
  ] as const)(
    "%s sends %s %s and resolves on 204",
    async (name, method, path) => {
      const sent: Request[] = [];
      const fetchImpl = vi.fn<typeof fetch>(async (input) => {
        sent.push(new Request(input));
        return new Response(null, { status: 204 });
      });
      const api = createHttpApiClient(fetchImpl, BASE_URL);

      await expect(
        name === "leaveGroup" ? api.leaveGroup("g1") : api[name]("g1", "l1"),
      ).resolves.toBeUndefined();
      expect(sent[0]).toMatchObject({ method });
      expect(new URL(sent[0].url).pathname).toBe(path);
    },
  );

  it("joinLobby sends the seat as the body, and no body without a seat", async () => {
    const sent: string[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      sent.push(await new Request(input).text());
      return new Response(null, { status: 204 });
    });
    const api = createHttpApiClient(fetchImpl, BASE_URL);

    await api.joinLobby("g1", "l1", { gameRoleId: "r1" });
    await api.joinLobby("g1", "l1", { flex: true });
    await api.joinLobby("g1", "l1");

    expect(sent).toEqual(['{"gameRoleId":"r1"}', '{"flex":true}', ""]);
  });

  it("gets the preferred game roles and returns the stored choices", async () => {
    const stored = { gameRoleIds: ["r1"], games: [] };
    const sent: Request[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      sent.push(new Request(input));
      return Response.json(stored);
    });

    await expect(
      createHttpApiClient(fetchImpl, BASE_URL).getPreferredGameRoles(),
    ).resolves.toEqual(stored);
    expect(sent[0]).toMatchObject({ method: "GET" });
    expect(new URL(sent[0].url).pathname).toBe(
      "/api/users/me/preferred-game-roles",
    );
  });

  it("puts the preferred game roles as gameRoleIds and returns the stored choices", async () => {
    const stored = { gameRoleIds: ["r1"], games: [] };
    const sent: Request[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      sent.push(new Request(input));
      return Response.json(stored);
    });

    await expect(
      createHttpApiClient(fetchImpl, BASE_URL).replacePreferredGameRoles([
        "r1",
      ]),
    ).resolves.toEqual(stored);
    expect(sent[0]).toMatchObject({ method: "PUT" });
    expect(new URL(sent[0].url).pathname).toBe(
      "/api/users/me/preferred-game-roles",
    );
    await expect(sent[0].json()).resolves.toEqual({ gameRoleIds: ["r1"] });
  });

  it("sends the game, the mode with the mode the caller saw, and the activity calls", async () => {
    const sent: { method: string; path: string; body: string }[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      const request = new Request(input);
      sent.push({
        method: request.method,
        path: new URL(request.url).pathname,
        body: await request.text(),
      });
      return Response.json({});
    });
    const api = createHttpApiClient(fetchImpl, BASE_URL);

    await api.setLobbyGame("g1", "l1", "game1");
    await api.setLobbyMode("g1", "l1", "m2", null);
    await api.setLobbyActivity("g1", "l1", "a1");
    await api.clearLobbyActivity("g1", "l1");

    const base = "/api/groups/g1/lobbies/l1";
    expect(sent).toEqual([
      { method: "PUT", path: `${base}/game`, body: '{"gameId":"game1"}' },
      {
        method: "PUT",
        path: `${base}/mode`,
        body: '{"modeId":"m2","currentModeId":null}',
      },
      { method: "PUT", path: `${base}/activity`, body: '{"activityId":"a1"}' },
      { method: "DELETE", path: `${base}/activity`, body: "" },
    ]);
  });

  it("makeGroupAdmin sends PUT /api/groups/g1/admins/u1 and resolves on 204", async () => {
    const sent: Request[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      sent.push(new Request(input));
      return new Response(null, { status: 204 });
    });

    await expect(
      createHttpApiClient(fetchImpl, BASE_URL).makeGroupAdmin("g1", "u1"),
    ).resolves.toBeUndefined();
    expect(sent[0]).toMatchObject({ method: "PUT" });
    expect(new URL(sent[0].url).pathname).toBe("/api/groups/g1/admins/u1");
  });

  it("maps a 404 from getInvite to invite_invalid without group data", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json(errorBody("invite_invalid"), { status: 404 }),
    );

    const failure = await createHttpApiClient(fetchImpl, BASE_URL)
      .getInvite("t1")
      .catch((error: unknown) => error);

    expect(failure).toMatchObject({ status: 404, code: "invite_invalid" });
  });

  it("maps a 404 from getGroup to group_not_found", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json(errorBody("group_not_found"), { status: 404 }),
    );

    const failure = await createHttpApiClient(fetchImpl, BASE_URL)
      .getGroup("g1")
      .catch((error: unknown) => error);

    expect(failure).toMatchObject({ status: 404, code: "group_not_found" });
  });

  it.each(failingCalls)(
    "maps a 503 from %s to service_unavailable",
    async (_name, call) => {
      const fetchImpl = vi.fn(async () =>
        Response.json(errorBody("service_unavailable"), { status: 503 }),
      );

      const failure = await call(
        createHttpApiClient(fetchImpl, BASE_URL),
      ).catch((error: unknown) => error);

      expect(failure).toMatchObject({
        status: 503,
        code: "service_unavailable",
      });
    },
  );

  it.each(failingCalls)(
    "maps a network failure from %s to service_unavailable",
    async (_name, call) => {
      const fetchImpl = vi.fn(networkFailure);

      const failure = await call(
        createHttpApiClient(fetchImpl, BASE_URL),
      ).catch((error: unknown) => error);

      expect(failure).toMatchObject({ status: 0, code: "service_unavailable" });
    },
  );

  it("maps a 401 error body to an ApiError with the contract code", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json(errorBody("unauthenticated"), { status: 401 }),
    );

    const failure = await createHttpApiClient(fetchImpl, BASE_URL)
      .getCurrentUser()
      .catch((error: unknown) => error);

    expect(failure).toMatchObject({ status: 401, code: "unauthenticated" });
  });

  it("maps an error without a JSON code to internal_error", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("<html>oops</html>", { status: 500 }),
    );

    const failure = await createHttpApiClient(fetchImpl, BASE_URL)
      .listGroups()
      .catch((error: unknown) => error);

    expect(failure).toMatchObject({ status: 500, code: "internal_error" });
  });

  it("treats a 200 answer without a body as an unreachable service", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 200 }));

    const failure = await createHttpApiClient(fetchImpl, BASE_URL)
      .getCurrentUser()
      .catch((error: unknown) => error);

    expect(failure).toMatchObject({ status: 0, code: "service_unavailable" });
  });

  it("maps a network failure to service_unavailable", async () => {
    const fetchImpl = vi.fn(networkFailure);

    const failure = await createHttpApiClient(fetchImpl, BASE_URL)
      .listGroups()
      .catch((error: unknown) => error);

    expect(failure).toMatchObject({ status: 0, code: "service_unavailable" });
  });
});
