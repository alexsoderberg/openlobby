# 0018. Discord avatars: picture stored at login, served to members by calendar
Status: Accepted (2026-12-01)
Amended 2026-11-21 by ADR 0028 (REQ-0029, running order redesign): see the Amendment 2026-11-21 section at the end of this file.
Amended 2026-12-01 (architect check against the code before build): see the Amendment 2026-12-01 section at the end of this file. Where it conflicts with an earlier point of this file, the amendment wins.
Requirement: REQ-0016 (F-029).
Amends: ADR 0003 (auth owns the picture bytes), ADR 0005 (the rule "Avatar is not fetched" is replaced), ADR 0002 (one new route, to `calendar`). Introduces one external endpoint, Discord's image CDN, which is a new external dependency and therefore needs this ADR.

## Context
- REQ-0016: a person's Discord picture is shown wherever their name is shown, with no opt-out. The picture is taken at login and changes at the next login. A removed picture gives initials. A picture that cannot load gives initials and no error. The Next up card shows no names and no pictures. Group icons stay initials (REQ-0012).
- DECISION (user, 2026-11-10): a picture is served only when the viewer and the picture's owner share a group now. A viewer always sees their own picture. This overrides REQ-0016's "last one known" for members who have left (see Consequences).
- `auth` owns identity and stores only the display name today (`users`, ADR 0003). ADR 0005 excluded avatars as YAGNI. Calendar gets names from `auth` on each read through `POST /internal/users/lookup` and keeps no copy (ADR 0003).
- `auth` has no group data. Membership is owned by `calendar` (ADR 0003, ADR 0004). If `auth` had to ask `calendar` for membership on each picture, and `calendar` asks `auth` for names, the two services would call each other at runtime.
- The gateway is the only public entry and sets the identity headers (ADR 0002). Services trust those headers only.
- Privacy: if the browser loads the picture from Discord's CDN, Discord learns each viewer's IP address, a content security policy must allow Discord's host, and a Discord URL would enter the API contract.
- Load: a Raspberry Pi 5 with 8 GB (ADR 0008). A picture at 128 px is a few kilobytes.

## Decision

**1. Storage: `auth` keeps the bytes.** `users` gets no image column. A new table holds them:

```sql
CREATE TABLE user_avatars (
    user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    image   bytea NOT NULL CHECK (octet_length(image) BETWEEN 1 AND 65536)
);
```

Migration `0002_user_avatars.sql` (goose, `down` drops the table). The limit 65536 mirrors the named constant `maxAvatarBytes` in `auth`. The table is provider-neutral: no column names a provider. The runtime role gets DML through the default privileges of `infra/postgres/init`, which cover tables; no sequence is used.

**2. Login (ADR 0005, step 3) takes the picture.** After the user row is created or updated:
- `ExternalIdentity` gets `AvatarRef`, the provider's picture reference, empty when the user has no picture. The Discord adapter maps the `avatar` field of `/users/@me`. The scope stays `identify`.
- `AvatarRef` empty: the `user_avatars` row is deleted. The user sees initials.
- `AvatarRef` set: the application calls the port `AvatarSource.Fetch(ctx, identity) ([]byte, error)`. The Discord adapter requests the 128 px image from the CDN with the named timeout `avatarFetchTimeout` (3 seconds). It accepts only `Content-Type: image/png` and at most `maxAvatarBytes`.
- The application then checks the PNG signature (the 8 bytes `89 50 4E 47 0D 0A 1A 0A`) with the domain rule `domain.IsPNG`. Bytes that are not a PNG are refused. This is the validation at the boundary, where external bytes enter.
- On success the row is upserted. On any failure (timeout, error status, wrong type, too large, not a PNG) the login still succeeds, the stored picture stays unchanged, and a warning is logged with the request ID and no URL. REQ-0016 names this fallback. The next login tries again.

