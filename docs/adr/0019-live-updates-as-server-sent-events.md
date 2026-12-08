# 0019. Live updates: server-sent events carry a group change signal
Status: Accepted (2026-12-01)
Requirement: REQ-0017 (F-035). Used by REQ-0018 (ADR 0020).
Amended 2026-12-01 (architect check against the code before build): see the Amendment 2026-12-01, Amendment 2026-12-05 and Amendment 2026-12-08 sections at the end of this file. Where they conflict with an earlier point, the later amendment wins.
Amends: ADR 0002 (the gateway streams one route), ADR 0004 (successful lobby writes send a signal), ADR 0008 (one calendar instance, memory and connections), ADR 0009 (one edge location).

## Context
- REQ-0017: a change made by another member shows on the open screens within 5 seconds, only while the page is visible. A hidden tab catches up when it is shown again. A non-member gets nothing. A lost connection shows a notice and keeps the last data.
- The MVP has no real-time updates (REQ-0004, REQ-0012 amended for this). The dashboard loads with plain requests (ADR 0014).
- Limits in the code today: the gateway and calendar servers have a `WriteTimeout` of 30 seconds, which cuts off long responses. Edge uses Nginx's default `proxy_read_timeout` of 60 seconds and buffers responses. The gateway's proxy has a response header timeout of 30 seconds, for headers only.
- Every request writes an access log line to stdout, and the Pi runs on an SD card (ADR 0008).
- The database pool of each service has 5 connections (ADR 0008).

## Options measured
| Option | Latency | Load while idle | Log lines | Code and infrastructure |
|---|---|---|---|---|
| Polling every 3 s, full data | up to 3 s plus request time | one request per screen every 3 s | with 15 members, one tab each: 5 requests per second through gateway and calendar, about 10 lines per second, about 860,000 per day | none new |
| WebSocket | immediate | one connection per screen | few | protocol upgrade through gateway and edge (Upgrade headers in Nginx), bidirectional, which nothing needs |
| Server-sent events (SSE) | immediate | one open request per screen, no traffic | one line per connection; with 10-minute lifetimes and 15 members, about 4,000 per day | one route, streaming in gateway and calendar, one edge location |

Polling is the least code, but it costs about 10 log lines per second on an SD card, and it loads the Pi while nothing changes. SSE is a W3C standard, one-way and enough for the requirement. WebSocket adds a bidirectional protocol that nothing uses (YAGNI).

## Decision

**1. Transport: SSE.** `GET /api/live-updates` (operation `streamLiveUpdates`), session required. One stream per open browser tab, opened only while its page is visible.

**2. The stream carries a signal, not data.** The event is `groupChanged` and the data is the group's ID:

```
event: groupChanged
data: 3f1c0c2e-....

: keep-alive
```

After a signal the client loads its data with the existing endpoints. Reasons: the stream never holds lobby data, so nothing leaks after a membership change; authorization stays in the handlers that already exist; the client adds no new data format; the reload is the request the screen makes anyway.

**3. Who sends, and when.** (Amended 2026-12-01, points 2 and 3.) `calendar` only. After a lobby write has committed, the lobby use case calls `GroupChangeNotifier.GroupChanged(ctx, groupID)` (implemented by `LiveNotifier`; wiring in Amendment 2026-12-01, point 3). The writes covered are: create, delete, join (also a seat change), leave, mode change, named activity change, and game change when it exists (ADR 0017 PR6). The call comes after the transaction has returned no error, so a denied or failed write sends nothing. Membership, invite and game list changes do not send (REQ-0017 out of scope).

The feed events (ADR 0020) are written in the same transaction as the lobby write, so they need no signal of their own.

**4. Membership is checked once per change, not per stream.** (Amended 2026-12-01, point 3: a narrower query.) `LiveNotifier` (port `GroupChangeNotifier`) is an application use case:
1. It reads the current member IDs of the group with the existing `GroupReader.Members` (one query on `group_members` by `group_id`, a pooled connection held for a few milliseconds, after the commit).
2. It passes the group ID and the member IDs to the hub. The hub sends the signal to each open subscription whose user is in that set. A user who has left is not in the set, so nothing reaches them after the leave, and no separate unsubscribe is needed.
3. If the member query fails, the notifier closes all open streams and logs the error with the request ID. Clients reconnect and reload, so no signal is lost and no signal is sent to a non-member. This is the fail-closed choice.

The cost per change is one query plus at most one channel send per open stream of a member. With 15 members that is one query and at most 15 sends, however many tabs are open. Streams hold no database connection.

**5. Fan-out is in process.** `infrastructure/live` in `calendar` keeps the subscriptions, keyed by user ID. Each subscription has a buffer of `liveBufferSize` (16) signals. Sending never blocks. When a buffer is full, that stream is closed, and the client reconnects and reloads. A signal is never dropped silently.

**6. Stream protocol.**
- Response headers: `Content-Type: text/event-stream`, `Cache-Control: no-store`.
- The handler subscribes before it writes the response headers, then flushes the headers (in practice the first bytes are the `: keep-alive` line, Amendment 2026-12-01, point 14.1). A change made after the subscription is therefore never missed. The client loads its data after the stream has opened, so no change falls into a gap.
- Heartbeat: a comment line every `liveHeartbeat` (25 seconds), below the 60-second edge timeout.
- Lifetime: `liveMaxLifetime` (about 10 minutes; checked at each heartbeat, so 10:00 to 10:25, Amendment 2026-12-01, point 14.2). Then the server ends the stream and the browser's EventSource reconnects. The session is checked at connect only. The stream carries no data (what a logout means for it: Amendment 2026-12-01, point 12), so a logout takes full effect on every data request at once, and an open stream after logout ends within 10 minutes.

