# 0031. Group picture: uploaded by a group admin, stored in calendar, served to members only
Status: Accepted (2026-12-03)
Requirement: REQ-0032 (F-047, Decided 2026-12-03, priority Could).
Amends: ADR 0001 (the 16 KiB body rule gets one more exception, the group picture upload, which reads at most 524288 bytes, as ADR 0026 point 9 does for game images; the exemption is in `limitBody`, `services/calendar/internal/transport/game_images.go` lines 24 to 33, and the info text of `api/calendar/openapi.yaml` line 17 names it. ADR 0001 step 1 (invalid `groupId` gives `group_not_found`) does not apply to `GET /api/groups/{groupId}/picture`). ADR 0004 rule 2 (non-member gets `group_not_found`) does not apply to `GET /api/groups/{groupId}/picture`: a non-member gets 404 `group_picture_not_found`, the same answer as a group without a picture, so membership is not revealed (point 3). PUT and DELETE keep ADR 0001 and ADR 0004. ADR 0025 (`GroupOverview` gets one field, `pictureVersion`). ADR 0028 section 5 (Group colour): the group's square is replaced by its picture on the Group card and in the Group view header only, when the group has a picture. The colour stays on running order blocks and the legend.
Builds on: ADR 0026 (the rules of a picture: upload per request, size and type checked by the bytes, one per owner, version as the hex SHA-256 of the bytes), ADR 0018 (member-only pictures: 404 for a non-member, `private`, ETag, 304 on a matching `If-None-Match`), ADR 0004 (for PUT and DELETE: non-member `group_not_found`, non-admin `not_allowed`), ADR 0019 (live updates, not used here).
Introduces: a table in `calendar` (migration 0014), three routes, one error code, one optional field on `Group` and `GroupOverview`. No new service, dependency, or asynchronous communication.

## Context
- A group is known only by its name and its generated colour square (REQ-0029 item 11). REQ-0032 lets a group admin upload one picture per group, shown on the Group list cards and in the Group view header.
- The picture belongs to the group, so it lives in `calendar`, next to `groups`. Containers are stateless and the only store is PostgreSQL (ADR 0026 context).
- The picture is seen only by members (REQ-0032, "no enumeration"). That is the one difference from the game image (ADR 0026), which every logged-in user may see.
- ADR 0026 chose a version in the URL with `immutable` caching, because the bytes are public game art. ADR 0018 point 7 (Amendment 2026-12-01) rejected `immutable` for member-checked pictures: a former member would keep the picture in the browser for a year. The same reasoning applies here.
- The Group view and the Group list are both loaded with their data. A new picture is shown at the next load of the page (REQ-0032 ASSUMPTION), so the frontend needs a field that says whether a picture exists and which version it is.

## Decision

### 1. Data model (`services/calendar`, migration `0014_group_pictures.sql`)
One table, one picture per group, no `kind` (a group has one picture):

```sql
CREATE TABLE group_pictures (
    group_id   uuid PRIMARY KEY REFERENCES groups (id) ON DELETE CASCADE,
    media_type text NOT NULL CONSTRAINT group_pictures_media_type_check CHECK (media_type IN ('image/png', 'image/jpeg', 'image/webp')),
    version    text NOT NULL CONSTRAINT group_pictures_version_check CHECK (version ~ '^[0-9a-f]{64}$'),
    image      bytea NOT NULL CONSTRAINT group_pictures_size_check CHECK (octet_length(image) BETWEEN 1 AND 524288)
);
```

- Down: `DROP TABLE group_pictures`. Rollback loses only the pictures; groups and lobbies are untouched and the frontend shows the square (the same rollback as ADR 0026).
- The group's life: when the last member leaves and the group is deleted (`DELETE FROM groups`, ADR 0004), the picture is removed by `ON DELETE CASCADE`. No code path needs to know about it.
- The picture is not on `groups`. A bytea column on `groups` would put up to 512 KiB into every group read (`GET /api/groups`, the Group list, the dashboard). A separate table is read only where the bytes are needed.
- The version is not stored as a column of `groups` either: the Group list and the Group view read it from `group_pictures` with a `LEFT JOIN` on the primary key, reading `version` only.

