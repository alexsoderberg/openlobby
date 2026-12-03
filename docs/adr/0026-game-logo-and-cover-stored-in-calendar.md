# 0026. Game logo and game cover: stored in calendar, uploaded per image, served behind the gateway
Status: Accepted (2026-11-15); amended 2026-11-15, 2026-11-16, 2026-11-17 and 2026-11-18 (see the amendment sections at the end)
Amended 2026-11-21 by ADR 0028 (REQ-0029, running order redesign): see the Amendment 2026-11-21 section at the end of this file.
Amended 2026-11-25 (REQ-0026 Amendment 2026-11-25, the game cover is removed): see the Amendment 2026-11-25 section at the end of this file. Where it conflicts with an earlier point of this file, the amendment wins.
Requirement: REQ-0026 (F-030).
Amends: ADR 0001 (the 16 KiB body rule gets one exception, the game image upload, which reads at most 524288 bytes; the constant `httpapi.MaxBodyBytes` in `pkg/httpapi/httpapi.go` line 16 stays 16 KiB; the exemption is in the calendar transport, `services/calendar/internal/transport/router.go` line 32, and the info text of `api/calendar/openapi.yaml` line 17 names it). ADR 0016 section 7 (`GenreFrame`: on the Next up card a game cover replaces the genre background pattern; the genre icon stays; the accent border was removed by Amendment 2026-11-18). ADR 0010 and ADR 0017 get two more optional game fields and two more lobby fields, with no change to their rules.