**7. Client rules (ui-ux-expert, frontend module `live`).**
- Open the stream, then load the data.
- On every (re)connect, reload the visible data once.
- When the page is hidden (`visibilitychange`), close the stream. No connection is kept while hidden. When visible again: open the stream and reload.
- Signals arriving within `liveCoalesceWindow` (300 ms) lead to one reload.
- A stream error shows the paused notice until the stream opens again. EventSource retries network errors itself. An HTTP error (401, 503) closes it, and the client retries after `liveRetryDelay` (30 seconds) or at the next visibility change.
- The reload keeps the screen's state (point 8).

**8. Visible change and kept state (ui-ux-expert, `L-4`).** (Amended 2026-12-01, points 1, 6 and 7.)
- A row, block or card whose data differs from its last loaded version carries a visible marker (for example a highlighted border and a "Changed" text). The marker lasts `changeMarkerDuration`, a named constant that the UI expert sets (REQ-0017 ASSUMPTION). The first load marks nothing. A lobby that disappears or moves out of the week is removed without a marker.
- With reduced motion on, the marker appears and ends without animation, at the same times (REQ-0012).
- A reload never changes what the user is doing: open forms and their typed text, the scroll position, the chosen view (list, week or day) and the chosen day stay as they are. A reload updates the data inside the screen only.

**9. Gateway.** (Amended 2026-12-01, points 4 and 5.) Route `GET /api/live-updates` to `calendar`, session required. For this route the gateway clears its server write deadline with `http.NewResponseController(w).SetWriteDeadline(time.Time{})` before it proxies, and passes the body through without buffering. `httputil.ReverseProxy` flushes `text/event-stream` responses at once. The backend checks this with a test on the pinned Go version. If it does not, the route sets `FlushInterval` to -1. The gateway keeps no state (ADR 0002). The access log line is written when the stream ends.

**10. Calendar.** The stream handler clears the write deadline in the same way, because the calendar server has a 30-second `WriteTimeout` too.

**11. Shutdown.** (Amended 2026-12-01, point 4.)
- Calendar: on SIGTERM it closes all subscriptions, concurrently with `server.Shutdown` and not strictly before it (Amendment 2026-12-01, point 14.6). Otherwise shutdown would wait up to the 10-minute lifetime. Clients reconnect to the new container and reload. A test covers this.
- Gateway: superseded by Amendment 2026-12-01, point 4. On SIGTERM only the stream handlers are cancelled, not the base context, so ordinary requests still drain. Without the stream end, `Shutdown` would wait for the streams. The clients reconnect to the new container. The gateway code change is in L-2.

**12. Edge (DevOps).** (Amended 2026-12-01, point 9.) A location for `/api/live-updates` with `proxy_buffering off;` and `proxy_http_version 1.1;`. It has no `limit_req`. The default 60-second `proxy_read_timeout` stays, because the heartbeat comes every 25 seconds. The smoke test covers it (L-3).

**13. One calendar instance.** (Amended 2026-12-01, point 8: the 5-second target holds only for one instance.) The in-process hub is correct only while `calendar` runs as one instance. ADR 0008 has a single node, so that holds. With two instances a client on one of them misses signals from the other until its next reload, which the reconnect rule bounds.
- Compose keeps one replica. DevOps adds a comment in `infra/compose.yaml`.
- `calendar` writes an info line at startup: `live updates run in process: run one calendar instance`.
- Upgrade path, with no client change: PostgreSQL `LISTEN/NOTIFY`. `pg_notify` runs in the lobby transaction, so the notification commits with the change. A dedicated listener connection in calendar fans it out.
- Shortcut comment, required in code: `shortcut: live updates are in-process, one calendar instance only, upgrade to LISTEN/NOTIFY before running more instances`.

**14. Budget.**
- Memory: a stream holds a goroutine, a buffer and a socket, in the gateway and in calendar. Estimate 10 to 20 KB per stream in each of the two services, to be measured. The calendar cap is 64 MB with `GOMEMLIMIT` 48 MiB (ADR 0008). 15 tabs take about 0.3 MB in each service, far below the cap.
- Database: a stream holds no connection while idle. A change takes one pooled connection for one query (point 4). The 5-connection pool is not used up by streams.
- Edge: each tab uses two connections, one from the browser to edge and one from edge to gateway. Edge's `events {}` block has no explicit `worker_connections`, so Nginx's default of 512 per worker applies. 15 tabs use 30 of them.
- Connections from the gateway to calendar are one per stream and do not go through the pool of edge.
- Shortcut: `shortcut: no cap on open streams per user, add one if the Pi shows pressure`.

**15. Contract.** `api/calendar/openapi.yaml` gets the path `/api/live-updates` (GET), with a 200 response of `text/event-stream` that describes the format above, and a 401. If oapi-codegen cannot generate the handler for a streamed response, the handler is written by hand in `transport`. This is the approach of the cookie response in ADR 0012 (amendment review 5, item 2). The reviewer checks that the contract matches the handler.

## Consequences
- A signal reaches the client in milliseconds, and the reload takes about as long as any screen load on the Pi. The 5-second target has a wide margin. The DevOps smoke test checks it through edge with two clients (ASSUMPTION for the measurement).
- Each connection reloads once when it reconnects, so a visible page reloads about every 10 minutes. This costs one set of reads per page.
- Only signals reach the client. Nothing reveals a lobby to someone who is not a member of its group.
- There is no polling fallback. If an intermediary breaks streaming, the paused notice shows instead, and the smoke test catches this at deployment.
- The gateway and calendar change for streaming, so their tests cover the flush, the write deadline and the shutdown.