### 2. Rules of the picture: one place in the domain
- The size limit, the type check by the bytes and the version are the same rules as for game images (REQ-0032: "the rules of REQ-0026"). Two copies would drift, so the knowledge moves to one file: `services/calendar/internal/domain/image.go`.
  - `MaxImageBytes = 512 << 10` (renamed from `MaxGameImageBytes`; the same value).
  - `ErrImageTooLarge`, `ErrImageType` (unchanged).
  - `NewImage(data []byte) (Image, error)`: size first, then the type by the bytes (`sniffImage`: the PNG, JPEG and WebP signatures, no decoding, no re-encoding), then the version, the hex SHA-256 of the bytes. `Image` has `MediaType`, `Version` and `Data`.
  - `NewGameImage(kind, data)` keeps its signature and its fields. It checks the kind, then calls `NewImage` and copies the fields.
  - `NewGroupPicture(data)` calls `NewImage`. A group picture has no kind.
- Reason for sharing now: this is the second use inside `calendar`, and it is knowledge (one limit, one type rule), not code that happens to look alike. DRY applies. No code is shared with another service (CLAUDE.md, shared code). `auth` keeps its own PNG check for avatars (ADR 0018), because the rule differs there (PNG only).
- Shortcut (unchanged from ADR 0026 point 6): no decode and no dimension check. The admin is trusted and the browser scales the bytes.

### 3. Routes and contract (`api/calendar/openapi.yaml`)
All three are behind the gateway with `session: true` (ADR 0002). The caller's user ID is the `X-User-Id` header and nothing else.

| Operation | Route | Who | Answer |
|---|---|---|---|
| `setGroupPicture` | `PUT /api/groups/{groupId}/picture` | group admin | 204. Raw body, PNG, JPEG or WebP, at most 524288 bytes. The contract declares the media type `image/*` (ADR 0026 Amendment 2026-11-15, item 1) |
| `removeGroupPicture` | `DELETE /api/groups/{groupId}/picture` | group admin | 204, also when the group has no picture |
| `getGroupPicture` | `GET /api/groups/{groupId}/picture?v={pictureVersion}` | any member | 200 with the bytes, or 304, or 404 `group_picture_not_found` (also for a non-member and an invalid `groupId`, see Amends) |

- **Why 204 on PUT and not the changed object (deviation from ADR 0026, point 3).** A write that returns the `Group` would need the names of `Group.members` from `auth` after the write has committed (`api/calendar/openapi.yaml`, schema `Group`). If `auth` then fails, the client sees an error for a write that was saved. The Group view reloads its data after a change, so the new `pictureVersion` arrives with that reload.
- Order of checks for `PUT` (ADR 0026 point 3 and ADR 0004): session (401), path form (`group_not_found` for a `groupId` that is not a UUID), the body read bounded at 524289 bytes (a read error gives 400 `invalid_request`, as the game image upload does), membership (`group_not_found` for a non-member, a system admin included, ADR 0011), admin (`not_allowed`, 403, before any check of the bytes), size (`image_too_large`, 413), type (`invalid_image_type`, 400), write.
- Order for `DELETE`: session, path form, membership (`group_not_found`), admin (`not_allowed`), delete (204, idempotent).
- Order for `GET` (an exception to ADR 0001 step 1 and ADR 0004 rule 2, see Amends): session, then 404 `group_picture_not_found` when the `groupId` is not a UUID, the caller is not a member, the group is unknown or has no picture, or `v` is missing or is not the current version. A non-member, an unknown group and a group without a picture get the same answer, so membership is not revealed. The membership check runs first; the picture is read only for a member.
- Application: the existing `requireMember` (`application/ports.go`) and `isAdmin` (`application/memberships.go`) are used. No new membership code. `Image` maps the `group_not_found` of `requireMember` to `group_picture_not_found`.

### 4. Error codes
- `group_picture_not_found` (404): returned by `GET` only, see point 3 and Amends. Named in `CLAUDE.md` "New error codes" (ADR 0031). It follows the pattern of `avatar_not_found` (ADR 0018) and `game_image_not_found` (ADR 0026).
- `image_too_large` (413) and `invalid_image_type` (400): the existing codes of ADR 0026, reused. The codes are knowledge too, so no second set.
- `group_not_found`, `not_allowed`, `invalid_request`: existing codes.