**3. Access and delivery: `calendar` serves the picture to members.**
- Public route `GET /api/users/{userId}/avatar` (operation `getUserAvatar`, in `api/calendar/openapi.yaml`). The gateway checks the session and routes to `calendar`.
- Calendar application use case `Avatars.Picture(ctx, viewerID, ownerID, ifNoneMatch)`:
  a. `viewerID == ownerID`: allowed.
  b. Otherwise the port `SharesGroup(ctx, viewerID, ownerID) (bool, error)`, implemented in the postgres adapter by an `EXISTS` self join on `group_members` (both sides use the primary key or `group_members_user_id_idx`). Not a shared group: 404 `avatar_not_found`, the same answer as for no picture, so no group information is revealed.
  c. The port `PictureSource.Fetch(ctx, ownerID, ifNoneMatch)`, implemented by the `authclient` adapter, calls `auth`'s internal endpoint (point 4).
  d. The answer: 200 with the bytes, 304 when `auth` answers 304 for the tag, 404 when `auth` has no picture, 503 `service_unavailable` when `auth` does not answer (fail closed: no picture, and the browser shows initials).
- Internal endpoint in `auth`, `GET /internal/users/{userId}/avatar` (operation `getUserAvatarInternal`, in `api/auth/internal.yaml`). No session and no membership check, because `auth` has no group data. The protection is the gateway, which answers every `/internal/*` path from clients with 404 (ADR 0002). The `services` network also contains the gateway (ADR 0008), so the network alone does not protect this endpoint. It answers the bytes, the ETag, 304 on a matching `If-None-Match`, and 404 when there is no picture.
- Response headers from `calendar`: `Content-Type: image/png`, `ETag: "<hex SHA-256 of the bytes>"` (quoted, as HTTP requires), `X-Content-Type-Options: nosniff`, and `Cache-Control`:
  - every picture, the viewer's own and other members': `private, no-cache`. The browser revalidates with the ETag on each view. A new picture after login shows at once, and a former member gets 404 at their next view, so no picture stays usable after leaving the group. A 304 carries no body.
- `auth` sets the same `Content-Type`, `ETag` and `nosniff` on its internal answer.

**4. The views get a flag, not a URL.**
- Internal `UserName` (`api/auth/internal.yaml`) gets `hasAvatar` (boolean, required). `POST /internal/users/lookup` computes it with `EXISTS` on `user_avatars` in the same query, so no extra call is made.
- Calendar's port `UserDirectory` returns a profile `{DisplayName, HasAvatar}`.
- Public `UserRef` (`api/calendar/openapi.yaml`) gets `hasAvatar`, optional in the schema and always sent (`x-omitempty: false`, as in ADR 0017). `Member`, `LobbyPlayer` and the feed user (ADR 0020) inherit it.
- In a group view, `UserRef.hasAvatar` is the `auth` flag AND the user is a current member of that group. For member lists and the members of group overviews, every listed user is a current member by construction, so the flag is the `auth` flag. For lobby players the AND rule applies too: the player query sets `Player.IsMember` with an `EXISTS` on `group_members`, so a player who has left the group shows initials. Lobby creators are shown from the member list, so they follow the member rule. For a feed event by someone who has left, it is false, and the line shows initials. The check is one query for the group's member IDs.
- `AuthUser` (`GET /api/auth/me`, `api/auth/openapi.yaml`) gets `hasAvatar`, required in the response. The top bar and the You page use it, with `userId` from the same response.
- The contract carries no URL. The frontend builds `/api/users/{userId}/avatar` from the ID, in one place.

**5. Frontend.** Replaced by Amendment 2026-12-01, sections 1 and 2: `Avatar` gets the picture; there is no `PersonAvatar`.

**6. Content security policy.** No CSP is set today. When one is added it allows `img-src 'self'` and no Discord host. The frontend never loads a Discord URL.

**7. Vendor boundary.** The CDN host and its path format live only in `services/auth/internal/infrastructure/discord`. The domain and application know `AvatarRef` and the bytes. Changing the provider means a new adapter for `IdentityProvider` and `AvatarSource`. The table format is the same for every provider.

**Ports.**
- `auth` (application): `AvatarSource` (used by the login), `AvatarRepository` (`Save`, `Delete`, `Find`), implemented by the postgres adapter. The domain provides `IsPNG`.
- `calendar` (application): `SharesGroup`, `PictureSource`, `UserDirectory` (extended). `PictureSource` is implemented by the `authclient` adapter.

**Dependencies.** The Discord image CDN (`cdn.discordapp.com`) is a new external endpoint, used only by `auth` at login, over HTTPS, through the existing `auth-egress` network. No new Go module: `net/http` only.

