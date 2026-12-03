import type { components as authComponents } from "./gen/auth";
import type { components as calendarComponents } from "./gen/calendar";

export type AuthUser = authComponents["schemas"]["AuthUser"];
export type GroupSummary = calendarComponents["schemas"]["GroupSummary"];
export type Group = calendarComponents["schemas"]["Group"];
export type UserRef = calendarComponents["schemas"]["UserRef"];
/** One group of the Group list with its member count, first members and Next lobby (ADR 0025). */
export type GroupOverview = calendarComponents["schemas"]["GroupOverview"];
export type NextLobby = calendarComponents["schemas"]["NextLobby"];
export type Genre = calendarComponents["schemas"]["Genre"];
export type Game = calendarComponents["schemas"]["Game"];
export type GameImageKind = calendarComponents["schemas"]["GameImageKind"];
export type InviteLink = calendarComponents["schemas"]["InviteLink"];
export type InviteInfo = calendarComponents["schemas"]["InviteInfo"];
export type Lobby = calendarComponents["schemas"]["Lobby"];
export type LobbyDetail = calendarComponents["schemas"]["LobbyDetail"];
export type CreateLobbyInput =
  calendarComponents["schemas"]["CreateLobbyRequest"];
/** A game role and a mode as the game list sends them. */
export type GameRole = calendarComponents["schemas"]["GameRole"];
export type RoleIcon = calendarComponents["schemas"]["RoleIcon"];
export type GameMode = calendarComponents["schemas"]["GameMode"];
/** What a player chooses when joining a lobby with game roles: `{gameRoleId}` or `{flex: true}`. */
export type Seat = calendarComponents["schemas"]["JoinLobbyRequest"];
/** A game role a person usually plays, with its game and mode names, as `Member` and `LobbyPlayer` send it. */
export type PreferredGameRole =
  calendarComponents["schemas"]["PreferredGameRole"];
/** The caller's preferred game roles and the games to choose them from (ADR 0022). */
export type PreferredGameRoleChoices =
  calendarComponents["schemas"]["PreferredGameRoleChoices"];
export type GameRoleInput = calendarComponents["schemas"]["GameRoleInput"];
export type GameModeInput = calendarComponents["schemas"]["GameModeInput"];
/** What the system admin sets on a game: the game without its generated ID, with its modes and game roles as entered. */
export type GameInput = Omit<Game, "id" | "gameRoles" | "modes"> &
  Pick<
    calendarComponents["schemas"]["ReplaceGameRequest"],
    "gameRoles" | "modes"
  >;
/** A Blizzard item by its ID, with its name when Blizzard gave one (ADR 0029). */
export type Item = calendarComponents["schemas"]["Item"];
export type GameItemList = calendarComponents["schemas"]["GameItemList"];
/** An item with the Named activities whose drop list has it. */
export type GameItem = calendarComponents["schemas"]["GameItem"];
/** One game of the caller's goals: the game, its logo version and the goals (ADR 0029). */
export type GameGoals = calendarComponents["schemas"]["GameGoals"];
export type ApiErrorCode =
  | authComponents["schemas"]["ErrorBody"]["code"]
  | calendarComponents["schemas"]["ErrorBody"]["code"];

/** Contract rule: a group name is 1–50 characters after trim. Used by the local check and the messages. */
export const GROUP_NAME_MAX_LENGTH = 50;
/** Contract rule: a game name is 1–50 characters after trim. */
export const GAME_NAME_MAX_LENGTH = 50;
/** Contract rule: a mode or activity name is 1–50 characters after trim. */
export const MODE_NAME_MAX_LENGTH = 50;
export const ACTIVITY_NAME_MAX_LENGTH = 50;
/** Contract rule: a game role name is 1–30 characters after trim. */
export const GAME_ROLE_NAME_MAX_LENGTH = 30;
/** Contract rule: a default max is an integer from DEFAULT_MAX_PLAYERS_MIN to this value (a 32-bit signed integer). */
export const DEFAULT_MAX_PLAYERS_LIMIT = 2147483647;
export const DEFAULT_MAX_PLAYERS_MIN = 1;
/** Contract rule: this name is the free-text choice and cannot be a game (ADR 0010). */
export const RESERVED_GAME_NAME = "Other";
/** Contract rule: an item ID is a whole number from 1 to this value (a 32-bit signed integer, ADR 0029). */
export const ITEM_ID_MAX = 2147483647;
/** Contract rule: the item name search `q` is at most 50 characters after trim. */
export const ITEM_SEARCH_MAX_LENGTH = 50;
/** Contract rule: an invite link allows 1–10 uses (ADR 0007). */
export const INVITE_MAX_USES_LIMIT = 10;
/** The form preselects a single use: a quick invite is for one person. */
export const INVITE_MAX_USES_DEFAULT = 1;

