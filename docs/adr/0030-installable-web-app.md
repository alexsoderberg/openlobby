# 0030. Installable web app: manifest, App icon files and no service worker
Status: Accepted (2026-12-02), amended 2026-12-02 (section 3a: the App icon is decided; section 4: no `always` on `Cache-Control`, merge order; section 5: the login question waits for the device test)

## Context
REQ-0031 (F-046) lets a member add OpenLobby to the home screen of an Android or iPhone and open it full screen. The user decided: installed from the browser, no store app, no offline use, no push, the name "OpenLobby", a custom logo that is not chosen yet, and one extra Discord login in the installed app on iOS. The requirement's "For the architect" section asks for the smallest install setup, a decision on a service worker, the freshness rule for a new deploy, login in standalone mode, safe areas, the icon pipeline and cache headers.

What exists today (checked 2026-12-02):
- `frontend/index.html` already has `viewport-fit=cover`. It has no manifest, no icon link and no service worker. `frontend/public/` holds only `fonts/`, so Vite copies nothing else to the build root.
- `frontend/src/styles/global.css` already pads the Top bar (`.top-bar`, `padding-top: env(safe-area-inset-top)`) and the Tab bar (`.tab-bar`, `padding-bottom` with `env(safe-area-inset-bottom)`).
- `infra/frontend/nginx.conf` serves the build with `try_files $uri $uri/ /index.html` and sets no `Cache-Control`. A browser may therefore reuse an old `index.html` by heuristic caching. A missing file under `try_files` returns `index.html` with status 200, so a status check alone cannot find a missing icon.
- `infra/edge` forwards `/` and `/api/` to `gateway`. `gateway` reverse-proxies non-API paths to `frontend` and passes the response headers on, so the frontend's cache headers reach the browser unchanged.
- ADR 0005 sets the session cookie `ol_session` as `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, and the binding cookie `ol_login` as `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/api/auth/callback`, `Max-Age=600`. `returnTo` is a same-site relative path, so `/invite/{token}` is allowed (ADR 0005, ADR 0007).
- ADR 0019 closes the live stream while the page is hidden. A standalone app is hidden in the same way when it is in the background, so this needs no change.
- CI runs `npm test` and `npm run build` in the frontend job (`.github/workflows/ci.yml`). A check in the frontend's test suite therefore fails the build.

## Decision

### 0. Pull requests
The PRs that implement this ADR and REQ-0031. The names are used in this ADR and in the requirement.
- **I1** (DevOps): the cache headers of section 4 in `infra/frontend/nginx.conf`, and their smoke-test checks in `infra/smoke-test.sh`.
- **S1** (UI/UX, then frontend): the signal colour change of ADR 0028 Amendment 2026-12-02 (`--color-signal` to Volt). It goes before W2, so the App icon files are exported in the final colour.
- **W1** (frontend): the manifest of section 2, its link in `index.html`, and the manifest checks of section 3 in `webAppManifest.test.ts`.
- **W2** (frontend, UI/UX for the files): the App icon files and the icon links of section 3 (`apple-touch-icon`, favicon), the Apple meta tags of section 6, and the icon checks of section 3 in the same test file. W1 and W2 deploy together, because the manifest names icons that only W2 adds. W2 is complete only when the user has run the iPhone device test of sections 5 and 6 on it, and the result is recorded in the PR.
- **W3** (frontend): Install help, the two text lines of REQ-0031 Decision 6 on the You page.

### 1. No service worker
The app has no service worker. Neither platform needs one to install the app: iOS "Add to Home Screen" uses the touch icon and the `<title>` (section 2), and Android Chrome's install option is based on the manifest (name, icons of 192 and 512 px, a maskable icon, `start_url`, `display`) served over HTTPS. ASSUMPTION: current Chrome does not require a fetch handler for the install option. Offline use is out of scope (REQ-0031), so a service worker would only add a cache that can serve an old shell.

Device test (DECISION, user, 2026-12-02): the user tests on an iPhone only. Android is not device-verified, and an Android tester is a bonus, not a gate. So the install option on Android is not checked on a device before W2 closes. Its risk is handled in three parts: (a) the manifest criteria of section 3 are checked by the frontend test in CI, so a broken manifest fails the build; (b) the install option itself is not claimed as verified on Android; (c) if an Android user reports that no install option is shown, the architect amends this ADR with the smallest service worker: one file `frontend/public/sw.js` with one `fetch` listener that passes every request to the network, with no cache, registered in `frontend/src/main.tsx`. It would change no freshness rule of section 4.

### 2. Web app manifest
File `frontend/public/manifest.webmanifest`, served at `/manifest.webmanifest`. Linked from `index.html` with `<link rel="manifest" href="/manifest.webmanifest">`.

```json
{
  "name": "OpenLobby",
  "short_name": "OpenLobby",
  "start_url": "/",
  "scope": "/",
  "display": "standalone",
  "background_color": "#161412",
  "theme_color": "#161412",
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "/icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
```

- `scope: "/"`: every route of the app is inside the scope, so `/invite/{token}` and the logged-in pages stay in the installed app where the platform allows it.
- `start_url: "/"`: Home when logged in (ADR 0014), the landing page with the Discord login when not.
- Colours: the Stage ground `--color-ground` (`#161412`, `frontend/src/styles/global.css`). A JSON file cannot read a CSS token, so the one duplicate is tied to the token by a test (section 3). `theme_color` is the status bar colour on Android.
- No `id`, `lang`, `description` or `shortcuts`: not needed (KISS).
- iOS does not read the manifest for the home screen name or icon. It uses the `<title>` ("OpenLobby") and the touch icon below.

### 3. Icon files and checks
The App icon is the logo chosen by the user (section 3a). The pipeline:

| File (`frontend/public/`) | Size | Use | Pixel format |
|---|---|---|---|
| `icons/icon-192.png` | 192 px | manifest, purpose `any` | RGBA allowed |
| `icons/icon-512.png` | 512 px | manifest, purpose `any` | RGBA allowed |
| `icons/icon-maskable-512.png` | 512 px | manifest, purpose `maskable`: the ground colour fills the whole square, the mark sits inside the centre circle of 80 % of the width (Android's safe zone) | opaque RGB, no alpha |
| `icons/apple-touch-icon.png` | 180 px | `<link rel="apple-touch-icon">`; iOS rounds the corners itself, so it is a full-bleed square | opaque RGB, no alpha |

- The master is the chosen SVG, kept at `docs/design/app-logo/` by the UI/UX expert. The PNGs are exported from it and committed. No build step generates them and no image library is added.
- Favicon: no separate file. W2 adds `<link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png">` (the accepted default, REQ-0031 Decisions item 8).
- `index.html` adds `<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">`.
- The frontend test suite (`frontend/src/install/webAppManifest.test.ts`) checks, reading the files with `node:fs`: the manifest fields of section 2; `background_color` and `theme_color` equal `--color-ground` in `global.css`; every `src` in the manifest and the touch icon exist; each PNG starts with the PNG signature and its IHDR width and height match the size; the maskable and touch icons have colour type 2 (no alpha); `index.html` links the manifest and the touch icon. A missing file fails here, because `try_files` would otherwise serve HTML.
- The look (safe zone, legibility at small sizes) is confirmed by the user on his phones, as REQ-0031 requires. No automated check.

### 3a. The chosen App icon (DECISION, user, 2026-12-02)
- Concept "Open seat, dark": an O with one quarter open and a dot at the end of the opening, drawn in the signal colour on the ground colour. The mark is in Volt `#c6f03a` (`--color-signal`, ADR 0028 Amendment 2026-12-02); the ground is `#161412`, as in the manifest.
- Master: `docs/design/app-logo/open-seat-dark.svg`. It is the source of every App icon file. A change of the logo changes the master first, and then the PNG files are exported from it again.
- Export: the four PNG files of section 3 are exported from the master by the UI/UX expert and committed to `frontend/public/icons/`. The build does not generate them.
- Browser tab icon (favicon): the same logo. No separate favicon file. `index.html` links `icons/icon-192.png` as `rel="icon"` (the default accepted by the user).
- Safe zone: the mark lies within 150 of the 256 px centre (about 59 % of the width), inside the 80 % safe zone of the maskable icon (radius 205 px). The maskable icon is the master itself, because the master already has a full ground square.

### 4. Freshness and cache headers
Installed app and browser load the same files. Without a service worker the app reads `index.html` from the network on every start, so a new deploy is seen on the next open (within one reload). Changes in `infra/frontend/nginx.conf` (the frontend container, DevOps):

```nginx
location /assets/ {
    add_header Cache-Control "public, max-age=31536000, immutable";
}

location / {
    add_header Cache-Control "no-cache";
    try_files $uri $uri/ /index.html;
}
```

- Amendment 2026-12-02 (DECISION, architect): `add_header Cache-Control` is written **without** `always`. Without `always` nginx sets the header only on the success and redirect codes (200, 201, 204, 206, 301, 302, 303, 304, 307, 308), so a `404` carries no `Cache-Control`. With `always` a missing hashed file under `/assets/` would answer `404` with `public, max-age=31536000, immutable` and be cached by the browser for a year. Rule for every `Cache-Control` in `infra/frontend/nginx.conf`: no `always`. The smoke test checks that a missing `/assets/` file answers `404` with no `Cache-Control`.
- Amendment 2026-12-02: `/icons/` and `/fonts/` are a regex `location ~ ^/(icons|fonts)/` with `Cache-Control: no-cache` and no `try_files`, so a missing file is a `404` and never the `index.html` fallback (section 3). The regex location takes precedence over `location /`, so it is not caught by the fallback.
- Amendment 2026-12-02: merge order of the PRs of section 0 is S1, W3, then W1 and W2 together, then I1. I1's smoke-test checks of the manifest and the icons have no skip, because the files exist only after W1 and W2.
- `/assets/` holds Vite's hashed build output. Its names change with every build, so it can be cached for a year.
- Everything else (`index.html`, the single-page fallback for `/invite/...`, the manifest, the icons, the fonts) is revalidated on each load. nginx answers `304` with its `ETag` and `Last-Modified`, which is cheap on the Pi.
- `edge` is not changed. Its `location /` in `infra/edge/app.inc` only sets `proxy_pass`, so upstream headers pass through, and `infra/edge/default.conf.template` sets `Cache-Control: no-store` only in `@login_failed` (lines 40 to 41) and in `host-proxy.conf.template` (ADR 0009). No `Cache-Control` is added to `/`.
- `/api/` gets no new header and no cache. Without a service worker nothing caches it, and the Go services send no `Last-Modified`, so browsers do not cache these responses heuristically. The smoke test checks that no `/api/` response carries `max-age`.
- The manifest must be served as `application/manifest+json`. If the nginx image's `mime.types` does not map `webmanifest`, DevOps adds `types { application/manifest+json webmanifest; }` in the `location` that serves it, and the smoke test checks the header.

### 5. Login and session in the installed app
No change to the login flow or to ADR 0005. The rules stay: `ol_session` `Secure; HttpOnly; SameSite=Lax; Path=/`; `ol_login` as above; `SameSite=Lax` stays, because it still sends the cookie on the top-level redirect back from Discord.

- Android: an installed app uses the browser's cookie store. A session made in Chrome applies to the installed app, and the other way round.
- iOS: the installed app has its own cookie store, so it needs one login of its own. Accepted by the user (REQ-0031, Decision 4). The app shows the landing page, with no error, when no session exists.
- DECISION, user, 2026-12-02: whether the login in the installed app needs a change is decided after the device test, on its result. The check is iPhone only. Until then the question is open, and this ADR decides nothing about it.
- Open risk, tested on an iPhone before W2 closes (iPhone only; the Android login is not tested and not claimed). The Discord page is outside the app's scope. The platform may open it in Safari (iOS), and the callback then returns to the browser, not to the installed app. The `ol_login` cookie is set where the login started, so a callback in another cookie store is refused with `login_failed` (ADR 0005). If the test fails, the flow is not changed by code here: the result goes to the user, who decides.

### 6. Safe areas
The layout rules already exist (Context). Decided:
- `index.html` keeps `viewport-fit=cover`.
- The Top bar and the Tab bar keep their `env(safe-area-inset-*)` rules. The Top bar's height includes the top inset (`--size-top-bar-total`), so the Top bar, in the signal colour, covers the status bar area.
- W2 adds `<meta name="apple-mobile-web-app-capable" content="yes">` and `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">`. The status bar then sits on the page, so that the Top bar, not the system, fills its area. Checked on an iPhone with a notch (REQ-0031). If the check shows otherwise, the style value changes in the same PR.
- No new CSS value is needed on the landing page: its top bar already has the inset padding.

### 7. Glossary (CLAUDE.md)
The four terms "Installed app", "App icon", "Web app manifest" (technical documents only) and "Install help" (the two text lines on the You page, REQ-0031 Decision 6) are in the glossary of CLAUDE.md, added with this ADR. "PWA" is on the Avoid list of each of them. The user decided their meaning on 2026-12-02 (REQ-0031 Decisions).

### 8. No new dependency
No Vite PWA plugin, no Workbox and no image tool. The manifest is one JSON file and the checks are one test file that reads the files.

## Consequences
- The installed app has no offline mode. With no network, Android and iOS show their own offline page, as the browser does. REQ-0031 allows this ("the same connection error state as the browser"). A future offline need requires a new ADR and a service worker.
- Freshness depends on the headers of section 4. A wrong header in `infra/frontend/nginx.conf` would be caught by the smoke test only when the stack runs, so the header check stays in the smoke test (DevOps).
- The manifest's colours are a second copy of one token. The test is the guard; there is no other copy.
- Open platform risks (section 5 and 6) are decided by the iPhone device test, not by the code. Until the test has run, the iOS login criteria are not claimed as met. The Android install option and Android login are not claimed as verified, because no Android device test is planned; the trigger in section 1 covers the install option.
- No API, no service boundary and no new service change. `docs/services.md` lists the manifest and the icons under the frontend.
- The logo is a content change: the PNG files and the chosen SVG master can change without any code change, as long as the sizes and the no-alpha rule hold.

## Alternatives considered
- **Vite PWA plugin (`vite-plugin-pwa`) with Workbox:** generates a manifest and a precaching service worker. Rejected: a new dependency, a service worker that caches the app shell (offline use, which REQ-0031 excludes), and a generated manifest that is longer than the file it replaces.
- **A service worker with a fetch handler from the start:** rejected for now. It is needed only if an Android user reports that no install option is shown (section 1), and then only as the passthrough file.
- **Store app or a wrapper app (Trusted Web Activity, Capacitor):** rejected by REQ-0031 (no store app) and by the vision (no native app in the MVP, amended by note).
- **An in-app install button:** rejected by REQ-0031 (out of scope). Also iOS has no install prompt.
- **Detecting whether the app is installed, to hide the install help:** rejected by REQ-0031 (ASSUMPTION: no detection in the first version).
- **Cache-busting query strings on `index.html` instead of `no-cache`:** rejected. The fallback for `/invite/...` would need a rewrite rule, and `no-cache` is one line.
- **Changing the cookie to `SameSite=None` for the installed app:** rejected. It would weaken the protection of ADR 0005 for no gain, because the login redirect needs only `Lax`.