ASSUMPTIONS to verify when building:
- The `avatar` field is returned by `/users/@me` under the `identify` scope.
- The CDN returns a PNG at size 128 for animated pictures too (the first frame). The user has decided that animated pictures show their first frame.

## Consequences
- Login can take up to 3 seconds longer when the CDN is slow.
- A picture changed at Discord shows after the owner's next login. A removed picture shows initials after the next login.
- A member who has left the group sees initials, not their last picture. This follows the DECISION above and REQ-0016's "last one known" line is superseded by it. The product owner updates the requirement.
- `auth` stores about 10 KB per user. It is included in the backup of the `auth` database (ADR 0008).
- Cost per picture view, when the browser asks: one gateway session check (`auth`), one `EXISTS` query (`calendar`), one primary key read (`auth`). A group of 15 costs 15 of each per page view, because every view revalidates. The 304 answers skip the body, so the bytes are read only on a changed picture. There is no server-side cache. Shortcut: `shortcut: no server-side picture cache, upgrade with an in-memory cache keyed by owner and ETag if the Pi shows load`.
- A former member's browser asks again at the next view and gets 404, so no picture remains usable after leaving the group.
- A failed fetch at login keeps the old picture. There is no retry during the day.
- No container gains state.

## Delivery in small PRs
Build starts after ADR 0017 is finished (done). The PR table is replaced by Amendment 2026-12-01, section 9.

## Not built now (YAGNI)
Upload or choice of a picture, pictures other than Discord's, a privacy setting, resizing or conversion, a server-side picture cache, a version in the URL, a retry of failed fetches, signed URLs.

## Alternatives considered
- **Browser loads the picture from Discord's CDN.** Discord sees each viewer's IP address, the CSP must allow Discord's host, and a vendor URL enters the API or the frontend. Rejected.
- **Proxy each view to Discord, nothing stored.** Every cache miss is an external call at view time, a Discord outage hits the views, and an old picture file may disappear after a change at Discord, which breaks "the old picture stays until the next login". Rejected.
- **`auth` serves the picture and checks membership by calling `calendar`.** Each view then needs a call from `auth` to `calendar`, while `calendar` already calls `auth` for names: a runtime cycle between two services. Rejected.
- **`auth` serves the picture with no membership check.** Any logged-in user who knows an ID could fetch it. Rejected by the user's DECISION.
- **Membership copied into `auth`.** A second copy of group data (ADR 0003, DRY). Rejected.
- **Store the bytes in `calendar`.** `calendar` does not own identity, and the picture would be a copy of `auth` data. Rejected.
- **A separate image service or a disk cache.** A new service, or state in a container. Rejected (CLAUDE.md, ADR 0008).
- **Signed, expiring image URLs.** A key and token design for a read that the gateway and calendar already authorize. Rejected (YAGNI).

## Open questions
- None for the user. The animated-picture question is answered: the first frame is shown.

## Amendment 2026-11-21 (ADR 0028, REQ-0029)
- The Avatar is a square, not a circle (ADR 0028 section 9). A picture, when it exists, sits in a square box the size of the initials box. The week view and day list named in "Checked" are now the running order and the Next up band (ADR 0028 section 4). Storage and API are unchanged.

## Amendment 2026-12-01 (architect check against the code before build)

Checked against `main` at 26f900b: every port, type, file, endpoint, migration number and contract the ADR names. The design holds. What was stale is corrected here. Where this section and an earlier point differ, this section wins.

**1. One component: `Avatar` gets the picture.** `PersonAvatar` is not built and is not needed. Every current use of `Avatar` is a person (member, player, creator, Top bar, You page), so a second component would only wrap it (KISS, DRY). `Avatar` takes one prop `person` with `userId`, `displayName` and `hasAvatar` (from `UserRef` or `AuthUser`). One prop, not three, because the nine call sites pass the same object (DRY; decided in A-3). With `hasAvatar` it draws the picture from `avatarUrl(userId)` in the same square; without it, or when the image fails (`onError`), it draws the initials. `avatarUrl` is one helper in `frontend/src/api/client.ts`, next to `gameImageUrl` (ADR 0026). Where ADR 0020 (Amendment 2026-11-18), ADR 0026 and ADR 0028 section 16 item 3 say `PersonAvatar`, read `Avatar`. The glossary row "Avatar" in `CLAUDE.md` is updated to match.

