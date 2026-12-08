# 0020. Group feed: events recorded in the lobby write transaction
Status: Accepted (2026-12-08)
Requirement: REQ-0018 (F-036). Uses REQ-0016 (ADR 0018, avatars) and REQ-0017 (ADR 0019, the signal).
Amendment 2026-11-18 (name only): where this ADR says `PersonAvatar`, the component that exists today is `ui/Avatar` (initials). `PersonAvatar` is the name ADR 0018 (Proposed) plans for the Discord picture; it is not built yet.
Amends: ADR 0004 (rules 6 and 7: what a successful write records), ADR 0006 (new table `group_events`).

## Context
- Every lobby write runs under the group lock in one transaction (ADR 0006). The lock-order rules forbid a network call inside the lock. Names live in `auth` (ADR 0003).
- A feed event is recorded when the change is saved, and a denied or failed change records nothing (REQ-0018).
- "Lobby full" is recorded directly after "joined", in the same transaction, so both events can have the same timestamp.
- A lobby keeps copies of its game, mode and named activity names (ADR 0017, section 3). The label is composed in the frontend only (ADR 0017, section 4; glossary "Label").
- Retention: 7 days, at most 20 events (REQ-0018, decided). Events of members who left keep their name.

## Decision

**1. Table `group_events` in `calendar` (migration `0008_group_events.sql`).**

```sql
-- +goose Up
CREATE TABLE group_events (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    seq             bigint GENERATED ALWAYS AS IDENTITY,
    group_id        uuid NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    kind            text NOT NULL CHECK (kind IN ('lobby_created', 'player_joined', 'player_left', 'lobby_full')),
    occurred_at     timestamptz NOT NULL,
    lobby_starts_at timestamptz NOT NULL,
    game_name       text NULL,
    mode_name       text NULL,
    activity_name   text NULL,
    user_id         uuid NULL,
    CHECK ((kind = 'lobby_full') = (user_id IS NULL))
);
CREATE INDEX group_events_group_id_occurred_at_idx ON group_events (group_id, occurred_at, seq);
GRANT USAGE ON SEQUENCE group_events_seq_seq TO calendar;

-- +goose Down
DROP TABLE group_events;
```

- The `GRANT` is needed because the default privileges of `infra/postgres/init/10-service-databases.sh` cover tables only. Without it, the runtime role `calendar` cannot insert, because the identity column draws its value from the sequence (ADR 0012, amendment 2026-11-02, item 3). The sequence is `group_events_seq_seq`, the name PostgreSQL gives the identity sequence of `seq`. The down part drops the table and with it the sequence.
- The F-1 integration test runs its inserts and reads as the runtime role `calendar`, not as the migration role, so a missing grant fails the test.
- `user_id` has no foreign key, because the user belongs to `auth` (ADR 0006). The table holds user IDs and no names.
- No backfill: the migration inserts no rows, and existing lobbies get no events (DECISION, user, 2026-11-10). The feed starts empty at release.

**2. Which changes record an event (domain, one place).**
- `lobby_created`: a lobby is saved. `user_id` is the creator. The creator's own join gets no `player_joined`.
- `player_joined`: a join saves a new player row. A seat change of an existing player and a no-op join record nothing.
- `lobby_full`: directly after `player_joined`, when the lobby has a limit and the player count equals it. Never for a lobby without a limit.
- `player_left`: a leave deletes a player row. A leave by a non-player records nothing. A leave after the end time still records, because it is saved.
- Nothing else: no event for deleting a lobby, a mode, a named activity or game change, a seat change, or any membership change.
- A denied write (full, ended, not a member, lobby missing) returns an error. The transaction rolls back, so no event is recorded (REQ-0018).

Domain functions return the events of a saved change. The application writes them.

**3. Writes are part of the change.** Inside the same `WithLockedGroup` transaction, after the change and before the commit, the application calls `AddFeedEvent(ctx, event)` on `LobbyTx`, once per event. If the insert fails, the whole change fails. A change never exists without its event, and an event never exists without its change. The signal of ADR 0019 is sent after the commit.

