import createClient from "openapi-fetch";
import type { paths as authPaths } from "./gen/auth";
import type { paths as calendarPaths } from "./gen/calendar";
import { apiErrorFrom, unreachableError, type ApiClient } from "./client";

type Paths = authPaths & calendarPaths;
/** The server reads the type from the bytes; this only replaces the JSON default for a file the browser could not type. */
const BINARY_TYPE = "application/octet-stream";
type Settled<T> = { data?: T; error?: unknown; response: Response };

/** Adapter: the only place that knows openapi-fetch. Errors leave it as ApiError. */
export function createHttpApiClient(
  fetchImpl: typeof fetch = fetch,
  baseUrl = "",
): ApiClient {
  const http = createClient<Paths>({ baseUrl, fetch: fetchImpl });

  return {
    getCurrentUser: async () => bodyOf(await receive(http.GET("/api/auth/me"))),
    logout: async () => {
      await receive(http.POST("/api/auth/logout"));
    },
    listGroups: async () => bodyOf(await receive(http.GET("/api/groups"))),
    listGroupOverviews: async () =>
      bodyOf(await receive(http.GET("/api/group-overviews"))),
    createGroup: async (name) =>
      bodyOf(await receive(http.POST("/api/groups", { body: { name } }))),
    getGroup: async (groupId) =>
      bodyOf(
        await receive(
          http.GET("/api/groups/{groupId}", {
            params: { path: { groupId } },
          }),
        ),
      ),
    listInviteLinks: async (groupId) =>
      bodyOf(
        await receive(
          http.GET("/api/groups/{groupId}/invite-links", {
            params: { path: { groupId } },
          }),
        ),
      ),
    createInviteLink: async (groupId, maxUses) =>
      bodyOf(
        await receive(
          http.POST("/api/groups/{groupId}/invite-links", {
            params: { path: { groupId } },
            body: { maxUses },
          }),
        ),
      ),
    revokeInviteLink: async (groupId, linkId) => {
      await receive(
        http.DELETE("/api/groups/{groupId}/invite-links/{linkId}", {
          params: { path: { groupId, linkId } },
        }),
      );
    },
    getInvite: async (token) =>
      bodyOf(
        await receive(
          http.GET("/api/invites/{token}", { params: { path: { token } } }),
        ),
      ),
    joinInvite: async (token) =>
      bodyOf(
        await receive(
          http.POST("/api/invites/{token}/join", {
            params: { path: { token } },
          }),
        ),
      ),
    listGames: async () => bodyOf(await receive(http.GET("/api/games"))),
    createGame: async (input) =>
      bodyOf(await receive(http.POST("/api/games", { body: input }))),
    replaceGame: async (gameId, input) =>
      bodyOf(
        await receive(
          http.PUT("/api/games/{gameId}", {
            params: { path: { gameId } },
            body: input,
          }),
        ),
      ),
    deleteGame: async (gameId) => {
      await receive(
        http.DELETE("/api/games/{gameId}", { params: { path: { gameId } } }),
      );
    },
    setGameImage: async (gameId, kind, image) =>
      bodyOf(
        await receive(
          http.PUT("/api/games/{gameId}/images/{kind}", {
            params: { path: { gameId, kind } },
            // The contract types a binary body as string; the Blob is sent as it is, not as JSON.
            body: image as unknown as string,
            bodySerializer: (body) => body,
            headers: { "Content-Type": image.type || BINARY_TYPE },
          }),
        ),
      ),
    removeGameImage: async (gameId, kind) => {
      await receive(
        http.DELETE("/api/games/{gameId}/images/{kind}", {
          params: { path: { gameId, kind } },
        }),
      );
    },
    setGroupPicture: async (groupId, image) => {
      await receive(
        http.PUT("/api/groups/{groupId}/picture", {
          params: { path: { groupId } },
          // The contract types a binary body as string; the Blob is sent as it is, not as JSON.
          body: image as unknown as string,
          bodySerializer: (body) => body,
          headers: { "Content-Type": image.type || BINARY_TYPE },
        }),
      );
    },
    removeGroupPicture: async (groupId) => {
      await receive(
        http.DELETE("/api/groups/{groupId}/picture", {
          params: { path: { groupId } },
        }),
      );
    },
    listGroupGames: async (groupId) =>
      bodyOf(
        await receive(
          http.GET("/api/groups/{groupId}/games", {
            params: { path: { groupId } },
          }),
        ),
      ),
    listUpcomingLobbies: async (groupId) =>
      bodyOf(
        await receive(
          http.GET("/api/groups/{groupId}/lobbies", {
            params: { path: { groupId } },
          }),
        ),
      ),
    getLobby: async (groupId, lobbyId) =>
      bodyOf(
        await receive(
          http.GET("/api/groups/{groupId}/lobbies/{lobbyId}", {
            params: { path: { groupId, lobbyId } },
          }),
        ),
      ),
    createLobby: async (groupId, input) =>
      bodyOf(
        await receive(
          http.POST("/api/groups/{groupId}/lobbies", {
            params: { path: { groupId } },
            body: input,
          }),
        ),
      ),
    deleteLobby: async (groupId, lobbyId) => {
      await receive(
        http.DELETE("/api/groups/{groupId}/lobbies/{lobbyId}", {
          params: { path: { groupId, lobbyId } },
        }),
      );
    },
    joinLobby: async (groupId, lobbyId, seat) => {
      await receive(
        http.PUT("/api/groups/{groupId}/lobbies/{lobbyId}/players/me", {
          params: { path: { groupId, lobbyId } },
          body: seat,
        }),
      );
    },
    setLobbyGame: async (groupId, lobbyId, gameId) => {
      await receive(
        http.PUT("/api/groups/{groupId}/lobbies/{lobbyId}/game", {
          params: { path: { groupId, lobbyId } },
          body: { gameId },
        }),
      );
    },
    setLobbyMode: async (groupId, lobbyId, modeId, currentModeId) => {
      await receive(
        http.PUT("/api/groups/{groupId}/lobbies/{lobbyId}/mode", {
          params: { path: { groupId, lobbyId } },
          body: { modeId, currentModeId },
        }),
      );
    },
    setLobbyActivity: async (groupId, lobbyId, activityId) => {
      await receive(
        http.PUT("/api/groups/{groupId}/lobbies/{lobbyId}/activity", {
          params: { path: { groupId, lobbyId } },
          body: { activityId },
        }),
      );
    },
    clearLobbyActivity: async (groupId, lobbyId) => {
      await receive(
        http.DELETE("/api/groups/{groupId}/lobbies/{lobbyId}/activity", {
          params: { path: { groupId, lobbyId } },
        }),
      );
    },
    leaveLobby: async (groupId, lobbyId) => {
      await receive(
        http.DELETE("/api/groups/{groupId}/lobbies/{lobbyId}/players/me", {
          params: { path: { groupId, lobbyId } },
        }),
      );
    },
    leaveGroup: async (groupId) => {
      await receive(
        http.DELETE("/api/groups/{groupId}/membership", {
          params: { path: { groupId } },
        }),
      );
    },
    getPreferredGameRoles: async () =>
      bodyOf(await receive(http.GET("/api/users/me/preferred-game-roles"))),
    replacePreferredGameRoles: async (gameRoleIds) =>
      bodyOf(
        await receive(
          http.PUT("/api/users/me/preferred-game-roles", {
            body: { gameRoleIds },
          }),
        ),
      ),
    listGameItems: async (gameId, filter) =>
      bodyOf(
        await receive(
          http.GET("/api/games/{gameId}/items", {
            params: { path: { gameId }, query: filter },
          }),
        ),
      ),
    addDropItem: async (gameId, activityId, itemId) =>
      bodyOf(
        await receive(
          http.PUT(
            "/api/games/{gameId}/activities/{activityId}/items/{itemId}",
            {
              params: { path: { gameId, activityId, itemId: String(itemId) } },
            },
          ),
        ),
      ),
    removeDropItem: async (gameId, activityId, itemId) => {
      await receive(
        http.DELETE(
          "/api/games/{gameId}/activities/{activityId}/items/{itemId}",
          { params: { path: { gameId, activityId, itemId: String(itemId) } } },
        ),
      );
    },
    getGoals: async () =>
      bodyOf(await receive(http.GET("/api/users/me/goals"))).games,
    addGoal: async (gameId, itemId) => {
      await receive(
        http.PUT("/api/users/me/games/{gameId}/goals/{itemId}", {
          params: { path: { gameId, itemId: String(itemId) } },
        }),
      );
    },
    removeGoal: async (gameId, itemId) => {
      await receive(
        http.DELETE("/api/users/me/games/{gameId}/goals/{itemId}", {
          params: { path: { gameId, itemId: String(itemId) } },
        }),
      );
    },
    makeGroupAdmin: async (groupId, userId) => {
      await receive(
        http.PUT("/api/groups/{groupId}/admins/{userId}", {
          params: { path: { groupId, userId } },
        }),
      );
    },
  };
}

async function receive<T>(call: Promise<Settled<T>>): Promise<Settled<T>> {
  let result: Settled<T>;
  try {
    result = await call;
  } catch {
    throw unreachableError();
  }
  if (!result.response.ok) {
    throw apiErrorFrom(result.response.status, codeOf(result.error));
  }
  return result;
}

/** A 2xx answer without the promised body is treated as an unreachable service, not as a server error. */
function bodyOf<T>({ data }: Settled<T>): T {
  if (data === undefined) throw unreachableError();
  return data;
}

function codeOf(body: unknown): unknown {
  if (typeof body !== "object" || body === null || !("error" in body))
    return undefined;
  const { error } = body;
  return typeof error === "object" && error !== null && "code" in error
    ? error.code
    : undefined;
}