## Context
- The game list belongs to `calendar` (ADR 0010) and is managed by the system admin (ADR 0011). A game's images belong to the game, so they belong to `calendar`.
- The Pi runs Docker Compose with PostgreSQL (ADR 0008). There is no object storage and no volume for files. Containers stay stateless, so the only store is PostgreSQL.
- ADR 0018 stores avatars as bytes in a table, checks the PNG signature, and serves them through a gateway route with a session check. ADR 0018 is Accepted (2026-12-01) and built on 2026-12-01 (PRs #181 to #183). Its choice of revalidation with an ETag and no version in the URL does not fit here: an admin replaces a logo on a page that stays open. A React `<img>` whose `src` does not change keeps the old bitmap until reload, so the URL must change with the content. Game images therefore carry a version in the URL.
- Body limits today: `calendar` wraps every contract operation in `httpapi.LimitBody` (16 KiB, `services/calendar/internal/transport/router.go`). The edge has `client_max_body_size 1m` (`infra/edge/nginx.conf`, ADR 0009). The gateway has no body limit and forwards bodies and response headers unchanged.
- The gateway route table lists method and path exactly, and `routes_contract_test.go` checks it against `api/calendar/openapi.yaml`.
- ADR 0017: new response fields are optional in the schema and always sent. ADR 0016: a lobby reads its game's data through a join on `games`, with no copy.
- No new external dependency, no new service, no asynchronous communication. A new image library is not needed (see point 6).

## Decision

### 1. Each image is uploaded and removed by its own request
DECISION (user, 2026-11-15): the upload happens immediately when the admin chooses the file, as its own request. The admin chooses a file in the game form. The file is sent at once as its own `PUT`, and removal is its own `DELETE`. Saving the game (`PUT /api/games/{gameId}`) does not carry images and does not change them.

Why not in the game save:
- Sending the image with the game save means base64 in the JSON (a third larger), a body limit of about 1.5 MB for every game write, a change to the edge limit, and a three-state field (omitted, `null`, value). Generated Go code expresses that poorly, and ADR 0017 rejected the same shape for PATCH. A multipart game save is a new encoding for the same route.
- A new game has no ID until it is saved, so in both designs the images come after the first save.

Consequence: REQ-0026's "when I save the game" becomes "when I choose the file". The rule "a denied upload changes nothing" stays. The product owner amends REQ-0026. If the user wants the images to save with the game, that is a separate ADR with the base64 design above.

### 2. Storage: one table in the `calendar` database
Migration `services/calendar/migrations/0010_game_images.sql` (goose; number 0010 today, because ADR 0024 reserves 0009 for role icons; if ADR 0024 merges first the number after its migration is used, and the file is numbered at merge time as the next free number):

```sql
-- +goose Up
CREATE TABLE game_images (
    game_id    uuid NOT NULL REFERENCES games (id) ON DELETE CASCADE,
    kind       text NOT NULL CONSTRAINT game_images_kind_check CHECK (kind IN ('logo', 'cover')),
    media_type text NOT NULL CONSTRAINT game_images_media_type_check CHECK (media_type IN ('image/png', 'image/jpeg', 'image/webp')),
    version    text NOT NULL CONSTRAINT game_images_version_check CHECK (version ~ '^[0-9a-f]{64}$'),
    image      bytea NOT NULL CONSTRAINT game_images_size_check CHECK (octet_length(image) BETWEEN 1 AND 524288),
    PRIMARY KEY (game_id, kind)
);

-- +goose Down
DROP TABLE game_images;
```

- Both kinds are in the CHECK from PR1, so the data model is written once and PR2 needs no migration.
- `REFERENCES games ... ON DELETE CASCADE`: a removed game takes its images with it (REQ-0026). Lobbies still have no foreign key to `games` (ADR 0010), so their names stay. `game_modes` already has such a foreign key (ADR 0017).
- The limit 524288 is 512 KiB, the same named constant as in the domain (`domain.MaxGameImageBytes`). The `version` is the hex SHA-256 of the bytes, written at save time.
- The runtime role `calendar` gets DML through the default privileges (ADR 0012). No sequence is used.
- Rollback: `down` drops the table. Only uploaded images are lost. Games, lobbies, names and players are untouched. Without images, the frontend shows the monogram and the genre theme (REQ-0026).

Why a table and not a storage port with a file or object adapter: there is no object storage, and a file adapter would need a volume, which breaks the stateless containers. The database is the only store that exists. The table is behind a repository port in `application` (point 4), so a later file or object store is an adapter change only. Size: 512 KiB per image, a few dozen games, at most about 50 MB in total. PostgreSQL stores such values out of line (TOAST) and reads them by primary key.

### 3. Upload and removal contract (`api/calendar/openapi.yaml`)
One path with `kind` for logo and cover, so that one handler and one rule set serve both (DRY). Schema `GameImageKind`: `enum: [logo]` in PR1, `enum: [logo, cover]` in PR2 (an additive change).

| Operation | Method and path | Body and answers |
|---|---|---|
| `setGameImage` | `PUT /api/games/{gameId}/images/{kind}` | Body: the raw image (`format: binary`), at most 524288 bytes. The contract declares the media type as `image/*`, not the three types: oapi-codegen v2.8.2 generates non-compiling code for three binary media types, and binds the body only when the request's `Content-Type` matches. The descriptions name PNG, JPEG and WebP. The server decides the type from the bytes only, never from the header. Answers 200 `Game` (the game as it is after the write, with its versions), like the other writes that return the changed object (ADR 0017 amendment 2026-11-09). |
| `removeGameImage` | `DELETE /api/games/{gameId}/images/{kind}` | 204. Idempotent: no image is also 204. |
| `getGameImage` | `GET /api/games/{gameId}/images/{kind}?v={version}` | 200 with the stored bytes. The contract declares `image/*`; the actual `Content-Type` is the stored `media_type` (see point 4). |

Order of checks, in the same style as the game list (ADR 0001, ADR 0010):
- `PUT`: session (401), then the path form (`gameId` not a uuid: 404 `game_not_found`; unknown `kind`: 404 `game_image_not_found`), then the transport reads at most 524289 bytes (see point 9), then permission (403 `not_allowed`, before any check of the image), then the size (413 `image_too_large` when the body has more than 524288 bytes), then the type (400 `invalid_image_type`, by the bytes, point 6), then `game_not_found` (404), then the write.
- `DELETE`: session, path form, permission (403), `game_not_found` (404) when the game is missing, then 204.
- `GET`: session, path form, then 404 `game_image_not_found` when `kind` is unknown, when there is no image, when `v` is missing or is not the current version of this image, or when the game is missing.

Permission is checked in `application` against `Actor.IsSystemAdmin` (ADR 0011). The gateway and the UI are not the protection.

Errors (new codes, in the enum of `api/calendar/openapi.yaml` in PR1):
- `invalid_image_type` (400): the bytes are not PNG, JPEG or WebP, including an empty body.
- `image_too_large` (413): more than 524288 bytes.
- `game_image_not_found` (404): see the `GET` rules above.

The contract's `required` and `nullable` rules for new response fields follow ADR 0017, section 12 (applied in point 5 of this ADR).

### 4. Delivery: the URL carries the version
`GET /api/games/{gameId}/images/{kind}?v={version}` is a session route through the gateway, so the browser's requests are checked like every other API request.
- Access: any logged-in user, not only members of a group. REQ-0026 says game images are shown to all logged-in users, and the game ID is a random uuid. A logged-in non-member who knows a game ID can fetch its image, which reveals nothing about any group. DECISION (user, 2026-11-15): open to any logged-in user.
- Response headers: `Content-Type` = the stored `media_type`; `Cache-Control: private, max-age=31536000, immutable`; `X-Content-Type-Options: nosniff`. A 404 carries no caching header.
- Why `immutable` is safe: the URL names the content. A new upload has a new version, so a new URL. `v` must equal the current version of the image: a request for an older version gets 404 and never the newer bytes under the old URL. Without this rule a cache could keep new bytes under an old key, and a revert (A to B to A) would show B under A.
- The browser keeps the image for a year. Logout does not clear it. The bytes are public game art and not personal, so this is accepted.
- No `ETag`. The version is the validator. An image costs one primary key read, and only on a cache miss.

Why a version and not `hasLogo` (as `hasAvatar`, ADR 0018): `hasLogo` names the same URL after a replacement, so an open page keeps the old bitmap. The version costs one string per game and per lobby.

### 5. The schemas tell the frontend which image exists
- `Game` (`GET /api/games`, `POST` and `PUT /api/games/{gameId}`, `GET /api/groups/{groupId}/games`) gets `logoVersion` in PR1 and `coverVersion` in PR2. Type: string, nullable, pattern `^[0-9a-f]{64}$`. `null` means no image of this kind.
- `Lobby` (and `LobbyDetail` through `allOf`) gets `gameLogoVersion` in PR1 and `gameCoverVersion` in PR2. `null` for: no game (open lobby), a custom name ("Other"), a game without this image, or a removed game.
- None of the four is in `required`. The server always sends them, so their descriptions say so (ADR 0017, section 12). Existing fixtures stay valid.
- Every operation that answers a `Lobby` or `LobbyDetail` sends the lobby fields. There are seven: `listUpcomingLobbies`, `createLobby`, `getLobby` (`LobbyDetail`), `setLobbyGame`, `setLobbyMode`, `setLobbyActivity` and `clearLobbyActivity` (the last four as ADR 0017, amendment 2026-11-09 defines them).
- The contract carries no URL. The frontend builds the URL from `gameId`, the kind and the version, in one function (point 8). `Lobby.gameId` already exists (ADR 0017).
- Backend: the game reads (list, group list, one game, and the `GameCatalog` snapshot that create uses for its response, ADR 0016 section 6) and the lobby responses of the seven operations listed in point 5 join `game_images` on `(game_id, kind)` with a `LEFT JOIN`, one per kind. Byte columns are never selected in a list read; only `Image` reads `image`.

### 6. Image rules (domain, `services/calendar/internal/domain`)
Pure functions with unit tests. No `net/http` in the domain.
- `MaxGameImageBytes = 512 << 10`. The only place of the limit; the migration CHECK mirrors it.
- `SniffGameImage(data []byte) (mediaType string, ok bool)`, by the first bytes:
  - PNG: `89 50 4E 47 0D 0A 1A 0A` at offset 0 gives `image/png`.
  - JPEG: `FF D8 FF` at offset 0 gives `image/jpeg`.
  - WebP: `RIFF` at offset 0 and `WEBP` at offset 8 give `image/webp`.
  - Anything else, including GIF, SVG, HTML and text, is refused. An SVG is never stored, because it can carry script.
- The request's `Content-Type` is ignored for the decision. A file named `.png` that holds text is refused.
- `GameImageVersion(data []byte) string`: the lowercase hex SHA-256 of the bytes.
- The size is checked before the type, so a large file of any kind gets `image_too_large`.
- No decoding, no re-encoding, no resizing and no dimension check. The admin is trusted, the bytes are served as they are, and the browser scales them. Not built now: a dimension check (point 11).

### 7. Application and ports (`services/calendar/internal/application`)
- Use case `GameImages` with `Set(ctx, actor, gameID, kind, data) (Game, error)`, `Remove(ctx, actor, gameID, kind) error`, `Image(ctx, gameID, kind, version) (GameImage, error)`.
- Port `GameImageRepository`, defined in `application`, implemented by the PostgreSQL adapter: `Save(ctx, gameID, GameImage) (domain.Game, error)`, `Delete(ctx, gameID, kind) error`, `Find(ctx, gameID, kind, version) (GameImage, bool, error)`.
  - `Save` writes the image and reads the game back in the same transaction, so `Set` answers the game as stored. On a missing game the foreign key `game_images_game_id_fkey` fails, which the adapter translates to `game_not_found` by constraint name (ADR 0017, section 5).
  - `Delete` answers `game_not_found` when the game is missing, and otherwise succeeds whether or not a row was there.
- `Set` and `Remove` log the change at info level with `actorUserId`, `gameId` and `kind` (ADR 0010). Never the bytes.
- Errors in `domain`: `ErrImageTooLarge`, `ErrImageType`, `ErrGameImageNotFound`. The existing `ErrNotAllowed` (domain, `domain.go`) and `ErrGameNotFound` (application, `games.go`) are reused.
- `GameImages` does not depend on `GameCatalog`. The versions in the game reads (point 5) come from those reads themselves.

### 8. Frontend (`frontend/src`)
- One function `gameImageUrl(gameId, kind, version)` returns `/api/games/${gameId}/images/${kind}?v=${version}`. It lives in `frontend/src/api/` next to the client, so the path exists in one place (the same rule as ADR 0018 for avatars). The URL is same-origin, so `img-src 'self'` works.
- `GameLogo` in `frontend/src/ui/`, next to the existing `Avatar` (`Avatar` is the initials badge that exists now; ADR 0018, Accepted 2026-12-01, adds the Discord picture to `Avatar` (read `Avatar` for `PersonAvatar`), built 2026-12-01). Props: `gameId`, `name`, `version`.
  - With a version: `<img alt="" src={gameImageUrl(...)}>`, in a fixed box, `object-fit: contain`.
  - Without a version, or when the image fails (`onError` on `<img>`, not a `catch`): the monogram. `GameLogo` draws it itself: `initialsOf(name)` (the shared initials rule, so it exists once) in its own rounded square of `--size-game-logo`, in the avatar's colour tokens. `Avatar` is not reused: its round look lives in `.initials-icon` in `global.css`, and changing size or shape from outside is a cascade override that ADR 0023 point 2 (rule a) forbids. A game must not read as a person's round avatar (Amendment 2026-11-16 item 7).
  - The name is always shown as text next to the logo by the caller. The logo is a sibling before the label, never part of the label string (the label stays text-only, REQ-0026).
- Places in PR1: the game form (`features/games`), the game list (the admin page), the Next up card and the lobby page. Not on the landing page, the group list, the lobby list or the week blocks (REQ-0026).
- Game form: a `GameImageField` for one kind (PR1: logo; PR2: cover, the same component with another `kind`). It shows the current image or the monogram, a file input with `accept="image/png,image/jpeg,image/webp"`, and "Remove image" (`Button` variant `danger`, visible text, ADR 0023). Removing asks for confirmation in the existing alert dialog (ADR 0023) before the DELETE is sent (Amendment 2026-11-16). The upload starts when the file is chosen. Errors are shown from the code (`invalid_image_type`, `image_too_large`, `not_allowed`, `game_not_found`), with messages in the catalog (ADR 0013). A successful upload or removal shows an inline status, not a toast, because REQ-0022 lists the places where toasts appear and this is not one of them.
- The form's image field is shown after the game has an ID. A new game gets its images after its first save, and the form stays in edit mode after the create.
- No client-side size check. The limit lives only in the domain, and the server's error is shown. The frontend does not repeat the number.
- The generated TypeScript body type is `string` for `format: binary` (the generator in use, deviation confirmed 2026-11-15). The `File` is still the runtime body, sent with its own `Content-Type`. The upload is one function in `frontend/src/api/`, so any cast needed for the type stays there and out of components. The UI expert checks that the client sends the `File` unchanged.
- PR2, Next up card: `GenreFrame` gets an optional `coverUrl`. With a cover, an `<img alt="">` fills the card behind the content (`object-fit: cover`, so cropped, not stretched), over a scrim. The genre accent border and the genre icon stay (REQ-0026). Without a cover, or when the cover fails to load (`onError`), the genre pattern is shown as today. A `<img>` element is used, not a CSS background, because only an element has `onError`.
- PR2 contrast: the scrim is a token in `frontend/src/styles/global.css` (`--color-cover-scrim`, a dark colour with alpha). Its alpha is the value that makes the worst case pass. The worst case is a pure white image: the background behind the text is then the scrim composited over white, the brightest possible backdrop. The test computes that composite for each text colour used on the card and asserts at least 4.5:1 (3:1 for large text), and for the Join and Leave buttons it checks their own surfaces. This bounds every image, so it does not depend on which fixtures are sampled. REQ-0026's "lightest and busiest cover of the fixtures" is met by this bound, and the fixtures are only visual checks.

### 9. Gateway, edge and body limits
- Gateway: three routes in `services/gateway/internal/transport/router.go`, each `session: true` and each with `calendar` as upstream: `GET`, `PUT` and `DELETE /api/games/{gameId}/images/{kind}`. The contract test then passes. No body limit is added in the gateway, and no header filter (the proxy already passes `Content-Type`, `Cache-Control` and the query string). The `v` query is kept.
- Edge (`infra/edge/nginx.conf`): no change in PR1. The default `client_body_buffer_size` on 64-bit is 16 KiB. A raised buffer in the `http` block would apply to every route, and the body is read before the gateway checks the session, so an anonymous client could hold 512 KiB per connection (ADR 0009, amendment 2026-11-02, item 4, rejected a raised buffer). Instead, an image upload over 16 KiB is written to `client_temp` on the edge container's disk for the length of the request. ADR 0009 item 4 already accepts this for bodies over 16 KiB: the file is transient, and no state is kept. 524288 bytes is below `client_max_body_size 1m`, which stays. Image uploads are the first routine use of `client_temp` on the edge container. If that causes a problem, the fallback is `limit_conn` on the upload route (one concurrent upload per address), decided by the architect with DevOps at that time.
- Calendar, the global limit: `httpapi.LimitBody` (16 KiB, `pkg/httpapi/httpapi.go` line 16) is applied to every contract operation in the middleware list of `services/calendar/internal/transport/router.go` line 32. The `setGameImage` route must not be limited by it. The exemption lives in the calendar transport, not in `pkg/`: `pkg/` keeps `MaxBodyBytes` at 16 KiB. The exemption follows the existing pattern of `requireBodyKeys`, which is keyed by the route pattern (`r.Pattern`): the image upload is listed, and no other route changes.
- The handler of `setGameImage` reads `io.LimitReader(r.Body, MaxGameImageBytes+1)`. A body with more bytes than the limit is passed on as too large. A read error (the client went away) is `invalid_request` (400), as for JSON. Permission is checked before the size (point 3), and the read is bounded in both cases, so memory use is bounded for any caller.
- If oapi-codegen gives no typed body for the three image media types, the handler reads `r.Body` itself. The contract still declares the three types.

### 10. Security and privacy
| Threat | Countermeasure |
|---|---|
| Member or group admin uploads or removes an image | Permission in `application` (`Actor.IsSystemAdmin`), 403 before any check of the image (ADR 0011). The UI hides the controls, but that is not the protection. |
| A file that runs as something else (script in an SVG, HTML served as an image) | Bytes checked against three signatures. Only the three types are stored, served with their own `Content-Type` and `nosniff`. |
| Oversized body, memory | The read is bounded at the limit (point 9). Edge limit 1 MiB. |
| Enumeration of games or groups through the image route | An unknown game and a game without an image give the same 404. Membership is not revealed (the image is public game art). |
| Stale or reverted image shown from cache | The version is in the URL and must match. A version is the hash of the bytes (point 4). |
| External hosts, privacy | Nothing is loaded from another host. No CSP today (ADR 0018, point 6). When one is added, `img-src 'self'` is enough. |
| Images in logs | Only IDs, kind and actor are logged. |

### 11. Shortcuts and what is not built (YAGNI)
- Not built: a dimension check or decode of the image. A PNG or JPEG of 512 KiB can declare a very large size, and the browser then decodes it in full. The admin is trusted and the risk is self-inflicted. Shortcut: `shortcut: no decode, dimensions unchecked, upgrade with a stdlib image.DecodeConfig check (PNG and JPEG) and a WebP header parse if a viewer's browser is slow or fails`.
- Not built: resizing, cropping, converting, animated images, an editor in the app, more than one image of a kind per game, a web address instead of an upload.
- Not built: a per-kind size limit (the logo is shown small, so a lower limit would be possible). Shortcut: `shortcut: the admin game list loads full-size logos, upgrade with a smaller limit for logos or a stored thumbnail if the list is slow on the Pi`.
- Not built: a server-side cache, ETag, signed URLs, an image history or an audit trail of images.
- Not built: images on the landing page, on groups, on modes, on activities, on genres or on game roles (REQ-0026).
- Not built: the per-game accent colour of F-030. When it is built, it overrides the genre accent, as REQ-0026 says.

### 12. Delivery in two PRs, logo first, and who owns what
This ADR and the docs changes merge first (docs only, no code). Then:

| PR | Scope | Owner |
|---|---|---|
| PR1 (logo) | Migration `0010_game_images.sql` (up and down, both kinds in the CHECK). Contract: `GameImageKind` `[logo]`, the three operations, `Game.logoVersion`, `Lobby.gameLogoVersion`, the three error codes; regenerated Go and TypeScript output in the same PR. Domain rules (point 6), application `GameImages`, PostgreSQL repository, transport (the upload exemption from `LimitBody`), the joins for `logoVersion` and `gameLogoVersion`, the log line. Gateway: three routes. Frontend: `gameImageUrl`, `GameLogo`, `GameImageField` for the logo in the game form, the logo in the game list, on Next up and on the lobby page, error messages, tests. Backend first in the PR (the contract with it), then the frontend commit, so the UI builds on the generated types. | backend-expert (contract, calendar, gateway); ui-ux-expert (frontend). DevOps: none (point 9). |
| PR2 (cover) | Contract: `GameImageKind` `[logo, cover]`, `Game.coverVersion`, `Lobby.gameCoverVersion`. Joins for the cover in the same reads. No migration. Frontend: `GameImageField` for the cover in the game form, `GenreFrame` cover layer with the fallback, the scrim token and the contrast test. | backend-expert (contract, joins); ui-ux-expert (frontend). |

The docs change that merges first also updates `docs/services.md` and the glossary in `CLAUDE.md`. The product owner amends REQ-0026 (the "when I save" wording, point 1) and REQ-0009 (fields per game, REQ-0026 says so).

### 13. Tests
- Domain (unit): `SniffGameImage` accepts real header bytes of PNG, JPEG and WebP and refuses GIF, SVG, HTML, text, an empty body, a truncated PNG signature and a JPEG signature with a PNG name (Content-Type is not used). `MaxGameImageBytes` boundary: 524288 accepted at the size step, 524289 gives `image_too_large`. `GameImageVersion` is 64 lowercase hex characters and equals `sha256` of the bytes.
- Application (fakes): non-admin gets `not_allowed` even for an invalid image; size is checked before type; type before `game_not_found`; `Remove` is idempotent; `Image` refuses a missing or old `v`, and never returns the bytes for a non-current version.
- Transport: a 100 KiB image is accepted (regression: `LimitBody` does not apply to the upload); 524289 bytes gives 413 `image_too_large`; unknown `kind` gives 404 `game_image_not_found`; malformed `gameId` gives 404 `game_not_found`; `GET` sends `Content-Type`, `Cache-Control: private, max-age=31536000, immutable` and `nosniff`. Routes of the new operations match the contract.
- PostgreSQL (build tag `integration`): migration up, down and up; the CHECKs refuse an unknown kind, an empty image, an image over the limit and an unknown media type; deleting a game removes its images; `Save` on a missing game gives `game_not_found`; a replace keeps one row per kind; lobby list and lobby get give `gameLogoVersion` after a set and `null` after a removal and for an open lobby; a removed game leaves its lobby with the name and `null`.
- Gateway: the three routes are session routes; `v` and the upload body reach `calendar`; `routes_contract_test` passes.
- Frontend: `gameImageUrl` builds the URL from the three parts; `GameLogo` shows the image with `alt=""` when a version exists, the monogram without one, and the monogram after an image error (the name appears once as text); the form maps each error code to its message; the upload and removal show an inline status and no toast; the "Remove image" button is `danger`.
- PR2: the contrast test of point 8 with the real token values; `GenreFrame` shows the genre pattern without a cover and after a cover error.
- Contract: `npm run lint:api`, and the CI check that generated Go and TypeScript match `api/`.

## Consequences
- `calendar` owns one more table (`game_images`), three new operations on one path, and three new error codes. No new service, dependency or external call. `auth`, DevOps (no change, point 9) and `pkg/` are not affected.
- Each lobby list and game read carries two more `LEFT JOIN`s on the primary key of `game_images`. The cost is small.
- The admin page shows up to one full-size logo per game. The browser caches each image for a year, so a second visit costs nothing.
- A game with an image removed by its admin shows the genre theme or the monogram at the next read. An open tab asks for the old version until its next data load: while the old bytes are in the browser cache they still show; otherwise the request gets 404 and the monogram or the genre theme shows until the next data load.
- Replacing an image changes the version, so the old bytes stay in the browser cache but no URL names them any more.
- Rollback of the migration loses only the images. The API then has no image, every endpoint for them is 404, and the frontend falls back.

## Alternatives considered
- **Image in the game save (base64 in JSON or multipart).** Atomic, but costs a third more bytes, a larger body limit on every game write, an edge change, and a three-state field. See point 1. Possible later, as its own ADR, if the user wants a single save.
- **Storage port with a file or object adapter.** No object storage exists on the Pi. A volume breaks stateless containers. Rejected until a store exists (YAGNI).
- **Images in `auth`, like avatars.** `auth` owns identity. A game is calendar's, and `calendar` would otherwise call `auth` for each game image. Rejected.
- **A new media service.** A new service for one table with no separate deploy reason. Rejected (ADR 0017 makes the same argument for the game list).
- **`hasLogo` boolean and a fixed URL with ETag (ADR 0018 style).** A replaced image does not show on an open page. Rejected (point 4).
- **Multipart upload.** Parsing and a field name for a single file. A raw body with its own `Content-Type` is one thing to read.
- **Server-side image processing (resize, crop, re-encode) with an image library.** A new dependency for a logo at a fixed small size and a cover cropped by CSS. Rejected (point 6, YAGNI). The browser crops and scales.
- **Background image in CSS for the cover.** Simpler markup, but no `onError`, so a broken cover would show nothing. Rejected (point 8).
- **Contrast checked on sampled cover images.** Samples say nothing about an image not sampled. Rejected for the computed bound (point 8).

## Open questions
None for the user. Decided 2026-11-15 (DECISION, user): point 1 (immediate upload) and point 4 (GET for any logged-in user).
- ASSUMPTION (REQ-0026): 512 KiB is 524288 bytes, the same convention as the 16 KiB body limit. Limits: PNG, JPEG and WebP only, one limit for both kinds.
- For the product owner (in parallel, not in this ADR): REQ-0026 "when I save the game" becomes "when I choose the file"; REQ-0009 amendment.

## Amendment 2026-11-15
Accepted by the architect on review of the PR1 backend. These change points 3, 4, 8 and 9 as written there.
1. The contract declares the media type `image/*` for the PUT body and the GET 200 response, not the three types. oapi-codegen v2.8.2 does not compile for three binary media types and binds the body only when the request's `Content-Type` matches, which conflicts with "ignore the Content-Type". The descriptions name PNG, JPEG and WebP; the server decides the type from the bytes only (points 3 and 4).
2. The generated TypeScript body type of `format: binary` is `string`, not `Blob`. The `File` is still the runtime body, and the upload is one function in `frontend/src/api/` (point 8).
3. Edge: no change; the 16 KiB default buffer stays, because a raised buffer was rejected (ADR 0009 amendment 2026-11-02 item 4). An image upload over 16 KiB uses `client_temp` on the edge container, which ADR 0009 item 4 accepts for bodies over 16 KiB. The fallback, if it is a problem, is `limit_conn` on the upload route, decided with DevOps then (point 9).
4. `docs/services.md` marks the game image routes and their error codes as built in PR1, not planned.

## Amendment 2026-11-16
1. Point 8: "Remove image" asks for confirmation in the existing alert dialog (ADR 0023) before the DELETE is sent. This is the destructive-action rule. REQ-0026 gets the same line from the product owner.
2. Point 8, naming: superseded by item 7. The `Avatar` component stays the initials look for people and groups; the monogram does not reuse it.
3. Port `GameImageRepository` (point 7): `Save(ctx, gameID, GameImage) (domain.Game, error)` writes the image and reads the game back in one transaction, so the answer is the game as stored. `Find(ctx, gameID, kind, version)` filters on the version in SQL, so a non-current version is never read. `Delete` is unchanged. `GameImages` no longer depends on `GameCatalog`.
4. The kind rule is one function in the domain, `CheckGameImageKind`. An unknown kind is refused there with the not-found error for the image.
5. Confirmed: an unknown `kind` is a path check that comes before permission. A non-admin gets 404 `game_image_not_found` for an unknown kind, as for a malformed `gameId` (point 3).
6. Rejected: on PUT, an unreadable body with an unknown kind must not give 400 `invalid_request`. Path checks come before the body (ADR 0001, step 2; the router runs the uuid path check before `LimitBody`). An unknown kind gives 404 `game_image_not_found` even when the body cannot be read. The kind check belongs with the other path checks, before the body read.
7. Point 8, monogram (replaces item 2 for the monogram): `GameLogo` draws the monogram itself with `initialsOf(name)` in its own rounded square at `--size-game-logo`, not with `Avatar`. Reason: `Avatar`'s round look is in `.initials-icon` in `global.css`; reusing it at another size and shape needs an override from outside, which ADR 0023 point 2 (rule a) forbids. The shared knowledge is `initialsOf`, one function. `Avatar` stays for people and groups. Ruled by the architect on the reviewer's round-2 BLOCKER; the code already does this, so no code change.
8. Point 8, size (replaces "one fixed box everywhere" for the logo box; DECISION, user, 2026-11-16, REQ-0026 Amendment 2026-11-16). Two sizes, both squares in the same rounded look:
   - `--size-game-logo: 2.5rem` (regular): the game list, the game form, the game choice of the create lobby form and of an open lobby's settings (REQ-0027) and the game headings under Game roles on the You page.
   - `--size-game-logo-large: 4rem` (large): the Next up card and the lobby page, where the game is central.
   `GameLogo` takes `size?: "regular" | "large"` (default `"regular"`) and sets `data-size`. The box is still fixed per size, so a loading image moves nothing inside one place. The monogram takes the box of its size, as the Amendment requires; its letters scale with the box through `[data-slot="game-logo"][data-size="large"]` in `global.css` using a heading font-size token, so the monogram does not look small in the large box. The regular monogram keeps its size. Point 8's "in a fixed box" and the `--size-game-logo` comment in `global.css` ("one fixed box everywhere") are read as "one fixed box per size". The comment is updated by the UI expert in the implementation PR; this ADR does not edit `global.css`.
   Reason: a 2.5rem logo is too small to be the centre of the Next up card and the lobby page. The size is per place, not per game, so it does not change the image rules of points 1 to 7.
   Not changed: the image is still `object-fit: contain`; the name stays text beside it; the logo is still `aria-hidden`. The phone rule of the Amendment (lobby page wraps, no sideways scroll) is the UI expert's check in the implementation PR.
9. Point 8, cover places (replaces "Not on ... the lobby list" for covers only; DECISION, user, 2026-11-16, REQ-0026 Amendment 2026-11-16). The game cover also shows on two more places, with the same `GenreFrame` cover layer, scrim and fallback as on Next up (`coverUrl`, `--color-cover-scrim`, the pattern when the cover fails):
   - the lobby page header (`features/lobbies/LobbyDetails.tsx`, `GenreFrame as="header"`): the cover fills the header behind the game logo, the label and the genre name. The motif stays over the cover.
   - each lobby row of the Group view list (`features/lobbies/LobbyList.tsx`, `GenreFrame as="li"`): the cover fills the row behind the link, the time, the creator, the player badge and the role slot badges.
   Not on the dashboard Day list, the week grid or the Group cards.
   - Contrast: no new colour and no new bound. The text these two places render is: `--color-text` (the label link, the time, the heading, the creator text, which a cover turns from muted to text, the genre name, which a cover turns to text, and the monogram letters on `--color-accent-tint`); `--color-accent` on `--color-accent-tint` (the player count, role slot and Flex badges); `--color-on-accent` on `--color-accent` (a full role slot). `frontend/src/genres/genreContrast.test.ts` asserts each pair on the white-cover plate. Both plates of a lobby row are tested directly: the row (scrim over white) and the hovered row. A covered row draws its hover tint over the scrim (`.row-list > .genre-frame[data-cover]::after`, z-index -1), so the hover stays visible and is part of the hovered plate. A new text colour in either place needs a test case before it is used.
   - The logo is an image, not text, so the bound does not apply to it. It sits on the cover as on Next up.
   - Performance: a list loads one cover per row. Rows of the same game share one URL, so the browser fetches it once. A cover is at most 512 KiB and is cached for a year by version (point 4), so the bytes are paid on the first visit and after a new upload. The Group view list has no paging (`listUpcomingLobbies`, ADR 0004), and lists are short in practice. No `loading="lazy"` now (YAGNI). The first step, if a list is measured to load slowly, is `loading="lazy"` on the row cover.
   - Row size: no rule. The row keeps its own size (`min-height` `--size-lobby-row`, height from its content, which wraps on narrow screens). The cover fills the box the row has, with `object-fit: cover` centred by default, so it is cropped and never stretched. A cover is art, so the crop is accepted. No aspect-ratio token and no row-specific cover size: a fixed box would clip the text or leave space when the row wraps.
   - Not changed: the cover is decorative (`alt=""`), its URL comes from `gameImageUrl`, and a cover that fails to load falls back to the pattern.
10. Point 8 and item 9, places of the game logo (replaces "Not on the landing page, the group list, the lobby list or the week blocks" for the logo only; DECISION, user, 2026-11-16, REQ-0026 Amendment 2026-11-16). The game logo also shows on:
   - each lobby row of the Group view list (`features/lobbies/LobbyList.tsx`): `GameLogo` at `regular` (item 8), before the label. On a covered row (item 9) the logo sits on the cover, as on Next up.
   - the week time grid blocks of the Group view (`features/lobbies/LobbyCalendar.tsx`) and of the dashboard (`features/dashboard/ThisWeek.tsx`), both on the shared grid in `frontend/src/calendar/`: `GameLogo` at `small` (item 11), before the label in the block. The small logo sits inline in the first text line of the block and is exactly one line tall, so it is never clipped itself; the game name may wrap onto one more line for it (see below); REQ-0015's "never a line cut in half" stays. Since the first line always shows, a block is never too short for the logo, so height never hides it. It is hidden by width instead: `.time-block` has `container-type: inline-size`, and `.time-block__logo` is hidden under `@container (width < 6rem)`, for narrow overlapping blocks. A test checks that the shortest block shows the logo. jsdom does not evaluate container queries, so the width hide is checked in screenshots. DECISION, user, 2026-11-17: the 6rem threshold stays; in blocks at least 6rem wide the logo may push the game name onto one more line, and in the shortest of these blocks that line can then fall outside the block (accepted).
   - The monogram follows the same places and sizes: in a week block it takes the `small` box, and the same hide rule applies.
   - Not changed: the Dashboard Day list, the Group cards and the landing page have no logo. The cover stays off the week grid and the Group cards (item 9).
   - The logo is decorative (`aria-hidden`, as in `GameLogo`). The label is the accessible text and its string is unchanged; the logo is never part of it. A week block that shows a new text colour needs a test case before it is used (item 9).
   Shortcut: `shortcut: week blocks and lobby rows load the full-size logo into a small box, upgrade with a smaller stored copy or a per-kind limit (point 11) or loading="lazy" if the week view is measured slow on the Pi`. Each game has one URL per version, so the browser fetches a logo once for all its blocks and rows.
11. Size (replaces the two-size list of item 8 for the type; DECISION, user, 2026-11-16). A third size, token `--size-game-logo-small` in `frontend/src/styles/global.css` next to `--size-game-logo`. Its value: `--size-game-logo-small: calc(var(--font-size-time-block) * var(--line-time-block))`, with the new token `--font-size-time-block: 0.75rem`. The box is exactly one line of the block's first line (15.6 px as built), and it is smaller than `--size-game-logo`. `GameLogo` takes `size?: "regular" | "large" | "small"` (default `"regular"`) and sets `data-size`. The places: `small` in the week blocks, `regular` in the lobby rows, the other places as item 8. The monogram letters scale per size in `global.css` as item 8 says. The image is still `object-fit: contain`, and the box is still fixed per size. `GameLogo` maps size to size and radius together: the small box uses `--radius-badge` instead of `--radius-control`, because a 15.6 px box with the 8 px control radius reads as round, like an avatar. The lobby feature's `LobbyGameLogo` takes an optional `size`, default `large` (Next up and the lobby page); the lobby rows of the Group view pass `regular`.

## Amendment 2026-11-17 (Game chip in the Member list, REQ-0021 Amendment 2026-11-17)
Amends point 5 (the reads that join `game_images`) and point 8 (the rule that the name is always shown as text beside the logo). Recorded with ADR 0022 Amendment 2026-11-17. The `GameLogo` component and its URL rule are unchanged.
- **Point 5 (reads).** The choice reads of the member list (`choicesOfMembersSQL`) and of the lobby player list (`choicesOfLobbyPlayersSQL`) join `game_images` on `(game_id, kind = 'logo')` with a `LEFT JOIN`, and select only `version`, as `gameLogoVersion` of `PreferredGameRole` (ADR 0022 Amendment 2026-11-17). The cover is not joined there. The rule of point 5 for list reads (no byte column) applies.
- **Point 8 (name rule).** Exception: in a Game chip of the Member list the game name is not shown as text (REQ-0021 Amendment 2026-11-17, user DECISION, 2026-11-17). The logo stays `aria-hidden`, as point 8 already requires. The name is in the chip's accessible name and in its Popover (ADR 0023 Amendment 2026-11-17). The logo size is `--size-game-logo` (2.5rem, the regular size of `GameLogo`). Everywhere else the name stays beside the logo, as REQ-0026 and this ADR say.
- **Chip size.** Replaced by Amendment 2026-12-03 below (Game chip logo size, 1.5rem).

## Amendment 2026-11-17 (cover side gradient)
DECISION, user, 2026-11-17 (REQ-0026 gets the same line from the product owner). The even scrim of point 8 (contrast) and item 9 (contrast) becomes a side gradient on the three cover places (Next up, the lobby page header, each lobby row). The dark colour and its contrast bound stay. What changes is that the dark part covers only the text side, and the rest of the cover shows. The even scrim barely showed because its alpha is set by the gold role slot badge over white (point 8).
1. Tokens (`frontend/src/styles/global.css`, `:root`; the UI expert writes them in the implementation PR, this ADR does not edit `global.css`):
   - `--color-cover-scrim`: unchanged, `rgba(10, 10, 13, 0.83)`. The dark end, at full alpha, from the text side to the stop.
   - `--color-cover-scrim-fade`: `rgba(10, 10, 13, 0.1)`, the light end. ASSUMPTION: "almost no scrim". Tuned in the browser check of item 3.
   - `--cover-scrim-stop`: `60%`, the position from the text side (the left edge) where the dark part ends. A percentage, so the gradient scales with the frame from 47.5rem to the 100rem main area. ASSUMPTION. Tuned in the same check.
   - In `@media (max-width: 47.499rem)` (the phone breakpoint, the same literal as the app shell): `--cover-scrim-stop: 80%`. On phones the text spans most of the frame, so the dark part covers the text column and a narrow strip at the right edge (the last 20%, where no text sits) shows the art. The strip fades in the same way; no hard edge. The stop is never above 80% on phones.
   - Limits set by the product owner's ASSUMPTIONs in REQ-0026: the fade colour is at most 20% opaque at the right edge (`--color-cover-scrim-fade` is 0.1, so it is inside the limit), and the gradient has no hard edge (a linear fade, no second stop). Both hold at every width.
2. Build: one declaration in `GenreFrame`'s stylesheet, on the existing rule `.genre-frame[data-cover]::before` (today `background: var(--color-cover-scrim)`):
   `background: linear-gradient(to right, var(--color-cover-scrim) var(--cover-scrim-stop), var(--color-cover-scrim-fade));`
   The dark colour holds from the start edge to the stop, then fades to the end colour. ASSUMPTION: the app is left to right, so the text side is the left edge. The gradient is built only in `GenreFrame`'s CSS. The three places get it through `coverUrl` and `data-cover`. No place has its own gradient, stop or colour.
   Paint: a static gradient on the existing pseudo-element, painted once with the cover. No transition, no animation, no new element or layer, and the image layer is unchanged. The existing test that reads the genre rules for `transition` and `animation` covers it. A cover that fails to load removes `data-cover`, so the gradient is not drawn and the pattern shows as before.
3. Layout rule (a new rule, the part of point 8 that the even scrim made unnecessary): in each covered place, every text element and every badge lies inside the dark part. Its right edge is at most `--cover-scrim-stop` of the frame's width (60% on wider layouts, 80% under 47.5rem). The UI expert checks this in the browser (`getBoundingClientRect`) at 1280 px, at 760 px and at 375 px, for the Next up card, the lobby page header and a lobby row, with the longest fixture name and the most badges. The numbers go in the handover. How it is met (a `max-width` on the text column or a layout change) is the UI expert's choice. Text past the stop is a `BLOCKER`. Not covered: the genre icon (top right, decorative, `aria-hidden`), the motif (decorative) and `GameLogo` (an image, placed at the start edge).
4. Contrast test (`frontend/src/genres/genreContrast.test.ts`, the same file):
   - The text plates do not change. They use `--color-cover-scrim` at full alpha over pure white, the bound of point 8 and item 9. Text inside the dark part passes 4.5:1 (3:1 for large text) as before.
   - The fade is not a text plate. No test computes text on `--color-cover-scrim-fade`, because point 3 keeps text off it.
   - New assertions, read from `global.css` the way the file already reads the stylesheet: (a) the `[data-cover]::before` rule uses `--color-cover-scrim` for its dark colour, `--cover-scrim-stop` for the stop and `--color-cover-scrim-fade` for the end, as in item 2; (b) the phone media query sets `--cover-scrim-stop` to `80%`, and `--color-cover-scrim-fade` has an alpha of at most 0.2.
   - jsdom has no layout, so point 3 is a browser check, not a CI test. No end-to-end test is added to CI in this amendment (YAGNI).
5. Not changed: `coverUrl`, the fallback to the pattern after an error, the genre accent border and icon, the hover tint over covered rows (`z-index: -1`), the performance rules of item 9, and the glossary. The term "Game cover" names no scrim, so CLAUDE.md is unchanged.
6. Alternatives considered:
   - A lower alpha on the even scrim: rejected. The gold role slot badge over white needs 0.83 (point 8), so a lower value fails contrast.
   - A second element or a per-place gradient: rejected. One rule in `GenreFrame` serves all three places (DRY).
   - A stop in pixels (for example 36rem): rejected. A fixed length leaves the fade too short on a 760 px frame; a percentage scales with the frame.
   - A vertical gradient on desktop: not asked. The user chose a side fade.
   - A full dark frame on phones (stop at 100%): rejected, the art would not show on phones at all. The 80% stop keeps a strip of art.
   - A vertical fade on phones: not asked. Upgrade path, if a phone layout needs it: a `shortcut:` comment in the CSS names it.
   For the product owner (in parallel, not in this ADR): REQ-0026 states the side gradient, the dark part behind the text, the 80% phone stop and the 20% limit at the right edge.

## Amendment 2026-11-18 (REQ-0028, items 1 and 2: gold rule, genre border, scrim bound)
DECISION, user, 2026-11-18 (REQ-0028; REQ-0026 Amendment 2026-11-18). Where it differs from points 8 and 9, Amendment 2026-11-16 item 9 and Amendment 2026-11-17, this amendment wins. Everything else in those stands.
1. **No genre border on the cover places.** On Next up, the lobby page header and each lobby row of the Group view, the genre accent border is not drawn (ADR 0016 Amendment 2026-11-18). The genre icon stays. The cover, its side gradient, the `coverUrl` rules and the fallback to the pattern are unchanged.
2. **Text colours on the covered places** (the text list of Amendment 2026-11-16 item 9 and point 8, REQ-0028 item 1):
   - Counts are in `--color-text`, with tabular figures: the player count, a role slot count that is not full, and the Flex N count (ASSUMPTION in REQ-0028 item 1, read as a count). The count badge background is the neutral surface `--color-surface`, not gold. The gold uses are the closed list of REQ-0028 item 1 only.
   - A full role slot keeps `--color-on-accent` on `--color-accent` (gold is the state).
   - Next up: the countdown and "Running" are `--color-accent` on the card's plate. This is a new text colour on a cover plate, so it needs a test case (item 9).
3. **Scrim bound rechecked; alpha kept.** `--color-cover-scrim` stays at `rgba(10, 10, 13, 0.83)`. The derivation in Amendment 2026-11-17 item 6 ("the gold role slot badge over white needs 0.83") does not hold: the gold badge fill needs about 0.58 for 3:1 (a non-text object). The bound that came near 0.83 was the gold count text on the accent-tint badge (4.5:1, about 0.75), which item 2 removes. The bounds now, for the scrim over pure white (WCAG relative luminance; the count badge is `--color-surface` composed over the scrim):

   | Text or fill on the plate | Required | Minimum alpha |
   |---|---|---|
   | Gold countdown and "Running" on Next up (text) | 4.5:1 | about 0.69 |
   | `--color-text` on the `--color-surface` count badge | 4.5:1 | about 0.63 |
   | `--color-text` on the plate | 4.5:1 | about 0.61 |
   | Gold full role slot (fill, non-text) | 3:1 | about 0.58 |

   Result: the binding bound is about 0.69 (gold countdown). At 0.83 the gold on the plate is 7.8:1, and every row passes, so 0.83 is kept. A lower alpha, for example 0.70, would pass too; it changes the look of the cover side and needs the browser check of Amendment 2026-11-17 item 3, so it is not decided here.
4. **Layout rule unchanged.** Every text element and badge still lies inside the dark part (Amendment 2026-11-17 item 3).
5. **Tests.** `frontend/src/genres/genreContrast.test.ts` gets the cases of item 2: gold on the Next up cover plate, and `--color-text` on the `--color-surface` count badge over the plate. Both must pass at the token alpha.
6. **Glossary.** The row "Game cover" in `CLAUDE.md` says the genre icon stays, with no accent border (updated in the same change).

## Amendment 2026-11-21 (ADR 0028, REQ-0029)
- Covers are not shown anywhere in the redesign (REQ-0029 item 10, user DECISION 2026-11-21). Upload, storage and `coverVersion` are unchanged. The cover places of Amendments 2026-11-16 (point 9), 2026-11-17 and 2026-11-18 are removed from the UI.
- Logos are not in running order blocks (point 10 of Amendment 2026-11-16 for week blocks is removed). The logo sizes stay for the remaining places. `--size-game-logo-small` is removed with the old grid in PR3a.
- `GameLogo` and the Monogram are squares (no rounded corners). The Monogram keeps its letter-size rules.
- The genre cover layer of point 8 goes with `GenreFrame` in PR5a (ADR 0028 section 7).

## Amendment 2026-11-25 (game cover removed, REQ-0026 Amendment 2026-11-25)
Status: Accepted (2026-11-25). DECISION, user, 2026-11-25: "ta bort omslagsbilden helt" (remove the cover image completely). Requirement: REQ-0026 Amendment 2026-11-25.

Context: covers are shown nowhere since ADR 0028 section 7 and Amendment 2026-11-21 of this ADR. What is left is an upload that shows nothing, a storage kind and a version field. No requirement needs them (YAGNI). The user accepted that stored covers are deleted and cannot be restored.

This amendment supersedes the cover parts of points 1, 2, 3, 4, 5, 8 and 9 and of Amendments 2026-11-16 (cover places), 2026-11-17 (cover gradient) and 2026-11-18 (cover genre border). The logo parts of those points stay as they are.

### 1. What is removed
- **Table `game_images`:** the CHECK on `kind` allows `logo` only. The rows of kind `cover` are deleted by migration 0012. No copy is kept.
- **Contract `api/calendar/openapi.yaml`:** schema `GameImageKind` is `enum: [logo]`. `Game.coverVersion` and `Lobby.gameCoverVersion` are removed. The descriptions that name them (the `v` parameter of `getGameImage`, `GameImageKindPath`, the `Game` and `Lobby` schemas) name the logo fields only. The generated files `services/calendar/internal/transport/gen/publicapi/gen.go` and `frontend/src/api/gen/calendar.ts` are regenerated, never edited by hand.
- **Calendar backend:** `domain.gameImageKinds` is `["logo"]`. `Game.CoverVersion` and `Lobby.GameCoverVersion` are removed. The cover join (`game_images` alias `cover`) and its columns are removed from `joinImagesSQL`, `listGamesSQL`, `selectGameSQL` and `listGroupGamesSQL` (its GROUP BY too) in `infrastructure/postgres/games.go`, and from `selectLobbiesSQL` and its scan in `infrastructure/postgres/lobbies.go`. `transport/games.go` and `transport/lobbies.go` stop mapping the field. `preferred_game_roles.go` joins the logo only already and stays.
- **Frontend:** the cover `GameImageField` in the game form and in `features/games/GameList.tsx`; the `cover` entry of `VERSION_FIELD` in `features/games/useGameImage.ts`; the `cover` keys of the messages `gameImage`, `gameImageHint`, `gameImageRemoveHeading` and `gameImageRemoveConfirm` in every catalog under `frontend/src/i18n/messages/`; the cover part of the "Game added" toast text (REQ-0022 item 6); the rules `.cover-preview` and its tokens `--ratio-cover-preview` and `--width-cover-preview` in `frontend/src/styles/global.css`; every fixture and test that uses `coverVersion`, `gameCoverVersion` or the kind `cover`.

### 2. What stays
- **Logo, unchanged:** the rows of kind `logo`, the size limit (512 KiB), the type rules by bytes (point 6), the version as the hex SHA-256 (point 4), the URL with `v`, `logoVersion` and `gameLogoVersion`, the Monogram and `GameLogo`.
- **The path `/api/games/{gameId}/images/{kind}` with its three methods stays, with `kind` as an enum of one value, `logo`.** This is the minimal contract. A route `/api/games/{gameId}/logo` would change the gateway routes (`services/gateway/internal/transport/router.go` lines 152 to 154), their tests, the URL builder `gameImageUrl` and the contract, for no gain now. It also keeps the one handler and one rule set of point 3. A later picture kind is an additive enum value, as point 3 already planned.
- **The column `kind` of `game_images` stays** as part of the primary key `(game_id, kind)`. Dropping it would change the key and every query, for no gain.
- **Removing the response fields is safe for the API:** the only consumer is the frontend, shipped in the same PR, and both fields were optional in the contract.

### 3. The answer to a request with the kind `cover`
A request with `kind` `cover` gets the answer that any unknown kind gets today, from `domain.CheckGameImageKind`. No new code path is added, the value `cover` is not special-cased, and nothing is stored.
- `GET /api/games/{gameId}/images/cover?v=...`: 404 `game_image_not_found`.
- `PUT`: 404 `game_image_not_found`, before the body is read and before the admin check (403).
- `DELETE`: 404 `game_image_not_found`, before the admin check (403).

The order of the other checks is the order of the contract. No 400 is used: the 404 is what the code returns for `banner` today, and a change would also change that answer.

### 4. Migration 0012 (`services/calendar/migrations/0012_remove_game_cover.sql`)
```sql
-- +goose Up
-- Removes the game cover (REQ-0026 Amendment 2026-11-25, ADR 0026 Amendment 2026-11-25). The cover rows are deleted and cannot be restored.
DELETE FROM game_images WHERE kind = 'cover';
ALTER TABLE game_images DROP CONSTRAINT game_images_kind_check;
ALTER TABLE game_images ADD CONSTRAINT game_images_kind_check CHECK (kind = 'logo');

-- +goose Down
-- Restores the constraint only. The cover rows deleted by Up are not restored (ADR 0026 Amendment 2026-11-25).
ALTER TABLE game_images DROP CONSTRAINT game_images_kind_check;
ALTER TABLE game_images ADD CONSTRAINT game_images_kind_check CHECK (kind IN ('logo', 'cover'));
```

- The number is the next free one after 0011. If another migration takes 0012 first, the next free number is used (point 2 rule).
- The CHECK constraint `game_images_kind_check` from migration 0010 is replaced. Nothing else depends on it.
- goose runs the migration in one transaction. The table holds at most one logo per game, so the lock of the `ALTER` is short.
- **Rollback plan:** `Down` restores the schema, so the database accepts `cover` again. It does not restore data: the covers deleted by `Up` are lost, as the user accepted. After a `Down` the old code reads no cover rows, so every game shows its logo or its Monogram, and the absent `coverVersion` is valid for the old clients (the fields were optional).
- **Old binary without `Down`** (the old code runs on the migrated schema): an upload of a cover gives 500, because the CHECK refuses the row. Logo writes are unaffected. This is the only failure mode, and it needs an upload attempt of a cover.
- **Optional for operations:** a `pg_dump` of the `calendar` database before the deploy keeps the covers. The decision does not require it; the DevOps expert may take one as a precaution.

### 5. PR split
One PR (branch `remove-cover`) with the contract, the regenerated types, migration 0012, the calendar backend, the frontend, the tests and the docs. Reason: the generated types of both sides change together, and removing the fields breaks the frontend build if the frontend is left out. One review for the whole requirement (CLAUDE.md, step 5). Work order inside the PR: contract and migration first (backend expert), then the regenerated TypeScript types and the frontend (UI/UX expert).

### 6. Tests
- **Domain:** `NewGameImage("cover", ...)` gives `ErrGameImageNotFound`, before the bytes are checked. The kind test names `cover` as the removed kind.
- **Application and transport:** GET, PUT and DELETE with the kind `cover` give 404 `game_image_not_found` and store nothing. The `banner` cases stay.
- **JSON:** a `Game` and a `Lobby` response has no `coverVersion` and no `gameCoverVersion` key.
- **Integration (PostgreSQL, `game_images_integration_test.go`):** a row of kind `cover` is gone after `Up`, and the logo row of the same game is unchanged; an insert of kind `cover` fails after `Up`; after `Down` such an insert is accepted again and no cover row comes back.
- **Frontend:** the game form and the game list show one image field (logo); the "Game added" toast text has no cover part; `gameImageUrl` is only called for the logo. The cover cases of `GameImage.test.tsx`, and the cover fixtures and assertions of `Lobbies.test.tsx`, `LobbyDetailPage.test.tsx` and `Dashboard.test.tsx`, are removed; their other assertions stay.
- **Gateway:** no change. Its tests use the logo.

### Consequences
- Upload, storage and the version field of covers are gone. A game has at most one image, the logo.
- The stored covers are lost. The user accepted this.
- A later game picture needs its own requirement and its own kind: an additive enum value and a migration that widens the CHECK.

### Alternatives considered
- **Keep the cover rows and the field, hidden in the UI.** Rejected: data with no use, and the upload would still accept files that nothing shows.
- **Rename the route to `/api/games/{gameId}/logo`.** Rejected for now: churn in the gateway, its tests, the URL builder and the contract, with no gain (section 2).
- **Drop the `kind` column.** Rejected: it changes the primary key and every query, for no gain (section 2).
- **Answer `cover` with 400 `invalid_request`.** Rejected: the code gives 404 `game_image_not_found` for every unknown kind, and the contract says so. Two answers for unknown kinds would be harder to explain.

## Amendment 2026-12-03 (Game chip logo size, amends the Amendment 2026-11-17)
DECISION, user, 2026-12-03 (feedback: the Game chips are "big and clumsy").
1. **Chip size (replaces the size sentence of point 8 in the Amendment 2026-11-17).** The logo in a Game chip of the Member list is `--size-game-logo-small` (1.5rem), not `--size-game-logo` (2.5rem). `GameLogo size="small"` is used by `GameChip` only. The name rule of point 8 is unchanged.
2. **Token (amends point 11).** The token `--size-game-logo-small` keeps its name and the `small` size keeps its name, but their value is 1.5rem for the Game chip only. The `calc` value of point 11 is not built, and week blocks show no logo (ADR 0028 section 7), so no other place uses `small`.