## Delivery in small PRs
Replaced by Amendment 2026-12-01, point 10. The table below is kept as history.
Build starts after ADR 0017 is finished (its PR6 merged). L-1 and F-1 (ADR 0020) both change `application/lobbies.go`, so they are merged one after the other.

| PR | Scope | Owner | Needs |
|---|---|---|---|
| L-1 | Path in `api/calendar/openapi.yaml`. `GroupChangeNotifier` and `LiveNotifier` in application, the hub in `infrastructure/live`, the handler with headers, heartbeat, lifetime, write deadline, the signal after commit in lobby writes, the shutdown rule, the startup info line. Tests: a signal only after commit (a denied write sends nothing); a leaver gets nothing from the next change; a member query failure closes all streams; a full buffer closes that stream; lifetime with a fake clock; heartbeat; shutdown closes streams. | backend-expert | none |
| L-2 | Gateway route `GET /api/live-updates` (session), write deadline cleared, unbuffered flush (or `FlushInterval` -1), base context cancel on shutdown. Test with a fake upstream that sends a signal and checks that it arrives before the upstream ends, and that a shutdown ends the stream. | backend-expert | L-1 |
| L-3 | Edge location `/api/live-updates` with `proxy_buffering off` and `proxy_http_version 1.1`. Smoke test: two clients through edge; a change by one reaches the other in under 5 seconds. Comment in `infra/compose.yaml`: one replica of calendar. | devops-expert | L-2 |
| L-4 | Frontend module `live`: a provider with the source port and the EventSource adapter (as `ApiProvider`), visibility handling, the paused notice (text in the i18n catalog, wording by the UI expert), reload on signal and on connect, coalescing. Used by the group view and the dashboard (per group). The change marker and the kept state of point 8. Tests with a fake source and fake timers: hidden closes the stream; visible reloads; error shows the notice; no change means no re-render. Marker on a changed row only, not on the first load, ends after `changeMarkerDuration`; with reduced motion no animation and the same end time; a reload keeps typed text in an open form, the scroll position, the chosen view and the chosen day. | ui-ux-expert | L-1 |

## Not built now (YAGNI)
WebSocket, a message broker, LISTEN/NOTIFY (only the upgrade path), per-group streams, data in the stream, last-event-ID replay, a stream cap per user, a polling fallback, presence.

## Alternatives considered
- **Polling every 3 seconds.** The least code, but about 10 log lines per second on an SD card and constant load while nothing changes. Rejected.
- **WebSocket.** Bidirectional, not needed; an upgrade through gateway and edge. Rejected.
- **A message broker or queue.** A new external service for one instance. Rejected (CLAUDE.md, rules for asynchronous communication).
- **Data in the stream.** Lobby data would be sent outside the authorization of the handlers, and a removed member would need a stream change. Rejected.
- **One stream per group.** Joins and leaves would change the stream set. One stream per tab, with membership checked at each change, is simpler.
- **Membership checked per stream on each signal.** One query per open stream per change, so 15 tabs mean 15 queries per change on a 5-connection pool. Rejected for the one query per change of point 4.
- **LISTEN/NOTIFY now.** A listener connection with reconnect handling, with no benefit while there is one instance. Kept as the upgrade path.

## Open questions
- None open. The change marker duration is the UI expert's (REQ-0017 ASSUMPTION). Amendment 2026-12-01, point 11 is closed.

## Amendment 2026-12-01 (architect check against the code before build)

Checked against `main` at f3a4737. The design holds: SSE, a signal without data, one in-process hub, membership checked at each change, subscribe before the headers. What was stale is corrected here. Where this section and an earlier point differ, this section wins.

**1. Screens that show lobbies.** Replaces "the dashboard (per group)", "the chosen day" and "week view" in points 8 and L-4. Home (`features/dashboard`) is the Next up band and the running order of all the user's groups (ADR 0028). The Group view has the Line-up (`LobbyList`, List view) and the Calendar view (`LobbyCalendar`, running order). The lobby page (`LobbyDetailPage`) is a screen of its own and is in scope (REQ-0017 "specific changes"). The Group list (`/groups`) does not subscribe: REQ-0024 (DECISION, 2026-11-13) excludes it, and it is later and more specific than REQ-0017's "any screen that shows a lobby" (ADR 0025 point 5 says the same). The day selection is gone (REQ-0029). The state to keep is the view (`view` in `Lobbies`, not saved) and the week (`weekStart` in `LobbyCalendar`).

**2. Signal sources.** The lobby writes that send a signal are the eight methods of `application/lobbies.go`: Create, Delete, Join, SetGame (`PUT .../game`), SetMode, SetActivity, ClearActivity and Leave. Also `Memberships.Leave` when it removes the leaver's player rows (`RemoveLeaverData`): the other members see those lobbies change. Not sent: MakeAdmin, invite links, group create and delete, the game list.

**3. Hook and member query.** The port is `GroupChangeNotifier` (`GroupChanged(ctx, groupID)`), implemented by `LiveNotifier` in `application/live.go`. Two wirings, both after the commit:
- Lobby writes: a decorator `signalAfterCommit[T]` in `application/live.go`, wrapped in `main.go` around `store.Lobbies()`. `LobbyRepository` is used only by lobby writes, so every call through it is a write. `WithLockedGroup` returns after the commit (`withGroupLock` and `inTx`), so the decorator signals only when the write returned no error.
- Leave: `Memberships.Leave` calls the notifier itself after `WithLockedGroup` returns nil. Not the decorator: the same locker serves `MakeAdmin`, which must not signal (point 2).