### 5. The field that tells the frontend a picture exists: `pictureVersion`
- `Group` (`GET /api/groups/{groupId}`) and `GroupOverview` (`GET /api/group-overviews`) get `pictureVersion`: `type: string`, `nullable: true`, `x-omitempty: false`, pattern `^[0-9a-f]{64}$`, not in `required` (existing fixtures stay valid, the server always sends it). `null` means no picture.
- Not on `GroupSummary` (it would also reach `GET /api/groups`, which the dashboard reads, and the dashboard shows no picture), and not on `InviteInfo` (the invite page shows no picture, REQ-0032).
- The name follows `logoVersion` on `Game` (ADR 0026): a version field whose value is the hash of the bytes.
- Calendar reads it with a `LEFT JOIN group_pictures` in the existing group read and the existing group overview read. The group overview keeps its two statements in one snapshot (ADR 0025); no extra query is added.
- The frontend builds the image URL from `groupId` and `pictureVersion`, in one function in `frontend/src/api/` (the same as `gameImageUrl`, ADR 0026).

### 6. Delivery and caching of a member-only picture
- `GET` answers `Cache-Control: private, no-cache`, `ETag: "<version>"` (the quoted hex SHA-256), `Content-Type` = the stored `media_type`, `X-Content-Type-Options: nosniff`.
- The membership check runs on every view. A former member's browser asks again at the next view and gets 404, so no picture stays usable after leaving the group (the rule of ADR 0018 point 3).
- `no-cache` lets the browser store the bytes on disk. It never uses a stored copy without asking the server first, so a request always passes the gateway's session check and the membership check. A logged-out or former member gets no bytes from the server. A stored copy stays on disk after logout until the browser evicts it; nothing displays it without that check. Accepted for member-only pictures: `no-store` would download up to 512 KiB for every card on every view, and the 304 path would be lost.
- Calendar checks `If-None-Match` after the membership and version checks. A value equal to `"<version>"` gives 304 with no body. This saves the bytes on each group card and each Group view, which is the cost of `no-cache`.
- The version stays in the URL (`?v=`). The URL names the content, so React's `<img>` shows a new picture at once, which the URL with the same key cannot do while the page stays open (ADR 0026 point 4). With `no-cache` the URL does not need `immutable`: the URL changes with the content and the server still decides who may see it.
- `edge` adds no cache header on `/api` (`infra/edge/app.inc`, `default.conf.template`), so the upstream headers reach the browser as sent. `frontend` nginx (`infra/frontend/nginx.conf`) serves only static files. No change in `infra/`.
- Shortcut: no server-side cache of the bytes. Shortcut text for the code comment: `shortcut: no server-side picture cache, upgrade with an in-memory cache keyed by group and version if the Pi shows load`.

### 7. Live updates: no `groupChanged` for a picture change
- A change of the picture does not send `groupChanged` (ADR 0019). That event means "the lobbies of this group changed" and makes the page reload its lobbies. A picture change does not change lobbies, and the Group list has no live updates (REQ-0024). Adding a second meaning to the same event would mix two reasons to reload.
- Effect: a member who has the Group list or the Group view open sees the new picture at the next load of the page (REQ-0032 ASSUMPTION). The admin who made the change sees it at once, because the frontend reloads its data after the write.
- Revisit only if a user asks for it. Then the event gets its own name in an amendment of ADR 0019.

### 8. Frontend (for the UI/UX expert, within these rules)
- Display: on the Group card (`GroupCard`) and in the Group view header, when `pictureVersion` is not `null`: an `img` cropped to the square of the square it replaces (`object-fit: cover`), `alt=""` (the group name is shown as text beside it). On a load error the plain Group colour square is shown, without initials (state in the component). Same fallback as without a picture (DECISION, user, 2026-12-03). Without a picture the markup is unchanged.
- The picture is not shown in running order blocks, the legend, Home, Next up, the Top bar, the Member list, the Group feed, the lobby page or the invite page (REQ-0032).
- The picture is not a focus stop. The card or header keeps its own focus state (REQ-0024, REQ-0029 item 12).
- Control: the group admin sees "Change picture" and "Remove picture" in the Group view. The file input has `accept="image/png,image/jpeg,image/webp"`. The frontend does not copy the size limit: the server's answer (`image_too_large`, `invalid_image_type`) is shown as text.
- Remove asks for confirmation in the Confirm dialog (ADR 0023, the destructive-action rule).
- Success: the new picture is the result. No Toast, because REQ-0022 lists nine places and a tenth is a product decision (ASSUMPTION: the inline status of the Group view, as for other actions there).
- No new colour token. The fallback (no picture, or a load error) is the existing Group colour square as it is today, with no initials and no `initialsOf` (DECISION, user, 2026-12-03).

