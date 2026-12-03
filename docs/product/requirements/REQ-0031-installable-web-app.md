# REQ-0031. Installable web app on phones
Status: Implemented (2026-12-03)
Feature: F-046
Priority: Should

Verified 2026-12-03 on one iPhone (Add to Home Screen, App icon, full screen, status bar against the Top bar, Discord login and invite link in the installed app; PR #191 comment). Android not tested (DECISION, user, 2026-12-02). Not recorded separately: browser tab icon, App icon legibility at small sizes, the Install help lines, background behaviour.

Decided by the user on 2026-12-02. All seven open questions of the draft are answered; the answers are recorded under Decisions below. The logo was chosen on the same day (Decisions, item 8). The user decided that the app is installed from the browser; no store app.

## Problem
Members open OpenLobby from a browser tab on their phone. A bookmark or a saved link is needed each time, the app has no icon among their apps, and it opens with the browser's address bar and tabs around it. The need: one tap from the phone's home screen to the lobbies, and the app opens like the other apps on the phone.

## User story
As a member on my phone I want to add OpenLobby to my home screen and open it from there full screen so that I can check and join lobbies in one tap.

## Acceptance criteria

Installation:
- Given that the app is served at its public address over HTTPS, when I request its web app manifest, then the manifest gives the name "OpenLobby" and a short name, a start address at the root of the app, the display mode `standalone`, the Stage ground colour as background colour and theme colour, icons of at least 192 px and 512 px, and an icon of 512 px that Android can show as a maskable icon. The 180 px icon for iOS is not in the manifest: the app's page head links it (`<link rel="apple-touch-icon">`, ADR 0030), and the automated check (next criterion) covers that link and its file too.
- Given that the manifest or a required icon file is missing or does not meet the previous criterion, when the automated checks run, then the build fails (CI).
- Not gated, not verified by the user (DECISION, user, 2026-12-02): given that I open the app in Android Chrome, when I use the browser's install option, then OpenLobby is added to my home screen with the App icon and the name "OpenLobby". The manifest and icon criteria are checked in CI, and a device problem reported later is handled then. A test on an Android phone is a bonus, not a gate (see Verification).
- Given that I open the app in Safari on iOS, when I choose "Add to Home Screen" from the Share menu, then OpenLobby is added to my home screen with the App icon and the name "OpenLobby". Checked by hand on an iPhone (DECISION, user, 2026-12-02).
- Given that the app is not installed, when I use it in the browser, then nothing changes for me: the same pages, the same login and the same behaviour as before this requirement.

Opening the installed app:
- Given that the app is installed and I am logged in, when I tap its icon, then it opens full screen without the browser's address bar and shows Home (REQ-0012).
- Given that the app is installed and I am not logged in, when I tap its icon, then it shows the landing page with the Discord login.
- Given that the app is installed, when I tap "Log in with Discord", then I complete the Discord login and I reach Home without an error page (REQ-0001).
- Given that the app is installed on iOS and I have logged in only in Safari, when I tap the app's icon, then it shows the landing page with the Discord login and no error. One extra Discord login in the installed app is accepted (DECISION, user, 2026-12-02).
- Given that the app is installed, when I open a valid invite link `/invite/{token}` shared in Discord, then the invite page opens, both when the link opens in the installed app and when it opens in the browser, and after login I can join the group (REQ-0002). Which of the two opens the link is decided by the phone, not by the app.

Updates and data:
- Given that a new version of the app has been deployed, when I open the installed app, then I see the new version at the latest after one reload, without reinstalling.
- Given that the installed app cannot reach the server (no network), when I open it, then it shows the same connection error state as the browser and no lobby, group or member data from an earlier visit (DECISION, user, 2026-12-02: no offline use).
- Given that the installed app is in the foreground, when a lobby changes in one of my groups, then the screen updates as in the browser (REQ-0017).
- Given that the installed app is in the background, when a lobby changes, then no notification reaches my phone (F-015 is not part of this requirement).

Layout on the phone:
- Given that the installed app shows a logged-in page on a phone with a status bar or a home indicator (for example an iPhone with a notch), when I look at the screen, then the Top bar is not covered by the status bar and the Tab bar is not covered by the home indicator (REQ-0029, Tab bar).

Install help (on the You page):
- Given that I open the You page, when I look at the "Account" section, then one plain text line tells me how to add OpenLobby to the home screen on an iPhone: in Safari, tap Share, then "Add to Home Screen".
- Given that I open the You page, when I look at the "Account" section, then one plain text line tells me how to install OpenLobby on Android: in the browser menu, choose the option to install the app or to add it to the home screen.
- Given that the help lines are shown, when I look at them, then they are text only: no button, no link and no pop-up.
- Given that the help lines are shown, when the page is shown on a phone or a desktop screen, then they are shown in both cases, and they are shown whether or not the app is already installed (ASSUMPTION, product owner, 2026-12-02: no detection of the install in the first version).
- Given that the help lines are part of the UI, when the text is shown in another language, then it is translatable like all user-facing text (vision.md).

Icon and name:
- Given that the app is on my home screen, when I look at it, then the App icon is the logo that the user chose, "Open seat, dark" in the signal colour (Decisions, item 8), and the name under it is "OpenLobby".
- Given that the App icon is about to ship, when the user reviews the rendered icon files, then the user has approved them before they ship (DECISION, user, 2026-12-02; the logo itself is chosen).
- Given that I open OpenLobby in a browser tab, when I look at the tab, then its icon is the same logo as the App icon (Decisions, item 8; DECISION, user, 2026-12-02, accepted default).
- Given that the App icon is on the home screen of a phone and shown in the browser tab, when the user looks at it, then the user confirms that it reads at small sizes: the logo is still clear.
- Given that the App icon is shown, when the user reviews it, then it contains no publisher's logo, no game logo and no game artwork.

## Out of scope
- Offline use: no page, lobby or group is available without a network connection (DECISION, user, 2026-12-02).
- Push notifications, badges on the app icon and sound (F-015, F-016).
- Store apps: Google Play, the App Store, or any wrapper app built from the web app.
- Native features: camera, contacts, background sync, Bluetooth, home screen widgets.
- An in-app install button. The first version uses the browser's own install option and the help lines above.
- Installation on desktop computers: not designed or tested. It may work as a side effect, but no criterion depends on it.
- Changes to the layout, the navigation or the content of the pages, beyond the safe areas and the help lines above.
- Analytics of installs or usage.
- A change to the login method (F-001 stays Discord only).

## Related features
- F-001 (log in with Discord): the installed app uses the same login. No login method is added, so this extends F-001's presentation (start address, icon) and is not a duplicate.
- F-035 (live updates, REQ-0017): the installed app uses them while it is in the foreground, unchanged.
- F-015 (notifications, Proposed): push notifications would reach the phone outside the app. This requirement deliberately excludes them, so F-015 is not changed.
- F-038 (account settings panel, REQ-0020): the install help adds two text lines to the "Account" section of the You page. It is not a new section and REQ-0020 is not changed; its criteria are in this requirement. Not a duplicate: no feature shows how to install the app.
- REQ-0029 (Top bar and Tab bar): the safe-area rule of the layout is an amendment-sized change to the shell, not a new feature.
- Not a duplicate of any feature in `features.md`: no feature installs the app, sets an icon or name for it, or caches it. Searched 2026-12-02 in `docs/product/` and in `frontend/` (no manifest, icon or service worker exists).

## Decisions
All answered by the user on 2026-12-02 (DECISION, user, 2026-12-02):
1. The name under the icon is "OpenLobby".
2. The icon is not the proposed "OL" square. The user wants a custom logo made for the app. The UI/UX expert makes logo concepts as static mockups in `docs/design/`, and the user picks one before anything ships. The chosen logo is the App icon for the home screen, in all sizes the platforms need (including the Android maskable icon and the 180 px iOS icon), and it may also serve as the browser tab icon. It is project-owned, with no publisher's logo and no game artwork, and it must read at small sizes. The look of the logo is not decided in this requirement.
3. iOS is supported with the same criteria as Android. iOS has no install prompt, so these criteria are checked by hand on an iPhone.
4. One extra Discord login in the installed app on iOS is acceptable, as long as no error is shown.
5. Offline: the connection error with no old data is enough. No offline use.
6. Install help: one plain text line for iPhone and one for Android on the You page, in the Account section, with no button. It is recorded in this requirement (the criteria above), not as an amendment of REQ-0020. The copy is plain and factual, with no sales wording.
7. Vision: an installable web app is allowed. It stays no native app and no store app. `vision.md` is amended with a note that cites this requirement.
8. Logo (DECISION, user, 2026-12-02): the logo is "Open seat, dark" (`docs/design/app-logo/open-seat-dark.svg`): an O with an open quarter and a dot, drawn in the signal colour, Volt `#c6f03a` (REQ-0029 Amendment 2026-12-02), on the Stage ground `#161412`. It is the App icon in all sizes the platforms need, and the browser tab icon (favicon), as the accepted default of 2026-12-02 allows. The concept file still has the old orange mark (`#ff6a2b`); the UI/UX expert changes it to the signal colour before the icon files are made.

## Open questions
None open. Questions 1 to 7 are answered (see Decisions).

For the architect (design points, not decided here):
- Install criteria: the manifest and the icons are enough for iOS. Check whether Android Chrome's install criteria in the current version require a service worker with a fetch handler. If they do, use the smallest service worker that meets them. If not, use no service worker.
- Caching: if a service worker is used, it caches the app shell only. Calls to `/api/` are always network only and their responses are never cached. A new deploy must reach the installed app without leaving an old shell in use (criterion "new version at the latest after one reload").
- Discord login and session cookie in the installed app: the login redirect (`/api/auth/login` → Discord → `/api/auth/callback`) and the session cookie must work when the app runs in standalone mode, and on iOS when the login opens in Safari. The gateway and the auth service keep their rules (ADR 0002).
- Start address and scope: the manifest's start address and scope should cover the whole app, so that `/invite/{token}` and all logged-in pages stay in the installed app where the platform allows.
- Invite links opened from Discord: confirm that the invite page works in both the browser and the installed app (criterion above).
- Live updates in the background: the EventSource connection of ADR 0019 is paused by the phone when the app is in the background. Check that the paused notice (REQ-0017) and the catch-up on return work in standalone mode on both platforms.
- Safe areas: `viewport-fit=cover` and the `env(safe-area-inset-*)` values for the Top bar and the Tab bar.
- Serving: the manifest, the icons and the service worker file (if any) are served by the frontend container with cache headers that let a new deploy take effect. This is for the DevOps expert (nginx and the public edge, ADR 0009).
- Proposed glossary terms (the architect adds them if accepted; not used in this requirement): "Installed app" (the app added to the home screen), "App icon" (the image on the home screen), "Web app manifest" (the technical file, for technical documents only). Avoid "PWA" in UI text and in the product documents.
- Dependencies: REQ-0029 is on `main` (PR #168), so the shell and the Tab bar the safe-area rule touches are current. The logo is chosen (Decisions, item 8), so no choice is open. The signal colour change (REQ-0029 Amendment 2026-12-02) should land before the icon files are made.

## Verification
- The manifest and icon criteria are verified by the automated check, for Android and iOS alike. The phone criteria (install, opening, login, invite link, safe areas, background, install help) are verified by hand on one iPhone (DECISION, user, 2026-12-02); the user runs this device test himself, and the result is recorded in the PR. Part of the Definition of Done; the user confirms the result on his own iPhone, including the chosen logo at small sizes.
- Android: no device test is a gate (DECISION, user, 2026-12-02). Android device behaviour is not verified; a test on an Android phone by a tester, if available, is a bonus. A problem reported on Android is handled when it is reported.
- The browser tab icon is checked by hand in one desktop browser.