const LOGIN_PATH = "/api/auth/login";
const UNKNOWN_CODE = "internal_error";
const UNREACHABLE_CODE = "service_unavailable";
const HTTP_UNAUTHENTICATED = 401;
/** Status used when no HTTP response arrived at all. */
export const NETWORK_FAILURE_STATUS = 0;

/** The port the UI depends on. Implemented by httpApiClient, replaced by a fake in tests. */
export interface ApiClient {
  getCurrentUser(): Promise<AuthUser>;
  logout(): Promise<void>;
  listGroups(): Promise<GroupSummary[]>;
  /** The caller's groups for the Group list, sorted by the server. */
  listGroupOverviews(): Promise<GroupOverview[]>;
  createGroup(name: string): Promise<GroupSummary>;
  getGroup(groupId: string): Promise<Group>;
  listInviteLinks(groupId: string): Promise<InviteLink[]>;
  createInviteLink(groupId: string, maxUses: number): Promise<InviteLink>;
  revokeInviteLink(groupId: string, linkId: string): Promise<void>;
  getInvite(token: string): Promise<InviteInfo>;
  joinInvite(token: string): Promise<GroupSummary>;
  listGames(): Promise<Game[]>;
  createGame(input: GameInput): Promise<Game>;
  replaceGame(gameId: string, input: GameInput): Promise<Game>;
  deleteGame(gameId: string): Promise<void>;
  /** Stores the image as it is; the server checks its type and size. Answers the game with its new version. */
  setGameImage(gameId: string, kind: GameImageKind, image: Blob): Promise<Game>;
  /** Removes the image. No image is a success. */
  removeGameImage(gameId: string, kind: GameImageKind): Promise<void>;
  /** Stores the group's picture as it is; the server checks its type and size. The new version comes with the next read of the group (ADR 0031). */
  setGroupPicture(groupId: string, image: Blob): Promise<void>;
  /** Removes the group's picture. No picture is a success. */
  removeGroupPicture(groupId: string): Promise<void>;
  /** The group's games, most used first. The free-text "Other" choice is not in the list. */
  listGroupGames(groupId: string): Promise<Game[]>;
  listUpcomingLobbies(groupId: string): Promise<Lobby[]>;
  getLobby(groupId: string, lobbyId: string): Promise<LobbyDetail>;
  createLobby(groupId: string, input: CreateLobbyInput): Promise<Lobby>;
  deleteLobby(groupId: string, lobbyId: string): Promise<void>;
  /**
   * Joins as a player, or changes the seat of a player. The seat is required when the lobby has game
   * roles. Already a player with the same seat is a success.
   */
  joinLobby(groupId: string, lobbyId: string, seat?: Seat): Promise<void>;
  /**
   * Changes the mode of a lobby. `currentModeId` is the mode the caller saw (`null` for none), so a stale view is
   * refused with `lobby_changed`. The answer has no player names, so callers load the lobby again.
   */
  setLobbyMode(
    groupId: string,
    lobbyId: string,
    modeId: string,
    currentModeId: string | null,
  ): Promise<void>;
  /** Sets the game of a lobby with no game, once. The answer has no player names, so callers load the lobby again. */
  setLobbyGame(groupId: string, lobbyId: string, gameId: string): Promise<void>;
  /** Sets the activity of the lobby's mode. The answer has no player names, so callers load the lobby again. */
  setLobbyActivity(
    groupId: string,
    lobbyId: string,
    activityId: string,
  ): Promise<void>;
  /** Clears the activity and keeps the mode. Idempotent. */
  clearLobbyActivity(groupId: string, lobbyId: string): Promise<void>;
  /** Leaves as a player. Not a player is a success, also after the end time. */
  leaveLobby(groupId: string, lobbyId: string): Promise<void>;
  /** Leaves the group. Refused with `own_upcoming_lobbies_exist` while the caller has upcoming lobbies. */
  leaveGroup(groupId: string): Promise<void>;
  /** The caller's preferred game roles, and every game that has game roles to choose from. */
  getPreferredGameRoles(): Promise<PreferredGameRoleChoices>;
  /** Replaces all the caller's preferred game roles. `[]` clears them. A removed game role gives `invalid_game_role`. */
  replacePreferredGameRoles(
    gameRoleIds: string[],
  ): Promise<PreferredGameRoleChoices>;
  /** The items of the game's drop lists, or of one Named activity's drop list, in the order they were added. */
  listGameItems(
    gameId: string,
    filter?: { activityId?: string; q?: string },
  ): Promise<GameItemList>;
  /** Adds an item to the end of a drop list and answers it with its name status. Already there gives `drop_item_taken`. */
  addDropItem(
    gameId: string,
    activityId: string,
    itemId: number,
  ): Promise<Item>;
  /** Removes an item from a drop list. Not on it is a success. */
  removeDropItem(
    gameId: string,
    activityId: string,
    itemId: number,
  ): Promise<void>;
  /** The caller's goals per game, with every game that has drop-list items. */
  getGoals(): Promise<GameGoals[]>;
  /** Adds the item as the caller's goal for the game. Already a goal is a success. */
  addGoal(gameId: string, itemId: number): Promise<void>;
  /** Removes the caller's goal. Not a goal is a success. */
  removeGoal(gameId: string, itemId: number): Promise<void>;
  /** Makes a member a group admin. Already an admin is a success. There is no way back in the MVP. */
  makeGroupAdmin(groupId: string, userId: string): Promise<void>;
}