The notifier reads member IDs through the port `MemberIDReader` (`GroupMemberIDs`: one query `SELECT user_id FROM group_members WHERE group_id = $1`, in the postgres `groupRepo`). `GroupReader.Members` is not used: it runs two queries in a snapshot (members and preferred game roles). The notifier runs with `context.WithoutCancel(ctx)` and a 2-second timeout, so a client that disconnects just after its commit does not fail the query. The write waits for the notifier, at most 2 seconds. Its answer does not change if the notifier fails. A failed member query still closes all streams (point 4 of the ADR).

**4. Lifetime at shutdown.** Gateway: `listen` registers `server.RegisterOnShutdown`, which closes a channel when `Shutdown` starts. The live route is wrapped by a small middleware that cancels the request context when that channel closes. So only the stream handlers end, and `Shutdown` still drains the ordinary requests. `NewRouter` receives the channel. Calendar: `live.NewHub(ctx)` closes all subscriptions when ctx ends, the same pattern as `cache.RunSweeps(ctx)`. Calendar's `listen` does not change.

**5. Contract and handler.** The path is the operation `streamLiveUpdates` in `api/calendar/openapi.yaml`. The strict server generates the route, so `requireUserID` (401) applies without a second check. The generated response for `text/event-stream` gets a hand-written visit method in `transport/live_updates.go`. It clears the write deadline with `http.NewResponseController`, subscribes, writes the headers, flushes, and then loops over the subscription. If codegen cannot express the response, point 15 applies. The gateway route is in the same PR as the contract, because `TestRouteTableMatchesTheContracts` fails when one of them is missing.

**6. Reload call.** The live path calls `refresh()` of `useLoad`, never `reload()`. `refresh` keeps the value on screen. `reload` sets the state to loading, which replaces the lobby views and unmounts what is inside them. Home's `loadedAt` in `Dashboard.tsx` is taken once at first render; a reload takes the time again.

**7. Consumers.** Module `frontend/src/live/`: one `LiveProvider` in the logged-in app, so one EventSource per tab, closed while the page is hidden. A screen subscribes with the group IDs it shows (`useGroupChanges(groupIds, onChange)`). A signal for another group is ignored. Each screen reloads:
- Home: the IDs of `useMyGroups`; reload its lobbies (`useDashboardLobbies`).
- Group view: `upcoming.refresh()` only. A lobby signal does not change the group, its members or its feed; ADR 0020 adds the feed refetch.
- Lobby page: `refresh()` of `useLobby`. A lobby deleted during a live update shows `lobbyGone` ("The lobby no longer exists", REQ-0005, as in `LobbyMembership.tsx`), not the page's usual `lobbyNotFoundHeading`, as REQ-0017 requires.

**8. Known limit: one calendar replica (replaces the end of point 13).** `shortcut: live updates are in-process in calendar; the 5-second target holds for one calendar replica only, and nothing enforces one replica (docker compose up --scale calendar=2 works silently), upgrade to LISTEN/NOTIFY before running more replicas`. With two replicas a client misses signals from the other replica until its stream ends, at most 10 minutes later. No data is lost: every change is stored and every reload shows it. Compose keeps one replica (ADR 0008, one node). This limit belongs to calendar's hub. It is not an exception to the container rule: the containers run, only the live updates are late.