**2. Places where a person's name is shown (replaces the list in point 5).** Rule: the picture sits beside every visible person name (REQ-0016).
- Member list, `features/groups/GroupDetails.tsx`: `Avatar` exists; gets `userId` and `hasAvatar`.
- Group card members line, `features/groups/GroupCard.tsx` (F-043, Done): `Avatar` exists with initials only; gets `hasAvatar` from the group overview's `members` (`UserRef`). Missing in point 5.
- Line-up row "Created by", `features/lobbies/LobbyList.tsx` (`lobbyCreatedBy`): text only today; `Avatar` goes before the creator's name. Missing in point 5.
- Lobby page fact "Created by", `features/lobbies/LobbyDetails.tsx` (`creatorName`): text only today; `Avatar` goes beside it. Missing in point 5.
- Lobby player list, `features/lobbies/LobbyDetails.tsx`: `Avatar` exists.
- Invite link creator, `features/invites/InviteLinkList.tsx`: text only today; `Avatar` goes beside it.
- Make group admin Confirm dialog, `features/groups/MakeGroupAdminDialog.tsx`: the heading is one sentence built from `memberName`, so the heading stays text. The picture sits in the dialog before the heading, `aria-hidden`, and not inside the heading string. It is passed as the Confirm dialog prop `lead` (optional ReactNode, drawn before the title; A-3). Placement decided here; ui-ux may change the look, not the rule.
- Top bar, `features/shell/TopBar.tsx`, and You page, `features/profile/ProfilePage.tsx`: `Avatar` exists; `hasAvatar` comes from `GET /api/auth/me`.
- Group feed (F-036): not built (no route and no UI). When built, a feed line uses `Avatar` (REQ-0016).
- Not places: Next up band, running order blocks, This week, Game chips (no person names, REQ-0012, REQ-0021), landing hero (sample people, REQ-0013).
- Reviewer check: `rg -n "displayName|creatorName|memberName" frontend/src --glob "*.tsx" --glob "!*.test.tsx"`. Each hit renders `Avatar` in the same element, or is listed here as text that is not a person.

**3. Calendar port change.** `UserDirectory` today has `DisplayNames(ctx, userIDs) (map[string]string, error)` (`services/calendar/internal/application/ports.go`, line 131). It becomes `Profiles(ctx, userIDs) (map[string]UserProfile, error)` with `UserProfile{DisplayName, HasAvatar}`. Port call sites: `groups.go:98` (inside `withDisplayNames`, renamed `withProfiles`, called at `groups.go:49` and `:82`) and `lobbies.go:52`. The callers take `.DisplayName`. The adapter `infrastructure/authclient/client.go` maps the `UserName` fields. Fakes and tests to change: `groups_test.go:93`, `transport_test.go:135`, and the `DisplayNames` tests of `authclient/client_test.go` (lines 126 to 330, about ten, renamed `Profiles`). All of this is in A-1b.

**4. Gateway.** The `/internal/` block exists (`services/gateway/internal/transport/router.go`, `mux.HandleFunc("/internal/", notFound)`), so the internal path test adds one row and no code. The public route `GET /api/users/{userId}/avatar` (session, `calendarUpstream`) is one row in the route table of the same file.

**5. Auth.** The only migration today is `0001_init.sql`, so the new one is `services/auth/migrations/0002_user_avatars.sql` (embedded by `//go:embed *.sql`, no code change). `discordUser` (`services/auth/internal/infrastructure/discord/discord.go`) has no `avatar` field today; it gets `Avatar string` with `json:"avatar"`. `ExternalIdentity` (`services/auth/internal/application/ports.go`, which holds all auth ports) gets `AvatarRef`; `AvatarSource` and `AvatarRepository` are added there. Login order: the picture fetch runs before the login transaction (`Transactor.InTx`), so a slow CDN does not hold a database transaction. Only the row write is inside it: `storeLogin` (`application/auth.go`, line 136) writes it inside its `InTx`, after `Upsert`, because the foreign key needs the user row. Calendar gets no migration: `0013_goals_and_drop_items.sql` is the last one and avatars add none.