### 9. Security and privacy

| Threat | Rule |
|---|---|
| A non-member learns whether a group has a picture | Non-member, unknown group, invalid ID and no picture all give 404 `group_picture_not_found` (GET). For PUT and DELETE a non-member gets `group_not_found`, as for every group write (ADR 0004). |
| A former member keeps the picture | `no-cache` and the membership check on each view (point 6). |
| A changed picture is shown under an old URL | The version is in the URL and must be current (point 3); `ETag` is the same value. |
| A file that runs as something else | Bytes checked against three signatures; only the three types are stored; `nosniff`. |
| A member changes the picture | Admin is checked in `application` before any check of the bytes (CLAUDE.md, Security). |
| Bytes or the URL in the log | The change is logged at info with `actorUserId`, `groupId` and `action` (`set` or `remove`), never the bytes (ADR 0026 point 7). |
| An outside picture (Discord server icon, a URL) | Not built. Upload only (REQ-0032, REQ-0016). |

### 10. Not built now (YAGNI)
History of pictures, a picture per lobby or per member, cropping or editing in the app, a server-side cache, a `kind` column (one picture per group), a live update of the picture, the Discord server icon, a dimension check.

### 11. Delivery in small PRs
Two backend PRs and one frontend PR, in this order. No parallel edits to the same files.

| Slice | Content | Owner | Depends on |
|---|---|---|---|
| B-1 Data and rules | `services/calendar/migrations/0014_group_pictures.sql` (up and down); `domain/image.go` (the rules moved from `game_image.go`, `MaxImageBytes` renamed, `NewGameImage` calls `NewImage`); `domain/group_picture.go` (`GroupPicture`, `NewGroupPicture`, `ErrGroupPictureNotFound`); `domain` fields `PictureVersion` on `Group` and `GroupOverview`; `application/group_pictures.go` (`Set`, `Remove`, `Image`) and its port `GroupPictureRepository` in `application/ports.go`; `infrastructure/postgres/group_pictures.go` (`Save` upsert with FK check to `ErrGroupNotFound`, `Delete`, `Find` filtered on version); the `LEFT JOIN` in the group read and the group overview read. Tests, by name: (1) migration up and down; the checks reject 0 and 524289 bytes and a non-hex version. (2) domain `NewImage`: PNG, JPEG and WebP bytes accepted; GIF, SVG, HTML, text, empty body, truncated PNG signature and JPEG bytes with a PNG name refused; 524288 accepted, 524289 gives `ErrImageTooLarge`; version equals `sha256` of the bytes. The existing `game_image_test.go` cases still pass. (3) application with fakes: non-member `Set` and `Remove` give `ErrGroupNotFound`, also for a system admin who is not a member; member non-admin gives `ErrNotAllowed` even for invalid bytes; the order is size before type; `Remove` is idempotent; `Image` gives `ErrGroupPictureNotFound` for a non-member, for a missing picture and for an old version, and never the bytes of an old version. (4) postgres integration: `Save` replaces the picture; `Find` filters on version; deleting the group removes the row (cascade); `pictureVersion` is `null` without a picture and the hash with one, in both reads. | backend-expert | none |
| B-2 Contract and routes | `api/calendar/openapi.yaml` (the three operations, `pictureVersion` on `Group` and `GroupOverview`, `group_picture_not_found` in the error enum, info text line 17) and the generated Go and TypeScript code; `transport/group_pictures.go` (the three handlers, the 304 rule, the body limit exemption for `PUT /api/groups/{groupId}/picture`: `limitBody` in `transport/game_images.go` compares `r.Pattern` with one pattern today; it becomes a set of exempt patterns checked with `slices.Contains`, so a further upload route adds one entry and no branch (Open/Closed)); `transport/router.go` route rows; `services/gateway/internal/transport/router.go` three routes, `session: true`, upstream `calendar`; `docs/services.md` (endpoints table, calendar owned data, the `group_picture_not_found` row of the error table, the two body-limit lines that name the game image upload, gateway and calendar realizes, F-047). Tests, by name: (1) transport: 100 KiB upload accepted (the body limit does not apply); 524289 bytes gives 413 `image_too_large`; a non-admin member gets 403 `not_allowed` before the bytes are checked; a non-member `PUT` gives 404 `group_not_found`; `GET` sends `Content-Type`, `Cache-Control: private, no-cache`, `ETag` and `nosniff`; a matching `If-None-Match` gives 304 with no body and a non-matching one 200; `GET` with an old `v` gives 404 `group_picture_not_found`; invalid `groupId` on `GET` gives 404 `group_picture_not_found`. (2) contract: Redocly lint passes; the generated code is in sync (CI). (3) gateway: the three routes reach `calendar` with a session; without a session they give 401; the contract test of the gateway passes. | backend-expert | B-1 merged |
| F-1 Display and upload | `frontend/src/api/` (`groupPictureUrl`, upload and remove functions); `GroupCard` and the Group view header (the image with the square fallback on error); the admin control in the Group view with the Confirm dialog for remove; `docs/design/` is not touched. Tests, by name: (1) the URL carries `?v=` and is `null`-safe; (2) a card with `pictureVersion` shows an `img` with `alt=""`, a card without shows the square unchanged; (3) an `error` event on the image shows the plain Group colour square, no initials, no error text; (4) a member without admin rights sees no control; (5) remove opens the Confirm dialog and sends nothing before confirmation; (6) a server error code (`image_too_large`, `invalid_image_type`) is shown as text, and the previous picture stays on screen. (7) no picture is shown in the running order, the legend or the invite page (checked in review). | ui-ux-expert | B-2 merged (generated types) |