Delete records no event, and it does not write the feed table.

**4. Labels are parts, not text.** The event copies the lobby's `game_name`, `mode_name` and `activity_name` as they are at that moment. The lobby row already holds these copies (ADR 0017), so the event needs no extra query. A later change to the lobby does not change the event, so the event keeps the label it had. `game_name` null means "Open". The backend never composes the label string, so the label rule stays in the frontend (ADR 0017, section 4).

**5. Time.**
- `occurred_at` is the clock time of the write (the `Clock` port). It orders the feed and sets retention. It is not sent to the frontend.
- `lobby_starts_at` is the lobby's start time. The feed line shows it as its time (DECISION, user, 2026-11-10: a feed line shows the lobby's start time). REQ-0018 line 17 ("the time it happened") is superseded for this reason.
- The feed is ordered newest first by when the event happened: `occurred_at DESC, seq DESC`. Each line shows the lobby's start time, but the order follows `occurred_at`. The group lock serializes all writes of a group, so `seq` is the commit order, and it breaks ties, for example "joined" and "Lobby full" in one transaction.

**6. Names and avatars are read live, not copied (DECISION, user, 2026-11-10: the current name).** Reading the feed calls `UserDirectory` (ADR 0018), one lookup for the names and the `hasAvatar` flag. The event holds only the user ID. Reasons:
- ADR 0003: names have one source, and calendar keeps no copy.
- A write must not call `auth`. Today joins and leaves work without `auth`. A copy would need a call before the lock, and joins would then depend on `auth`.
- Members who left keep their name, because their user row stays in `auth`. Their picture is not shown after they leave (ADR 0018).
- A person who renamed themselves shows the new name on older lines. This is accepted.

**7. Retention and reading.**
- `FeedRetention` = 7 days and `FeedLimit` = 20, named constants in the domain.
- Read: rows of the group with `occurred_at > now - FeedRetention`, ordered `occurred_at DESC, seq DESC`, limit `FeedLimit`. No pagination, no "load more". The read filter hides expired events at once.
- Removal: a periodic job in `calendar`. At start, and then every `feedCleanupInterval` (1 hour), it runs `DELETE FROM group_events WHERE occurred_at < now - FeedRetention` for all groups. It stops when the service stops. It is a time rule that decides nothing about a group, so it runs without the group lock. This is the one exception to ADR 0006 rule (d) for `group_events`, and it is written here so the reviewer can check it.
- The index on `occurred_at` (point 1) serves the removal and the read. If the table grows, a separate index on `occurred_at` alone can be added by a new migration. The per-write prune of an earlier draft is removed: one removal path, not two. A group without writes is cleaned up by the periodic job too, which closes the gap of the earlier draft.
- Startup of the job: with one calendar instance (ADR 0019, point 13) two jobs would not run at the same time. With more instances the delete is idempotent, so the overlap is harmless.

**8. Read endpoint.** `GET /api/groups/{groupId}/feed` (operation `listGroupFeed`), member only:
- Order of checks as in ADR 0001: session, group ID shape, membership (`group_not_found` for a non-member, also for a malformed ID).
- 200, an array of `FeedEvent`, newest first, at most 20. An empty array is valid, and the frontend shows the empty text.
- The read is outside the lock (ADR 0006 allows reads). If the name lookup fails, the response is 503 `service_unavailable`, never a feed without names (ADR 0003).
- `user.hasAvatar` follows the group rule of ADR 0018 (the `auth` flag AND a current member of this group).