**6. Contracts.** `api/auth/internal.yaml`: `UserName` (line 193) gets `hasAvatar`, and the new operation `getUserAvatarInternal`. `api/auth/openapi.yaml`: `AuthUser` (line 253) gets `hasAvatar`, required. `api/calendar/openapi.yaml`: `UserRef` (line 1824) gets `hasAvatar`, and the new operation `getUserAvatar` with error `avatar_not_found`. The path `/api/users/{userId}/avatar` sits beside `/api/users/me/...` without a clash. `UserRef.hasAvatar` is optional in the schema and always sent (`x-omitempty: false`), so `false` appears in the response. Calendar checks `If-None-Match` before it forwards it: a quoted hex SHA-256 (`"` + 64 hex characters + `"`) is passed on; any other value is dropped and the request is a full fetch.

**7. Caching: ETag, not the version in the URL of ADR 0026.** ADR 0026 puts a version in the URL and sends `immutable`. That is right for game images, which every member may see. A picture is checked per viewer and changes at login, so a version URL with `immutable` would keep a former member's picture in the browser for a year. The picture keeps the ETag and `private, no-cache` of point 3. "A version in the URL" stays in the YAGNI list for this reason.

**8. Vendor boundary, same as ADR 0029.** Calendar and auth serve the bytes from their own origin. A Discord URL never reaches the browser or a contract. The CDN host lives only in `services/auth/internal/infrastructure/discord`.

**9. Delivery in small PRs (replaces the table).** One backend-expert, in order A-1a, then A-1b (with A-2 merged in), one PR each. Then the ui-ux-expert for A-3. No parallel edits to the same files.

| PR | Scope | Owner | Needs |
|---|---|---|---|
| A-1a | `services/auth`. Files: `migrations/0002_user_avatars.sql`; `domain/domain.go` (`IsPNG`); `application/ports.go` (`AvatarRef` on `ExternalIdentity`, `AvatarSource`, `AvatarRepository` with `Save`, `Delete`, `Exists`, `Find`); `application/auth.go` (login rules, `storeLogin` writes, `CurrentUser` sets `HasAvatar`); `infrastructure/discord/discord.go` (`discordUser.Avatar`, hash check, CDN fetch); `infrastructure/postgres/` (repository, `hasAvatar` in the lookup); `transport/internal.go` (`getUserAvatarInternal`); `transport/public.go` (`hasAvatar` in `/api/auth/me`); `application/applicationtest/memory.go` (fake repository); `api/auth/internal.yaml`, `api/auth/openapi.yaml`, generated code. Tests, by name: (1) `migrations`: up and down; the check rejects 0 bytes and 65537 bytes. (2) `IsPNG` unit tests: PNG signature accepted; JPEG bytes, empty input and a 7-byte input rejected. (3) Discord hash check: `hash` and `a_hash` accepted; uppercase, wrong length and `../` rejected, and the fake CDN gets no request. (4) Discord fetch, fake server: 200 PNG accepted; timeout (`avatarFetchTimeout`, short in the test) is a failure; error status (404, 500) is a failure; `Content-Type: image/jpeg` is a failure; 65537 bytes is a failure; PNG-typed non-PNG bytes are a failure. (5) Login, application, fake ports: empty `AvatarRef` deletes the row; a fetched PNG saves the row; each failure (timeout, error status, wrong type, too large, not PNG, rejected hash) keeps the old row, the login still succeeds, and a warning is logged without a URL; a new user with a failure has no row. (6) Postgres integration: `Save` replaces, `Delete` removes, `Exists` and `Find` work, deleting the user cascades, the lookup returns `hasAvatar`. (7) `/internal/users/{userId}/avatar`: 200 with the bytes and headers (`Content-Type`, `ETag`, `nosniff`, `private, no-cache`); 304 on a matching `If-None-Match`; 404 without a picture; 404 on an invalid ID. (8) `/api/auth/me`: `CurrentUser` with and without a picture (application); the response carries `hasAvatar` (transport). | backend-expert | none |
| A-1b | `services/calendar`. Contract: `api/calendar/openapi.yaml` (`UserRef.hasAvatar`, `getUserAvatar`, `avatar_not_found`), generated code. Port rename: `application/ports.go` line 132 `DisplayNames` becomes `Profiles` (`map[string]UserProfile`); `groups.go` lines 49, 82, 88, 90, 98 (`withDisplayNames` becomes `withProfiles`); `lobbies.go` line 52; `infrastructure/authclient/client.go` lines 55 to 57; fakes `application/groups_test.go:93` and `transport/transport_test.go:135`; the about ten `DisplayNames` tests of `infrastructure/authclient/client_test.go` (lines 126 to 330). New: ports `SharesGroup` and `PictureSource` in `application/ports.go`; use case `application/avatars.go`; `SharesGroup` in `infrastructure/postgres/groups.go`; `PictureSource` in `infrastructure/authclient/client.go`; handler in `transport/`; the group rule (auth flag AND current member) and `UserRef.hasAvatar` mapping for `Member`, `LobbyPlayer` and `GroupOverview.members`. `services/gateway/internal/transport/router.go`: one route row. Tests: own picture allowed; shared group allowed; no shared group gives 404 and does not call `auth`; `auth` down gives 503; 304 forwarded; 404 from `auth` gives 404; invalid `If-None-Match` is not forwarded; flag true for a member with a picture, false for a member without, false for a non-member with a picture; the 100 and 101 ID limit tests keep passing. Gateway: `/internal/users/{userId}/avatar` gives 404 and reaches no upstream. | backend-expert | A-1a |
| A-3 | `frontend/src/ui/Avatar.tsx` (`userId`, `hasAvatar`; `alt=""`; same square for picture and initials; `onError` falls back); `avatarUrl` in `frontend/src/api/client.ts`; the places of point 2. Tests, by file: `frontend/src/ui/Avatar.test.tsx` (new: picture, initials, error fallback, same box size, name text once); `features/groups/GroupDetails.test.tsx` (member list, Make group admin dialog picture before the heading); `features/groups/GroupListPage.test.tsx` (Group card members); `features/lobbies/Lobbies.test.tsx` (line-up creator); `features/lobbies/LobbyDetailPage.test.tsx` (player list, creator fact); `features/invites/InviteLinks.test.tsx` (invite link creator); `features/shell/TopBar.test.tsx` and `features/profile/ProfilePage.test.tsx` (own picture from `/api/auth/me`). | ui-ux-expert | A-1a, A-1b |