/** A failed call. `code` is the contract's error code, never a message from the server. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function apiErrorFrom(status: number, code: unknown): ApiError {
  return new ApiError(status, typeof code === "string" ? code : UNKNOWN_CODE);
}

/** No answer, or a 2xx answer without the body the contract promises. Both mean the service cannot be used. */
export function unreachableError(): ApiError {
  return new ApiError(NETWORK_FAILURE_STATUS, UNREACHABLE_CODE);
}

export function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.status === HTTP_UNAUTHENTICATED;
}

export function errorCodeOf(error: unknown): string {
  return error instanceof ApiError ? error.code : UNKNOWN_CODE;
}

/** The one place that builds a game image's URL. The version names the bytes, so the browser may cache it for good (ADR 0026). */
export function gameImageUrl(
  gameId: string,
  kind: GameImageKind,
  version: string,
): string {
  return `/api/games/${encodeURIComponent(gameId)}/images/${kind}?${new URLSearchParams({ v: version })}`;
}

/** The one place that builds a group picture's URL. The version names the bytes; the server still checks membership on every view (ADR 0031). */
export function groupPictureUrl(groupId: string, version: string): string {
  return `/api/groups/${encodeURIComponent(groupId)}/picture?${new URLSearchParams({ v: version })}`;
}

/** The one place that builds a person's picture URL. No version in it: the server checks the viewer each time, and the ETag keeps it cheap (ADR 0018 Amendment 2026-12-01 point 7). */
export function avatarUrl(userId: string): string {
  return `/api/users/${encodeURIComponent(userId)}/avatar`;
}

/** The one place that builds an item icon's URL. Our own origin serves it; the browser never calls Blizzard (ADR 0029). */
export function itemIconUrl(itemId: number): string {
  return `/api/items/${itemId}/icon`;
}

/** Full-page navigation target. The server handles Discord; the browser never sees Discord tokens. */
export function loginUrl(returnTo: string): string {
  return `${LOGIN_PATH}?${new URLSearchParams({ returnTo })}`;
}