**9. Edge (replaces point 12's location).** One location in `infra/edge/app.inc` for both modes: `location = /api/live-updates` with `proxy_pass $gateway_upstream;`, `proxy_buffering off;` and `proxy_http_version 1.1;`. No `proxy_set_header` in it: a location that has one takes no `proxy_set_header` from the server block, so one here would drop the `X-Forwarded-For`, `X-Forwarded-Proto` and `X-Forwarded-Host` of the server block (ADR 0009). Nginx's default `Connection close` stays; it is harmless for one long response. No `limit_req`, and no `add_header` in it: an `add_header` in a location replaces the inherited security headers (the note in `app.inc`). The Pi host block gets the same location as an operator step (L-2).

**10. Delivery in small PRs (replaces the table).** Letters are kept so that ADR 0020 references still hold.

| PR | Scope | Owner | Needs |
|---|---|---|---|
| L-1 | Calendar and gateway in one PR. Calendar: contract path and the regenerated `transport/gen/publicapi` (oapi-codegen); `application/live.go` (`LiveNotifier`, `MemberIDReader`, the hub port, `signalAfterCommit`); `infrastructure/live` (hub with the context lifecycle, subscriptions by user ID, buffer 16, heartbeat, lifetime from the clock port); postgres `GroupMemberIDs`; `transport/live_updates.go`; the constructor change `NewMemberships(locker, clock, notifier)` with its callers and tests; the `main.go` wiring at lines 216 to 219 (`NewLobbies` with the `signalAfterCommit` decorator, `NewMemberships` with the notifier) and the startup line. Gateway: route `GET /api/live-updates` (session), write deadline cleared, flush, the shutdown middleware of point 4. Tests: `application/live_test.go`: `TestDeniedWriteSendsNothing`; `TestLobbyWriteSignalsOnceAfterCommit` (fake locker runs fn and returns nil); `TestNonMemberGetsNoSignal`; `TestLeaverGetsNothingFromNextChange`; `TestMemberQueryFailureClosesAllStreams`; `TestNotifierTimeoutDoesNotFailWrite`. `application/memberships_test.go`: `TestLeaveSignalsOnlyOnSuccess`; `TestMakeAdminSendsNothing`. `infrastructure/live/hub_test.go`: `TestFullBufferClosesThatStream`; `TestLifetimeEndsStreamAtFakeClock`; `TestHeartbeatEvery25Seconds`; `TestContextEndClosesAllSubscriptions`. `transport/live_updates_test.go`: `TestLiveUpdates401WithoutUserID`; `TestLiveUpdatesHeaders`; `TestFirstBytesBeforeFirstSignal`; `TestWriteDeadlineCleared` (server WriteTimeout shorter than the stream). Postgres integration test: `TestGroupMemberIDs`; `TestSignalSeesCommittedLobby`. Gateway `router_test.go`: `TestLiveUpdatesDeliversSignalBeforeUpstreamEnds`; `TestShutdownEndsStreamsAndDrainsOrdinaryRequests`; `TestRouteTableMatchesTheContracts` passes. | backend-expert | none |
| L-2 | `infra/edge/app.inc`: the location of point 9. `make nginx-test` checks the location in both renders. `infra/README.md` line 65 ("not added yet") is corrected: the host block gets the location as an operator step, with `proxy_buffering off;`, `proxy_http_version 1.1;` and `proxy_set_header Connection "";`. The host block may keep `Connection ""`, because it sets `Host` and `X-Forwarded-For` in that same location itself; the README says so, so the two stay together. `make nginx-test` also checks the rendered edge (`nginx -T`, both modes): the live location has `proxy_buffering off` and no `proxy_set_header` of its own, so the server block's forwarded headers reach it. | devops-expert | L-1 deployed |
| L-3 | Comment in `infra/compose.yaml` on `calendar`: one replica, and why (point 8). Smoke test through edge with two clients: a change by one shows at the other in under 5 seconds. | devops-expert | L-2 |
| L-4 | Frontend `frontend/src/live/`: source port `LiveSource`, EventSource adapter, `LiveProvider`, `useGroupChanges`; visibility; coalescing (300 ms); paused notice (text in the i18n catalog, wording by the UI expert); reloads of point 7; change marker and kept state. Tests with a fake source and fake timers: hidden closes the stream, visible reconnects and reloads once; an HTTP error shows the notice and retries after `liveRetryDelay`; a signal for another group does not reload; a reload keeps the Create frame text, the view, the week and the running order position (same mounted node); a reload with no change re-renders no row (`unchangedLobbiesNotRerendered` in `Lobbies.live.test.tsx`: no flicker, no scroll change on the lobby screens); the marker is on the changed row only, not on the first load, and ends after `changeMarkerDuration`; reduced motion gives the same end time without animation; the lobby page of a deleted lobby shows `lobbyGone`. Test names (files in `frontend/src/live/` and `features/`): `LiveProvider.test.tsx`: `hiddenClosesStream`, `visibleReconnectsAndReloadsOnce`, `httpErrorShowsPausedNoticeAndRetries`, `restoredConnectionHidesPausedNotice`, `signalForOtherGroupIsIgnored`, `signalsWithinWindowCoalesce`. `LobbyDetailPage.live.test.tsx`: `playerListAndCountUpdate`, `fullLobbyShowsNoFreeSpot`, `deletedLobbyShowsLobbyGone`. `Dashboard.live.test.tsx`: `nextUpAndThisWeekUpdate`, `endedOrMovedLobbyLeavesScreen`, `runningOrderScrollKept`. `Lobbies.live.test.tsx`: `lineUpAndCalendarUpdate`, `createFrameTextAndViewKept`, `severalChangesShowEachLobbyOnce`, `unchangedFeedNotRerendered`, `changeMarkerOnChangedRowOnly`, `firstLoadHasNoMarker`, `markerEndsAfterDuration`, `reducedMotionSameEndTime`, `ownChangeShowsChangeMarker`. A non-member gets nothing: `TestNonMemberGetsNoSignal` (L-1). | ui-ux-expert | none for unit tests; L-1 for end to end |

**11. DECISION (user, 2026-12-01): the Change marker also shows on a lobby the viewer changed himself.** The viewer's own change sends the signal to the viewer's own screens too, and the marker is shown the same way. No change is tracked per action.

**12. Logout and reconnect load.** After logout an open stream keeps delivering group IDs for up to 10 minutes. Accepted, because a signal is metadata only: it says that a group had a change, the membership is checked at each change, and no lobby data is sent. Ending the stream on logout would need a session check on each signal, which the design avoids. The reconnect reloads (one per stream every 10 minutes, about 2,160 per day for 15 tabs) are extra requests and are not in the log estimate of point 14.

**13. Known limits in the test plan.** Names for the REQ-0017 criteria are in the table of point 10 (L-1 and L-4). The GroupMemberIDs integration test is required. "A successful write signals once, after the commit" is tested in two ways: a fake locker that runs fn and returns nil (application), and a real database integration test `TestSignalSeesCommittedLobby` in `postgres_integration_test.go`, where the signal handler reads the lobby back and finds it.

**14. Build deviations (L-1, recorded 2026-12-02; code on branch `live-l1-calendar-gateway`).** Each one replaces the point it names. Reviewed and accepted.
1. **First bytes (point 6).** The stream opens with a `: keep-alive` comment line. `httputil.ReverseProxy` passes the response headers on only with the first body bytes, so without it the open event would wait up to 25 seconds. Test: `TestFirstBytesBeforeFirstSignal`.
2. **Lifetime (point 6).** One shared 25-second ticker per hub checks each stream's lifetime at its heartbeat. A stream ends between 10:00 and 10:25 after it opened; the contract says "about 10 minutes".
3. **No `FlushInterval` change (point 9).** Go 1.27.3 flushes `text/event-stream` responses itself. Test: `TestLiveUpdatesDeliversSignalBeforeUpstreamEnds`.
4. **Per-write deadlines (points 9 and 10).** Calendar sets `liveWriteTimeout` (10 seconds) before each write and flush (`TestStalledClientEndsTheStream`). The gateway `streaming` middleware wraps the writer in `boundedWriter` with `streamWriteTimeout` (10 seconds) before every write (`TestStreamWritesGetTheirOwnDeadline`). A stalled client cannot hold a stream or `Shutdown`.
5. **Gateway access log (point 9).** The line of the live route is written in a defer, so a cut stream still logs its line. `http.ErrAbortHandler` keeps the status; any other panic logs 500 and is re-panicked. Ordinary routes log as before, except that an aborted or panicked response now gets a line.
6. **Calendar shutdown (point 11).** The hub closes the subscriptions on `ctx.Done` concurrently with `server.Shutdown`, not strictly before it. Shutdown still waits for the handlers, which return when their subscriptions close.

## Amendment 2026-12-05 (review of PR L-4, frontend)

Four frontend rules were decided in review of the live updates screens (points 1 to 3 in the review of L-4, point 4 in the review of a failed refresh). Where this section and an earlier point differ, this section wins. Its wording for REQ-0017 is for the product owner; the requirement is not changed here.

**1. Paused notice after a broken connection (replaces point 7, the sentence "A stream error shows the paused notice until the stream opens again").**
- A refused stream (an HTTP error, after which EventSource closes itself) shows the Paused notice at once. It is tried again after `liveRetryDelay` (30 seconds) or when the page is shown again, as before.
- A stream error that the browser recovers from by itself (EventSource reconnects) shows the Paused notice only if the stream is not open again within `pausedNoticeDelay` (10 seconds). The server ends every stream after about 10 minutes (point 14.2) and the browser reopens it within a few seconds (Chrome about 3 seconds, Firefox 5). Without the delay the notice would flash every 10 minutes. The notice is removed when the stream opens.
- The constant is `PAUSED_NOTICE_DELAY_MS` in `frontend/src/live/liveTiming.ts` (10 000).
- Why accepted: the planned end of a stream is not a loss for the member, and the delay is one timer with no change of contract or server. Rejected alternative: an explicit end event from the server, which would change the contract and the hub for the same effect.
- Tests: `briefInterruptionShowsNoNotice` (interruption, restored within 10 seconds, no notice), `interruptionOverDelayShowsNotice` (not restored after 10 seconds, notice shown, removed on open). `httpErrorShowsPausedNoticeAndRetries` stays.

**2. Full lobby (new rule; point 7 does not cover it).**
- A lobby that is full (`playerCount` at `maxPlayers`) and whose viewer is not a player keeps its Join control in place and shows the visible text "No free spot" beside it. The control is marked `aria-disabled="true"`, not `disabled`, and looks disabled (the same look as `disabled`, through the `aria-disabled:` variant of `Button`).
- Why not text in place of the control (the build as found on 2026-12-05): when a lobby fills during a live update, the focused Join control would be removed and focus would fall back to the top of the page. A `disabled` button leaves the focus order, so a keyboard or screen reader user loses the control and its state. `aria-disabled` keeps the control focusable and tells assistive technology that it is unavailable.
- A click on the control is still sent. The server refuses it with `lobby_full`, and the answer is shown in the Alert (REQ-0005, REQ-0017). The client does not refuse the click itself, so there is one place for the rule.
- A player still sees Leave. The Ended rule comes first and is unchanged. The Next up band follows the same rule, since it uses `LobbyMembership`.
- Test: `fullLobbyShowsNoFreeSpot` asserts the text, the `aria-disabled` control, and that a player sees Leave in place of it.

**3. Lobby not found after it was shown (replaces point 7's last bullet and the rule "shows lobbyGone" for a deletion during a live update).**
- A lobby that was loaded on the lobby page and is then not found shows `lobbyGone` ("The lobby no longer exists") when its end time has not passed. The cause can be a deletion seen during a live update, a deletion seen while leaving, or a refresh of any kind.
- When its end time has passed, the page shows the not-found view with `lobbyNotFoundHeading` and `lobbyNotFoundText` ("This lobby does not exist, or it has already ended."). The server answers an ended lobby with `lobby_not_found` (`api/calendar/openapi.yaml`, GET lobby), so the page cannot tell an end from a deletion. It knows the end time, and "no longer exists" would be false for an ended lobby.
- A lobby never loaded on this page shows `lobbyNotFoundHeading` (unchanged).
- Implementation: the page keeps the end time of the last loaded lobby and compares it with the current time when the not-found answer arrives. The current build shows `lobbyGone` for every not-found after a load, which is wrong for an ended lobby.
- Test: `deletedLobbyShowsLobbyGone` (existing) and `endedLobbyShowsNotFoundText` (new).

**4. A failed refresh (replaces point 7's rule that a refresh which cannot reach the server keeps the value, and the `useLoad` rule of the same kind).** A refresh after a write and a live reload are different cases, so `useLoad` gets two functions with one rule each.

- **`refresh()`: after a write.** Used after a save, join, leave, create, game change, admin change or invalid-role reload (the callers in the table below). Any failure shows the failed state with `ErrorAlert` and its retry. The data is not kept: the write has succeeded, so the screen must say that the reload failed, and stale data would not say so. The Paused notice is not used here.
- **`refreshLive()`: only for a signal of `useGroupChanges` or a stream reconnect.**
  - A refusal (HTTP 4xx, `isServerAnswer`) replaces the value at once, on every screen. A refusal is the server's answer that the viewer may no longer see the data (a deleted lobby, a membership that ended), so kept data would be wrong. Point 7's last bullet and REQ-0017's "a non-member gets nothing" both hold.
  - A network error (status 0) or a 5xx keeps the value and sets `stale` to `true`. The value stays on screen; the Paused notice shows for the screen (see below).
  - If the screen shows no value (loading or failed), a live reload that fails shows the failed state, as before. There is nothing to keep.
  - Unauthenticated: unchanged, handed to `onUnauthenticated`.
- **`stale`.** `useLoad` returns `stale`, and so do the wrappers that take live reloads: `useLobby`, `useUpcomingLobbies` and `useDashboardLobbies` pass it through unchanged. It is set in the same update as the outcome it describes, so no render shows kept data without the notice. It is cleared by the next load, of any outcome. The next stream open is a live reload, so a stale screen catches up at the latest when the stream reconnects (point 14.2, about 10 minutes). There is no retry timer.
- **Paused notice.** `PausedNotice` takes the prop `stale` and shows its existing text when `paused || stale`. The screens with a live subscription pass their `stale`: `Dashboard`, `Lobbies` (Line-up and Calendar view) and `LobbyDetailPage`.
- **Where the rule lives.** Only `useLoad` decides keep or replace. No hook or screen checks `status` for that. `useLobby` keeps its existing mapping by error code (`lobby_not_found`, `group_not_found` give `notFound`), which is already the authority for "not found". It needs no status mapping, so the lobby 404 is not mapped by status.
- **Error handling (CLAUDE.md).** The kept value is the named case of REQ-0017 (a lost connection keeps the last data). The error is not dropped: it is shown to the viewer by the notice, and the notice is the only outcome. No browser-side log, as for other API errors in `httpApiClient.ts`.
- **Staleness is bounded.** A stale screen stays stale only while the server cannot answer. A change signal or the next stream open reloads it.

**Call sites** (the implementer applies this table; a call not listed keeps its current function):

| Call | Function |
|---|---|
| `Dashboard`: `useGroupChanges(groupIds, …)` | `refreshLive` |
| `Dashboard`: `onChanged` of the lobby content | `refresh` |
| `Lobbies` (Group view): `useGroupChanges([groupId], …)` | `refreshLive` |
| `Lobbies`: `handleCreated` | `refresh` |
| `LobbyDetailPage`: `useGroupChanges([groupId], …)` | `refreshLive` |
| `LobbyDetailPage`: `onMembershipChanged` | `refresh` |
| `usePreferredGameRoles`: reload after `invalid_game_role` | `refresh` |
| `useGameAdmin`: reload after a game change | `refresh` |
| `Pages.tsx` `useGroup` `onRefresh` (Group view, not live) | `refresh` |

**Ruling for the implementer (verbatim).**
1. `useLoad` returns `state`, `reload`, `refresh` (write rule: any failure but a refusal shows the failed state), `refreshLive` (live rule: a refusal replaces; a network error or 5xx keeps the value and sets `stale`) and `stale`.
2. `useLobby`, `useUpcomingLobbies` and `useDashboardLobbies` return `refreshLive` and `stale` too. `useLobby` keeps its error-code mapping and gets no status mapping.
3. `PausedNotice` takes `stale` and shows its text when `paused || stale`. The live screens pass `stale`.
4. The live subscriptions in the table use `refreshLive`; all other callers use `refresh`.
5. The test at `useLoad.test.tsx` "keeps the shown value when a refresh cannot reach the server (REQ-0017)" becomes `liveRefreshKeepsValueWhenServerUnreachable`, on `refreshLive`.

**Tests (the frontend must have these names).**
- `frontend/src/hooks/useLoad.test.tsx`:
  - `liveRefreshKeepsValueWhenServerUnreachable`: status 0 on `refreshLive` keeps the loaded value and sets `stale`.
  - `liveRefreshKeepsValueOn5xx`: 503 on `refreshLive` keeps the value and sets `stale`.
  - `liveRefreshReplacesValueOn4xx`: 404 on `refreshLive` shows the failed state with the error.
  - `liveRefreshClearsStaleOnNextLoad`: a failed live reload then a successful one clears `stale`, also when the new value equals the shown one.
  - `liveRefreshOnFailedStateShowsError`: no value to keep, so the failed state shows.
  - `refreshShowsErrorWhenServerUnreachable`: status 0 on `refresh` shows the failed state, not the old value.
  - `refreshShowsErrorOn5xx`: 503 on `refresh` shows the failed state.
  - `refreshReplacesValueOn4xx`: the existing "shows the server's refusal of a refresh, e.g. a deleted lobby" test, on `refresh`.
- `frontend/src/live/PausedNotice.test.tsx`: `showsTextWhenStale`; `emptyWhenLiveAndNotStale`.
- `frontend/src/features/dashboard/Dashboard.live.test.tsx`: `failedLiveReloadKeepsLobbiesAndShowsNotice`; `noticeClearsOnNextLoad`.
- `frontend/src/features/lobbies/Lobbies.live.test.tsx`: `failedLiveReloadKeepsLineUpAndShowsNotice`.
- `frontend/src/features/lobbies/LobbyDetailPage.live.test.tsx`: `failedLiveReloadKeepsLobbyAndShowsNotice`; `deletedLobbyShowsLobbyGone` stays (the 4xx path).
- Write path: `frontend/src/features/lobbies/LobbyDetailPage.test.tsx`: `failedReloadAfterJoinShowsError` (join succeeds, the reload gets 503: the error alert shows, no old lobby, no notice); `frontend/src/features/dashboard/Dashboard.test.tsx`: `failedReloadAfterCreateShowsError`.

**REQ-0017 wording (for the product owner, not changed here).** Replace the sentence "A lost connection shows a notice and keeps the last data." with: "A lost connection, or a reload after a change that fails with the server unreachable or with a server error, keeps the last data and shows the paused notice until the screen loads again. A refusal by the server, such as a lobby that was deleted or a membership that ended, replaces the data at once. A reload after the viewer's own save that fails shows an error with a retry instead of the old data."

**Glossary (architect, follow-up, not changed here).** `Paused notice` in CLAUDE.md now also covers a failed live reload that keeps the data. `Refresh` (write) and `live reload` are two different rules; the glossary should name them when the architect next edits CLAUDE.md.

**Consequences.** The reviewer's BLOCKER is resolved: a failed write reload is visible as an error, and a failed live reload is visible as the notice. The 4xx rule applies to all screens once, in `useLoad`, so no hook needs its own status code. Two functions instead of a flag keep each call site readable: a call says what it is.

**Alternatives considered.**
- **Keep the value on every failed refresh and show the notice for writes too.** Rejected: the notice means live updates are paused, which is not true after a failed save reload. The notice would also be shown on a screen where the user just saved.
- **Keep the value on writes and show an inline message beside it.** Rejected: a second message type on every screen, and the data is stale in the screen the user just changed. The error state with retry is one existing component.
- **Map the lobby 404 by status in `useLobby`.** Rejected: the keep or replace rule is then in two places, and the status says less than the error code the hook already maps.
- **Retry a failed live reload on a timer.** Rejected for now: the next stream open (within about 10 minutes) and any signal already retry, so a timer adds code for no gain.
- **Replace the value on every failed live reload, as a 4xx does.** Rejected: a 5xx or a dropped stream would clear the screen, which REQ-0017 forbids.

## Amendment 2026-12-08 (L-3: the two-client check is manual after deploy)

The L-3 smoke test cannot log in, so its two-client check cannot run in the smoke test. Point 12 and the L-3 row of Amendment 2026-12-01, point 10, are changed as below. Where this section and an earlier point differ, this section wins.

**1. Decision.** The "two clients through edge" check of L-3 is a manual check after deploy (section "Manual check after deploy" below). No automated two-session test is built. The smoke test (`infra/smoke-test.sh`) keeps the edge checks: the location config of `/api/live-updates` (`proxy_buffering off`, `proxy_http_version 1.1`, no `limit_req`, no `proxy_read_timeout`) and an anonymous request to `/api/live-updates` through edge, which gets 401.

**2. Why.** A two-client test needs two logged-in sessions. The smoke test has no login. Getting a session without Discord would need either a test login path in `auth`, a second way to get a session in the service that guards login, or a smoke test that writes session rows into the `auth` database, which no service may do (CLAUDE.md, own data). That is a security risk for one check, so it is not built (YAGNI). The rest of the path is tested automatically: the signal after commit, the membership rule, the hub, the gateway stream and its flush (Amendment 2026-12-01, point 13 and point 14.3). What only a real run with a logged-in stream through the real edge shows is the manual check.

**3. Record (DECISION/record, user, 2026-12-08).** The user ran the two-browser check below on 2026-12-08 against the deployed app and confirmed that live updates work. The time from change to display was not recorded. The next manual check records it.

**4. Consequences.**
- A break in the logged-in stream that the edge checks and the unit tests do not catch is found by the manual check after deploy, not by the pipeline.
- The most likely cause of a broken stream, buffering or a limit at the edge, is still caught by the smoke test at deploy.
- The first bullet of Consequences ("The DevOps smoke test checks it through edge with two clients") and its fourth bullet ("the smoke test catches this at deployment") are replaced by the manual check. Point 12 ("The smoke test covers it (L-3)") means the edge checks of point 1 above.

**5. Alternatives considered.**
- **Automated two-session test with a test login path in `auth`.** Rejected: a second way to get a session without Discord, for one check.
- **Automated test that inserts sessions into the `auth` database.** Rejected: a service would write another service's data, and the smoke test would need database access.
- **No check of the logged-in path.** Rejected: it is the only check of the real stream through edge.

## Manual check after deploy

**When.** After each deploy that changes the live updates path: the edge location of `/api/live-updates` (`infra/edge/app.inc` or the Pi host nginx block), the gateway or calendar live route or hub, or the session handling in `auth`. Also after the first deploy of L-2 and L-3.

**Who and what.** One person with two Discord accounts that are members of the same group on the deployed host. Two members, not one account in two windows: the viewer's own change also shows the Change marker (Amendment 2026-12-01, point 11), so the check must use a second member.

**Steps.**
1. Open the deployed app in two browsers, or in one normal window and one private window. Log in as two different members of the same group.
2. Both open the same group's Group view. Wait a few seconds. The Paused notice must not show.
3. In the second browser, create a lobby in the group, or join an open lobby of it. Start the timer at the click.
4. In the first browser, without reloading the page, the lobby appears in the Line-up within 5 seconds, with the Change marker on its row.
5. Record the date, the deployed version, the seconds measured and pass or fail in the deploy notes.

**If it fails.** Check in this order:
1. In the browser's network tab, the request `GET /api/live-updates` on the first browser stays open with `text/event-stream`, and after step 3 a `groupChanged` event arrives. A `: keep-alive` line comes about every 25 seconds (Amendment 2026-12-01 point 14.1, point 6 of this ADR). If the request closes at once or returns an error, check step 2. If it stays open and the event arrives but the list does not change, the fault is in the frontend (`frontend/src/live/`, UI/UX expert), not in infra.
2. Edge location: `proxy_buffering off;`, `proxy_http_version 1.1;` and no `limit_req` on `/api/live-updates` in `infra/edge/app.inc` (run `make nginx-test`), and in the Pi host nginx block (the L-2 operator step in `infra/README.md`; check with `nginx -T`). Amendment 2026-12-01, point 9.
3. One calendar replica: `docker compose ps` shows one `calendar` container (Amendment 2026-12-01, point 8). The calendar log has the startup line `live updates run in process: run one calendar instance`.