DevOps: none. No CSP exists and no edge change is needed (point 6 of the decision stays).

**10. Open items (not user questions).** The ASSUMPTIONS of the decision section (the `avatar` field under `identify`, and the first frame of an animated picture as PNG at 128 px) are checked in A-1a, when the Discord adapter is first run against a fake server and once against Discord. If Discord does not match, the adapter changes and this ADR is amended.

**11. `GET /api/auth/me` (buildable as written).** `AuthUser` gets `hasAvatar`, required (`api/auth/openapi.yaml`, line 253). `Account` (`services/auth/internal/application/auth.go`, line 173) gets `HasAvatar`. Only `CurrentUser` (line 198) sets it, with `AvatarRepository.Exists`. `ValidateSession`, which the gateway uses, does not set it. The response mapping is `transport/public.go` (line 128).

**12. Validation at the boundary (Discord hash and subject ID).** The Discord `avatar` value goes into a CDN path, so the Discord adapter checks it before it builds the path, in the fetch. Accepted format: 32 lowercase hex characters, with an optional `a_` prefix for an animated picture, that is `^(a_)?[0-9a-f]{32}$`. The format is taken from Discord's avatar hashes; A-1a checks it against Discord's documentation when built. A value that does not match is treated like a failed fetch: no request is made, the login succeeds, the stored picture stays, and a warning is logged without the value. The Discord adapter checks the subject ID (`^[0-9]+$`) before it builds the CDN path, for the same reason as the hash.

**13. Own avatar with a picture (Orange rule item 7, ADR 0028 section 16.4).** My own avatar in a player list has the signal fill with on-signal initials when it has no picture. With a picture, the fill would cover it, so it gets an inset 2 px signal ring instead (drawn by an outline (`outline` with `outline-offset` set to the negative edge width, so the box size stays the same); there is no shadow token).

**Open questions for the user.** None. The design only fills in what the code already decided. Status is Accepted (2026-12-01).