Contract, `api/calendar/openapi.yaml`:
- `FeedEvent`: `id` (uuid), `kind` (enum `lobby_created`, `player_joined`, `player_left`, `lobby_full`), `lobbyStartsAt` (date-time, the line's time), `gameName`, `modeName`, `activityName` (nullable strings, `x-omitempty: false`), `user` (`UserRef`, nullable, null for `lobby_full`). `occurredAt` is not in the contract.
- Reuses `UserRef` with `hasAvatar` (ADR 0018).

Gateway: route `GET /api/groups/{groupId}/feed` to `calendar`, session required.

**9. Live.** A feed write is part of a lobby write, and that write sends the group signal (ADR 0019). The feed is refetched on that signal. The feed is not a signal source of its own, so there is one live mechanism.

**10. Lobby facts for the event (F-1).** `JoinState` in `domain/lobby.go` (the struct the join rules read) does not carry the lobby's game, mode and named activity names today. F-1 extends that struct, and the SQL that fills it in `infrastructure/postgres/lobbies.go` reads the three name columns of the lobby row in the same query. The create path already has them in `domain.Lobby`.

**11. Frontend.** A "Group feed" section in the group view (`/groups/{groupId}`), newest first, one text line per event, no links:
- Text from `kind`, the user's display name, the label (the shared label function of ADR 0017) and the local date and clock time of `lobbyStartsAt` (ADR 0013).
- `PersonAvatar` (read `Avatar`, ADR 0018 Amendment 2026-12-01) (ADR 0018) before the name.
- New entries (IDs not seen before a reload) carry the Change marker (ADR 0019, Amendment 2026-12-01 point 11; the same term and duration `changeMarkerDuration` as lobbies, DECISION by the architect: REQ-0018 asks for new entries to be shown live, so they follow the lobby rule).
- Empty text. All text in the i18n catalog. On a phone the lines wrap and do not scroll sideways (REQ-0012).

## Consequences
- A write does one insert per event under the lock it already holds. The cost is negligible.
- `LobbyTx` gains `AddFeedEvent`. `JoinState` gains three fields. The domain has the event rules, so their unit tests protect the requirement.
- The feed starts empty at release (DECISION).
- The table holds user IDs only, and the names are never stored.
- The removal job is the only writer that does not hold the group lock, which the reviewer checks against ADR 0006 rule (d).

## Delivery in small PRs (superseded by A11 of Amendment 2026-12-08)
The table below is the draft of 2026-11-10. It names migration `0008` and the slices F-1 to F-4, which are replaced by A11.
Build starts after ADR 0017 is finished (its PR6 merged). F-1 changes `application/lobbies.go`. L-1 (ADR 0019, Amendment 2026-12-01) does not, because its signal is a decorator wired in `main.go`, so the two are independent.

| PR | Scope | Owner | Needs |
|---|---|---|---|
| F-1 | Migration `0008_group_events.sql` with up, down, the `GRANT USAGE ON SEQUENCE`, and an integration test that runs the inserts and reads as the runtime role `calendar`. Domain event rules, with unit tests for each row of point 2, including "Lobby full" with and without a limit and a denied join recording nothing. `JoinState` and its SQL extended for the lobby's three names (point 10). `LobbyTx.AddFeedEvent`, the writes in create, join and leave, with integration tests: a rolled-back write leaves no event; order on ties. The periodic removal job with a test at a fake clock: events older than 7 days are removed, newer ones kept, the job runs at start. No contract change and no read endpoint yet. | backend-expert | none (serial with L-1) |
| F-2 | `FeedEvent` and `GET /api/groups/{groupId}/feed` in `api/calendar/openapi.yaml`, generated code, read use case with `FeedLimit`, `FeedRetention` and the name lookup, `hasAvatar` by the group rule, gateway route. Tests: non-member 404, malformed ID 404, the limit of 20, the 7-day filter, lookup failure 503, names are the current names, a left member's line shows the name and initials. | backend-expert | F-1, A-2 (ADR 0018) |
| F-3 | Group feed section in the group view: text lines from the catalog, the shared label function, the time of `lobbyStartsAt`, `PersonAvatar` (read `Avatar`, ADR 0018 Amendment 2026-12-01), empty text, phone layout. Tests: each kind renders its text, "Open" for a null game name, no link, empty state, the line shows the lobby start time. | ui-ux-expert | F-2, A-3 (ADR 0018) |
| F-4 | Change marker on new entries when a live reload brings them (ADR 0019 Amendment 2026-12-01 point 11), using the ID diff of the reload. Tests with the fake live source: `feedNewEntryCarriesChangeMarker`, `unchangedFeedNotRerendered`. | ui-ux-expert | F-3, L-4 (ADR 0019) |

## Not built now (YAGNI)
A lobby link in the event (product question below), history beyond 7 days (F-020), "load more", filters, reactions, read markers, a feed service, name snapshots, the per-write prune.

## Alternatives considered
- **Write the events in a second transaction after the change.** A failed event write would leave a change without its event, or the reverse. Rejected.
- **Database trigger.** The rules would live in SQL and in the domain (ADR 0006 keeps the rules in one place). Harder to test. Rejected.
- **Store names as a snapshot.** Copies names (ADR 0003) and needs a call to `auth` before the lock, so joins depend on `auth`. Rejected by the DECISION of the current name.
- **Store the composed label.** Puts the label rule in the backend, against ADR 0017 and the glossary. Rejected.
- **Foreign key from the event to the lobby.** A deleted lobby would block or cascade, and the events must stay (REQ-0018). The copies of ADR 0017 are the rule. Rejected.
- **Feed as its own service.** It has no capability of its own: events are facts of lobbies (CLAUDE.md, services). Rejected.
- **Prune per write and also periodically.** Two removal paths for one rule. Rejected for the periodic job alone.
- **Use the feed as the live signal.** Deletes and mode changes are not events, so the feed cannot carry every change. Rejected (ADR 0019).

## Open questions
- Product, for the user: a lobby link in the event. REQ-0018 leaves it open (an event is not a link, ASSUMPTION). The design has no lobby ID in the event, so a link would need one. Not decided here.

## Amendment 2026-12-08 (architect check against the code before build)

Checked against `main` at 274ae8d: the lobby use cases and their transaction, the join and lobby facts rules, the migrations, the contract, the gateway route table, the group view and the live module. REQ-0018 and its decisions were read again. Where this section differs from the text above, this section governs. Status: Accepted (2026-12-08). The open question at the end does not block the build.

**A1. Migration number.** The next calendar migration is `0015`, not `0008`. `0008_preferred_game_roles.sql` exists and the last one is `0014_group_pictures.sql`. The file is `services/calendar/migrations/0015_group_events.sql`. Point 1 otherwise stands, including the `GRANT USAGE ON SEQUENCE group_events_seq_seq TO calendar`: `infra/postgres/init/10-service-databases.sh` grants table DML only (ADR 0012, amendment 2026-11-02, item 3). The identity sequence of `seq` has that name.

**A2. Lobby facts for the events (replaces point 10).** Two reads under the group lock carry what the events copy:
- `JoinState` (`domain/lobby.go`) gains `StartsAt`, `GameName`, `ModeName` and `ActivityName`. `selectJoinStateSQL` (`infrastructure/postgres/lobbies.go`, line 21) selects `l.starts_at, l.game_name, l.mode_name, l.activity_name`.
- `LobbyFacts` (`domain/lobby_settings.go`, line 22) gains the same four fields. `selectLobbyFactsSQL` (line 26) selects the same columns and keeps its `HasGame` column.

**A3. Where the events are derived.** One new file `services/calendar/internal/domain/feed.go` holds the kinds (`lobby_created`, `player_joined`, `player_left`, `lobby_full`, as constants, not strings), `FeedEvent` (kind, `OccurredAt`, `LobbyStartsAt`, the three name fields, `UserID`, nil for `lobby_full`), `FeedRetention` (7 days) and `FeedLimit` (20). The rules of point 2 are pure functions with unit tests:
- `LobbyCreatedEvent(lobby Lobby, now time.Time) FeedEvent`: the creator is the user.
- `(s JoinState) JoinEvents(userID string, now time.Time) []FeedEvent`: called only when `CheckJoin` saved the caller. Returns nothing when `s.IsPlayer` (a seat move). Otherwise `player_joined`, followed by `lobby_full` when `s.MaxPlayers != nil` and `s.PlayerCount+1 == *s.MaxPlayers`.
- `(f LobbyFacts) LeaveEvents(userID string, now time.Time) []FeedEvent`: `player_left` when `f.IsPlayer`, otherwise nothing.

**A4. Writes in the use cases (`application/lobbies.go`).** Each event is written inside the `WithLockedGroup` closure of its change, after the change and before the commit:
- `Create`: after `tx.InsertLobby`, `lobby_created`.
- `Join`: after `SavePlayer`, the events of `JoinEvents`, in order. A kept seat (`save` false) records nothing and returns nil, as now.
- `Leave`: the `CreatorOf` read is replaced by `tx.LobbyFacts(ctx, groupID, lobbyID, callerID)`, the same one row, now with the names and `IsPlayer`. A missing lobby stays `ErrLobbyNotFound`. After `RemovePlayer` (signature unchanged), the events of `LeaveEvents`.
- `Delete` and `changeSettings` (game, mode, named activity) record nothing.
- `LobbyTx` (`application/ports.go`) gains `AddFeedEvent(ctx context.Context, groupID string, event domain.FeedEvent) error`. It is implemented on `lobbyTx` in `infrastructure/postgres/lobbies.go` (one INSERT). The recent read and `DeleteFeedBefore` are in `infrastructure/postgres/feed.go`. The integration tests of all three are in `infrastructure/postgres/feed_test.go`. `SignalAfterCommit` in `main.go` (line 220) wraps the repository and does not change.

**A5. A lobby created full (DECISION, architect).** A lobby created with `maxPlayers` 1 is full at creation. The creator's row is not a join, so no `lobby_full` is recorded. Only `lobby_created` is. REQ-0018 ties "Lobby full" to a join ("directly after the joined event").

**A6. Removal job (point 7, the rule stands).** The pattern is in the code already: `blizzardcache.Cache.RunSweeps(ctx)` runs in a goroutine started in `main.go` (line 161) and uses the Clock port. The feed follows that shape. A port `FeedCleaner` in `application/ports.go` has `DeleteFeedBefore(ctx, cutoff time.Time) error`, implemented as `DELETE FROM group_events WHERE occurred_at < $1` in `infrastructure/postgres/feed.go`. `application.Feed.RunCleanup(ctx)` runs once at start and then every `feedCleanupInterval` (1 hour) until ctx ends. `main.go` starts it with `go feed.RunCleanup(ctx)`. The one difference to the sweep is the run at start.

**A7. Read use case (point 8).** `application/feed.go`, type `Feed`. The port `FeedReader` (in `ports.go`) returns the group's events with `UserID` and whether that user is a current member of the group (one query, `group_members` joined in). Order: `requireMember` (ADR 0001 order), then the read outside the lock, then `UserDirectory.Profiles` for the user IDs. `HasAvatar` is `profile.HasAvatar && isMember`, as `Lobbies.Get` does (ADR 0018 point 4). A failed profile lookup is `domain.ErrUnavailable`, which is 503 `service_unavailable`. `NewRouter` in `transport/router.go` gets the `Feed` use case; `main.go` (line 224) passes it.

**A8. Contract, generated code and gateway (point 8, corrected).**
- `api/calendar/openapi.yaml`: path `/api/groups/{groupId}/feed`, operationId `listGroupFeed` (the style of `listGroupOverviews`), `FeedEvent` as point 8 says. `lobbyStartsAt`, `gameName`, `modeName`, `activityName` are nullable strings and `user` is a nullable `UserRef`. Responses: 200, 404 `group_not_found`, 503 `service_unavailable` (as `/api/group-overviews`).
- Generated: `services/calendar/internal/transport/gen/publicapi/gen.go` (oapi-codegen, `transport/gen/generate.go`) and `frontend/src/api/gen/calendar.ts`.
- Gateway: one row in `services/gateway/internal/transport/router.go` next to the group routes (around line 143): `GET /api/groups/{groupId}/feed`, `calendarUpstream`, `session: true`. The route table is explicit, and `TestRouteTableMatchesTheContracts` (`routes_contract_test.go`) checks it against the contract. The row and the contract are one PR.

**A9. Frontend (point 11, corrected).**
- Avatar: the component is `Avatar` (`frontend/src/ui/Avatar.tsx`) with `person={{ userId, displayName, hasAvatar }}`, built in ADR 0018 PR A-3 (c5861df). `PersonAvatar` is not used. The 2026-11-18 amendment at the top of this ADR is superseded by this section.
- Label: `lobbyLabel(lobby: Named, m: Separator)` in `frontend/src/lobby/lobbyLabel.ts` (line 24). `Named` is `Pick<Lobby, "gameName" | "modeName" | "activityName">` and `Separator` is `Pick<Messages, "lobbyLabelSeparator" | "lobbyOpen">`. The call is `lobbyLabel(event, m)` with the feed event, which has the three fields. A null game name gives "Open".
- Text: the i18n catalog `frontend/src/i18n/messages/en.ts` (ADR 0013): the heading, the empty text and the four event texts. UI text does not use the word "activity".
- Client: `listGroupFeed(groupId)` in `frontend/src/api/client.ts` (interface, line 109) and `httpApiClient.ts` (line 136), and its row in the method table of `httpApiClient.test.ts` (line 47).
- Hook: `useGroupFeed(groupId, onUnauthenticated)` in `features/groups/`, the shape of `features/lobbies/useUpcomingLobbies.ts`. It returns `refreshLive` from `useLoad`.
- Reload: the feed component calls `useGroupChanges([groupId], refreshLive)` itself. `GroupDetails` does not subscribe, and `Lobbies.tsx` (line 48) reloads only the lobbies (ADR 0019, point on the group view). Without this call the feed would not refresh.
- Placement (REQ-0025, DECISION 2026-11-14; REQ-0028 item 7): in `GroupDetails.tsx` the side column holds the feed directly after `MemberList`, then `GroupPictureSettings` for admins, then `footerAction` (Leave group, always last). Below 98rem the side column sits below the lobbies, so the feed comes after the members there too.
- Change marker (point 11, corrected): the new entries are the IDs that `useChangedIds(events)` returns (`frontend/src/live/useChangedIds.ts`, ADR 0019 point 11). The feed line gets `data-changed` and renders `<ChangeMarker />`. No separate ID diff is written. `useLoad` keeps the unchanged event objects, as it does for lobbies, and events never change, so a changed object means a new event. The doc comment of `ChangeMarker.tsx` names the Line-up and the Next up band; F-4 adds the feed line there.
- Signal rule: the marker is text in the text colour (its CSS is checked by the UI expert). The feed uses no signal text.

**A10. Tests (names).** Go, in the files named:
- `domain/feed_test.go`: `TestJoinRecordsPlayerJoined`, `TestJoinFillingLobbyRecordsLobbyFull`, `TestJoinWithoutLimitRecordsNoLobbyFull`, `TestSeatMoveRecordsNothing`, `TestLeaveOfPlayerRecordsPlayerLeft`, `TestLeaveOfNonPlayerRecordsNothing`, `TestCreateRecordsLobbyCreatedOnly`, `TestCreateFullLobbyRecordsNoLobbyFull`.
- `application/feed_test.go` (fakes as in `lobbies_test.go`): `TestJoinWritesEventsInTheSameTransaction`, `TestFailedEventWriteFailsTheJoin`, `TestDeniedWriteWritesNoEvent`, `TestDeleteWritesNoEvent`, `TestFeedReadMarksAvatarOnlyForCurrentMembers`, `TestFeedReadLookupFailureIsUnavailable`, `TestLeaverLineKeepsName`, `TestRunCleanupRunsAtStartAndEachInterval` (fake clock).
- `infrastructure/postgres/feed_test.go` (integration, runtime role): `TestRuntimeRoleInsertsGroupEvent` (the sequence grant), `TestRolledBackWriteLeavesNoEvent`, `TestFeedOrderIsOccurredAtThenSeq`, `TestFeedLimitIsTwenty`, `TestDeleteFeedBeforeKeepsNewerEvents`, `TestDeletingGroupRemovesEvents`.
- `transport/feed_test.go`: `TestListGroupFeedNotFoundForNonMember`, `TestListGroupFeedNotFoundForMalformedGroupID`, `TestListGroupFeedUnavailableWhenAuthIsDown`, `TestListGroupFeedEmptyArray`.
- Gateway: the existing `TestRouteTableMatchesTheContracts`.
- Frontend, camelCase `it(...)` as in `Lobbies.live.test.tsx`: `GroupFeed.test.tsx` (each kind's text, "Open", no link, the empty text, the start time of the lobby, the Avatar); `GroupFeed.live.test.tsx` (`feedNewEntryCarriesChangeMarker`, `unchangedFeedNotRerendered`, `firstLoadHasNoMarker`, `feedRefreshesOnGroupChange`). `unchangedFeedNotRerendered` is listed under `Lobbies.live.test.tsx` in ADR 0019 L-4; it belongs to the feed file.

**A11. PR slices and owners (replaces the table of "Delivery in small PRs").** Every PR is one owner and is reviewed once the requirement is complete (CLAUDE.md, workflow step 5).

| PR | Scope | Owner | Needs |
|---|---|---|---|
| F-1a | Migration `0015_group_events.sql` (up, down, the sequence grant, the check). Postgres: `AddFeedEvent` for `lobbyTx`, the recent read, `DeleteFeedBefore`, and the port methods in `ports.go`. Integration tests of A10 (postgres). | backend-expert | none |
| F-1b | `domain/feed.go` with the rules of A3 and unit tests. `JoinState` and `LobbyFacts` extended with A2 (struct and SQL). Writes in create, join and leave (A4), `Leave` reads `LobbyFacts`. `Feed.RunCleanup` and its `main.go` start (A6). Tests of A10 (domain, application). | backend-expert | F-1a |
| F-2 | Contract path, schemas and operation in `api/calendar/openapi.yaml`, regenerated Go (`transport/gen/publicapi`) and TS code, the gateway row of A8 and the gateway contract test, the read use case `application/feed.go` (A7), the handler `transport/feed.go` that implements the new operation of the strict server, the `NewRouter` and `main.go` wiring, and the transport tests of A10. Contract and handler go in one PR: `api/calendar/oapi-codegen-public.yaml` has `strict-server: true` and `transport/public.go` asserts the strict interface, so a regenerated contract without the handler does not compile. | backend-expert | F-1a (the reader port and its Postgres implementation) |
| F-3 | `GroupFeed` section in the group view (A9: hook, `useGroupChanges`, placement, texts, `Avatar`, label, empty text), client method and its test row. Tests of A10 (`GroupFeed.test.tsx`). | ui-ux-expert | F-2 |
| F-4 | Change marker on new feed entries (A9, `useChangedIds`, `ChangeMarker`), the `ChangeMarker` doc comment. Tests of A10 (`GroupFeed.live.test.tsx`). | ui-ux-expert | F-3 |

Order: F-1a first. Then F-1b and F-2 in parallel (F-2 needs the reader of F-1a). Then F-3, then F-4. The contract is not published alone before its handler: F-2 carries both.

**A12. Amendments that apply with this acceptance.** Done in the same commit as this amendment (2026-12-08):
- ADR 0004, amendment 2026-11-10 (line 217): the feed sentence now says that only create, join and leave record feed events, as in A4. The other lobby writes record none.
- ADR 0006, rule (d) (line 47) lists `group_events`, with the job of A6 as the one exception. The amendment 2026-11-10 (line 136) is marked as applying, since ADR 0020 is Accepted.
- ADR 0002, the route table amendment, gets the feed route in the F-2 PR (A11).

**A13. Open question (not blocking, for the user).** The lobby link in an event. REQ-0018 records "selecting opens nothing" as an ASSUMPTION, and this ADR builds that. A link later needs the lobby ID in the event: one nullable column in a new migration, with its own decision. No answer is needed before F-1a.

**A14. Not built now (unchanged, plus).** No `lobby_full` at creation (A5). No backfill of the feed. No link (A13).