- The reviewer reviews once per requirement, after F-1 (CLAUDE.md, workflow point 5).
- No DevOps slice: no new container, env var, volume, network or edge rule.

## Consequences
- Calendar gets one table, one migration, three routes and one optional field on two reads. The rules of an image are in one place for game images and group pictures.
- A group card on the Group list costs one `GET` with a `v` per group that has a picture, and a `304` on each later view. On the Pi, that is one session check, one `EXISTS` and one primary key read per picture per view (the same cost as ADR 0018).
- The Group view shows a picture change at the next load, not live. This is accepted (point 7).
- Rolling back the migration loses the pictures only. The API then answers 404 for every picture route and `pictureVersion` is absent from the data, and the frontend shows the square.
- Game images keep their public rule (ADR 0026, `immutable`). Group pictures do not share that serving rule (point 6). Both share the size and the type rule (point 2).

## Alternatives considered
- **A `kind` column, as on game images.** One kind exists and none is planned. A column with one value is code nobody needs (YAGNI).
- **Picture bytes on `groups`.** Every group read would carry up to 512 KiB. Rejected (point 1).
- **Version in the URL with `immutable`, as ADR 0026.** A former member's browser would keep the picture for a year. Rejected (point 6, ADR 0018 point 7).
- **ETag and `no-cache` only, no version in the URL.** The open page keeps the old bitmap, because the `<img>` `src` does not change (ADR 0026 point 4). Rejected.
- **`GET` answers 403 to a non-member.** It shows that the group exists and has a picture. Rejected: the 404 rule of ADR 0004 and ADR 0018 point 3.
- **PUT returns the `Group`.** Needs member names from `auth` after the write (point 3). Rejected.
- **A `groupChanged` event on a picture change.** Mixes two reasons to reload (point 7). Rejected for now.
- **Own picture check in `calendar` and a copy of the rules.** Two copies of the size and type rule would drift. Rejected (point 2).
- **A new service or a file store.** A new service or state in a container (CLAUDE.md, ADR 0008). Rejected.

## Decisions by the user (2026-12-03)
- DECISION, user, 2026-12-03: a picture change is seen at the next page load, not live. No `groupChanged` (point 7).
- DECISION, user, 2026-12-03: the picture is cropped with `object-fit: cover` to the square (point 8).
- DECISION, user, 2026-12-03: the upload shows the inline status and no Toast (point 8).
- DECISION, user, 2026-12-03: PUT returns 204, not the `Group` (point 3).
- DECISION, user, 2026-12-03: the fallback (no picture, or a load error) is the plain Group colour square as today, with no initials (point 8).
- DECISION, architect, 2026-12-03, recorded as the architect's decision; the user was told and did not object: `no-cache` is kept. The browser may store the bytes on disk, and a copy may stay after logout until evicted. Nothing shows it without a server check (point 6). Revisit if the user asks for `no-store`.
- ASSUMPTION for the product owner: `group_picture_not_found` and the routes are the architect's decision (REQ-0032 open question); the user accepted the rule of no enumeration.
