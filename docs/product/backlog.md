# Backlog

Prioritized order for the MVP. The order follows the core flow and dependencies: each requirement builds on those above it.

| Order | Requirement | Title | Priority | Depends on |
|---|---|---|---|---|
| 1 | REQ-0001 | Log in with Discord | Must | – |
| 2 | REQ-0002 | Create and join group via invite link | Must | REQ-0001 |
| 3 | REQ-0009 | Game list with default max players | Must | REQ-0001 |
| 4 | REQ-0010 | Manage game list as system admin | Must | REQ-0001, REQ-0009 |
| 5 | REQ-0003 | Create lobby | Must | REQ-0002, REQ-0009 |
| 6 | REQ-0004 | View upcoming lobbies (list and calendar) | Must | REQ-0003 |
| 7 | REQ-0012 | Dashboard and app shell | Must | REQ-0001, REQ-0002, REQ-0003, REQ-0004, REQ-0010 (Game list link on You) (card buttons: REQ-0005) |
| 8 | REQ-0005 | Join and leave lobby | Must | REQ-0004 |
| 9 | REQ-0007 | Revoke invite link | Must | REQ-0002 |
| 10 | REQ-0006 | Leave group | Must | REQ-0002, REQ-0005, REQ-0007 |
| 11 | REQ-0008 | Make member group admin | Must | REQ-0002 |

All eleven requirements are necessary for the MVP, so all are `Must`. No MVP requirement is `Could` or `Should`.

REQ-0012 arrives together with REQ-0004 (order 6 and 7 are one delivery). It comes after REQ-0003 and REQ-0010 (order 4 and 5). The "Next up" card's "Join lobby" and "Leave lobby" buttons need `joinedByMe` on `Lobby` (ADR 0014, point 5), which is REQ-0005 work, so they came with REQ-0005.

Delivered (2026-11-05): REQ-0005 in PR #50. REQ-0012 in PRs #42, #43, #45–#48 and #50 (the Next up buttons came with REQ-0005). REQ-0006 in PR #53. REQ-0008 in PR #54. All eleven MVP requirements (orders 1–11) and amendments AM1–AM5 are delivered.

REQ-0009 comes before REQ-0003 because the game choice and the default max value in REQ-0003 read from the game list.

REQ-0010 comes right after REQ-0009 because it is the only way to change the game list in the app. No other requirement depends on REQ-0010, so it does not block the core flow; the starting content in REQ-0009 is enough to get started.

REQ-0007 comes before REQ-0006. Leaving revokes the leaver's links (decision in REQ-0006), which requires the revocation from REQ-0007.

REQ-0006 comes after REQ-0005 because leaving removes player status.

REQ-0004 contains both the list view (F-004) and the calendar view (F-017). These are delivered together because they show the same data.

REQ-0002 and REQ-0007 have been extended with max uses on invite links (mandatory, 1–10) and group admins' overview of all links. The dependencies in the table are unchanged.

## Amendments decided 2026-11-04

Changes to delivered requirements, decided by the user (DECISION, user, 2026-11-04). They are not new requirements and they add no feature. They change the UI built for REQ-0002, REQ-0003, REQ-0004, REQ-0007 and REQ-0012, and they are delivered before the MVP release. AM2, AM3 and AM5 change the same form or the same calendar, so they are one delivery. AM4 is a separate delivery (invite popover); it shares the group view with AM2 and AM3, and the UI expert may combine them.

| Order | Requirement | Title | Priority | Depends on |
|---|---|---|---|---|
| AM1 | REQ-0012 (Third amendment) | "+" (Create group) only on `/groups` | Must | REQ-0012 |
| AM2 | REQ-0003 (Amendment 2026-11-04) | Create lobby form opened by a button | Must | REQ-0003 |
| AM3 | REQ-0004 (Amendment 2026-11-04) | Create lobby from a day in the week view | Must | REQ-0003, REQ-0004 |
| AM4 | REQ-0002 and REQ-0007 (Amendment 2026-11-04), REQ-0012 (Fourth amendment) | Invite from a popover (Group rail right-click, Invite button), no invite links section in the group view, links valid 10 minutes, default max uses 1 | Must | REQ-0002, REQ-0007, REQ-0012 |
| AM5 | REQ-0004 (Amendment 2026-11-04, time grid), REQ-0012 (Fifth amendment), REQ-0003 (item 3) | Week view and This week as a time grid showing lobby duration; create from an empty time, prefilled with date and start time | Must | REQ-0003, REQ-0004, REQ-0012, AM3 |

Delivered (2026-11-05): AM1 in PR #45, AM2 and AM3 in PR #45, AM4 in PR #48, AM5 in PR #47.

## Should, after the MVP

Not part of the MVP. The vision lists it as outside the MVP scope. It is prioritized after the MVP core flow (orders 1–10) is delivered and used. The user has decided it stays after the MVP (REQ-0011). If the user moves it into the MVP, it goes between REQ-0005 and REQ-0007.

| Order | Requirement | Title | Priority | Depends on |
|---|---|---|---|---|
| A1 | REQ-0014 | Game genre themes | Should | REQ-0004, REQ-0010, REQ-0012 (themes on the views); amends REQ-0009 |
| A2 | REQ-0011 | Game roles and role slots in lobbies (amended by REQ-0015: roles may sit on a mode) | Should | REQ-0005, REQ-0009, REQ-0010 |
| A3 | REQ-0015 | Game modes, named activities and open lobbies | Should | REQ-0003, REQ-0004, REQ-0005, REQ-0009, REQ-0010, REQ-0011 (roles on modes); REQ-0012 (labels on the dashboard); REQ-0014 (genre theme on the lobby's game) |

Confirmed by the user on 2026-11-04: game roles (REQ-0011) stay after the MVP (DECISION, user).

Delivered (2026-11-08): A1 (REQ-0014, game genre themes) in PR #70. The landing hero criterion of REQ-0014 is not part of it; it is delivered with C1 (see below).

Delivered (2026-11-11): A2 (REQ-0011, game roles) and A3 (REQ-0015, modes, named activities and open lobbies, F-033, F-034) in ADR 0017, PR1 to PR6. PR5b (#85) and PR5c (#86) are merged; PR6 (open lobbies) is APPROVED in branch `adr0017-pr6-open-lobbies`, merge pending the user's yes. All acceptance criteria of REQ-0011 and REQ-0015 are covered. ADR 0017 work is done.

Order decided by the user on 2026-11-07: genre themes (REQ-0014) come first, ahead of game roles (REQ-0011). The user asked for the genre themes now ("we also need more gaming aesthetics"). Game roles stay Should and follow directly. REQ-0014 needs no game roles and can be delivered on its own.

Order decided by the user on 2026-11-08 (question 12): A2 (REQ-0011, game roles) and A3 (REQ-0015, modes, named activities and open lobbies) are delivered together, after A1 (REQ-0014). Reason: both change the same game form (F-025), the same lobby data and the role slots, so game roles are not built on the game and then moved to a mode. The open-lobby slice (F-034) is not built first on its own.

Order decided by the user on 2026-11-10 ("the app feels too simple"): A4 to A7 follow A3.

DECISION (user, 2026-11-10): no, A4 to A6 are not moved ahead of A2 and A3, which were in progress. ADR 0017 was finished first (PR5b, PR5c, PR6), then A4 to A6, in that order (A4 REQ-0016, A5 REQ-0017, A6 REQ-0018), unless this backlog says otherwise. The architect designs them in parallel: ADR 0018 (A4, F-029), ADR 0019 (A5, F-035) and ADR 0020 (A6, F-036, with ADR 0019), all Proposed. A4 is next.

| Order | Requirement | Title | Priority | Depends on |
|---|---|---|---|---|
| A3a | REQ-0022 | Toasts for confirmations, built with the shadcn rollout (F-041, ADR 0023). Delivered: #153 (ADR 0023 PR D; decision #103) | Should | REQ-0002, REQ-0003, REQ-0006, REQ-0007, REQ-0010, REQ-0015 (the places that switch); REQ-0017 (the live update notice stays inline); ADR 0022 PR5 (built right after it); ADR 0023 point 4; shadcn build order Button → Dialog → Toasts → Tooltip → Menu → Popover (DECISION, user, 2026-11-13: Dialog before toasts, so a toast is never hidden under a dialog) |
| A3b | REQ-0023 | Icons for game roles (F-042), built right after A3a and before A4. Delivered: #129, #130, #132, #133 (ADR 0024 PR1a to PR3; design #106) | Should | REQ-0011 (amended by REQ-0023), REQ-0009 (amended by REQ-0023), REQ-0010, REQ-0021 (icon also shown on preferred roles), REQ-0022 (A3a first); ADR 0024 (Proposed) for the data model and contract of the role icon |
| A3c | REQ-0024 | Group cards on the group list: member count, member avatars (initials before A4), next lobby (F-043), built right after A3b and before A4 (DECISION, user, 2026-11-13). Delivered: first in #123 (merged 2026-11-17); redesigned card on `main` via #168 (2026-11-25) | Should | REQ-0012 (Group list page, next-lobby rule; its out-of-scope sentence "Only the dashboard is cross-group." and the F-028 row's "only view" sentence are amended when built), REQ-0015 and REQ-0014 (label and genre theme on the lobby line); ADR 0025 (Accepted) for the read in calendar; REQ-0016 (A4) for the avatar pictures, not a blocker |
| A3d | REQ-0026 | Game logo and cover image (F-030), logo PR first, then cover PR. The cover is removed by Amendment 2026-11-25 (A3i). DECISION, user, 2026-11-15: Should, starts now, before A4 (was B1, Could). Amendment 2026-11-16: the cover also on the lobby page and the group view's lobby rows, as a follow-up to the cover PR. Amendment 2026-11-17: the cover on the same three places (Next up, lobby page header, group view lobby rows) gets a side gradient instead of an even dark layer, dark on the text side, almost full strength on the right (DECISION, user, 2026-11-17); Dashboard Day list and week blocks unchanged. Amendment 2026-11-16 (logo in the group view's lobby rows and the week blocks, hidden in blocks under 6rem wide; DECISION, user, 2026-11-16): part of A3d, built after the cover PRs | Should | REQ-0009, REQ-0010 (amended by REQ-0026), REQ-0014 (the cover rule and the genre fallback), REQ-0012 (Next up card); ADR 0026 (Accepted; storage, upload and delivery) |
| A3e | REQ-0027 | Custom dropdown lists (F-045). Decided 2026-11-16. Delivered 2026-12-01: the logos in the game choice in #176 (F-045 Done). Earlier: PR A delivered in #128 (Radix Select, bottom sheet on phones; decision #118). Order (DECISION, user, 2026-11-16): cover PR2 of REQ-0026, then ADR 0023 PR B3, then this requirement, then the Dialog; before A4 | Should | ADR 0027 (Radix Select; amendments of ADR 0021 and ADR 0023); REQ-0009 (game choice content unchanged); REQ-0026 (Game choice logos of Amendment 2026-11-16, built in #176) |
| A3f | REQ-0021 (Amendment 2026-11-17) | Game chips in the Group view member list: game logo or monogram and role icons, full text in a popover (F-039, EXTEND). Decided 2026-11-17 | Should | REQ-0021 (Amendment 2026-11-17, incl. the data it needs; designed in ADR 0022 Amendment 2026-11-17), REQ-0023 (lines 9, 31, 35 amended for the member list), REQ-0026 (Amendment 2026-11-17: game name not shown in this place; regular logo size), ADR 0024 PR1a to PR3 (role icons, built first), CH1 to CH3 (Game chip components); popover: `AnchoredPopover` (Radix Popover) built in CH2b, pulled forward before the Dialog family (DECISION, user, 2026-11-17). Order: after A3e as the user ordered; before A4 because both change the member row. Delivered 2026-11-18: PRs #135, #136, #139, #138 |
| A3h | REQ-0029 | Redesign: running order (concept A, Stage dark theme, Top bar, Home running order, Group view line-up, lobby page player list). Decided 2026-11-21 by the user ("run on concept A"); Amendment 2026-11-21: dark theme (Stage), radii 8 px and 4 px, seat boxes dropped, icons kept; built on branch `redesign-preview`, merged to `main` only after the user accepts the whole redesign. Delivered 2026-11-25: merged to `main` in PR #168 on the user's yes; REQ-0029 is Implemented. PR 5b (landing restyle, the last PR) was built on 2026-11-24. PR 1 tokens, fonts, shell; PR 2 Home; PR 3 Group view and Group list; PR 4 lobby page; PR 5 remaining pages. Ordered by the product owner before A4 because it changes the shared tokens, the shell and the week view that A6a and A6c extend; the user may move it | Should | REQ-0028 (superseded in parts; its items 1, 2, 3 and 4 are changed by REQ-0029), REQ-0012, REQ-0019, REQ-0025, REQ-0026, REQ-0027; ADR 0028 (Accepted 2026-11-21, the redesign); ADR 0014, 0015, 0016, 0018, 0021, 0023, 0026, 0027 amended where superseded (architect); no open questions (user answers of 2026-11-21 recorded in REQ-0029) |
| A3i | REQ-0026 (Amendment 2026-11-25) | Game cover removed: no upload, no storage, no API; stored covers deleted by a migration; the Game logo unchanged (F-030, EXTEND). Decided 2026-11-25 by the user ("ta bort omslagsbilden helt"). Delivered 2026-11-25: PR #165 on `redesign-preview`, on `main` via PR #168. Before the goals work and before A4 | Should | REQ-0026 (Amendment 2026-11-25), REQ-0029 (item 10, already hides covers), REQ-0010 (game form), REQ-0022 (toast text, item 6); ADR 0026 amendment and glossary rows "Game cover" and "Game image" (architect); migration with a documented rollback plan that cannot restore covers (backend-expert, DevOps review) |
| A3j | REQ-0030 | Goals and item drops, first game World of Warcraft: Forever (F-031). Drop lists per Named activity by Blizzard item ID, entered by the system admin by hand for now; goals on the You page; goals on the lobby page next to the player. Decided 2026-11-25 (DECISION, user). Built after A3i (the cover removal) and before A4. Delivered 2026-11-28: PR1 to PR5 (last #174, a142502); REQ-0030 is Implemented. Its open questions were answered 2026-11-25 (REQ-0030); the 30-day rule is answered YES with conditions by ADR 0029 (Accepted 2026-11-25). Build in its PRs: PR1 devops, PR2 and PR3 backend, PR4 and PR5 UI (ADR 0029 section 9) | Should | REQ-0010 (game form), REQ-0015 (Named activity), REQ-0020 (You page sections), REQ-0021 (one set for all groups, visibility), REQ-0022 (toasts), REQ-0029 (redesign of the You page and lobby page); vision.md (line on game integration, DECISION user 2026-11-25); ADR 0029 (Accepted 2026-11-25) for the Blizzard data adapter, the cache and the drop list and goals data |
| A3l | REQ-0029 (Amendment 2026-12-02) | Signal colour changes from orange `#ff6a2b` to Volt `#c6f03a`: one token, the uses stay (DECISION, user, 2026-12-02; the dark theme stays). Delivered 2026-12-02: PR #189. Placed before A3k so that the App icon is built once in the new colour (product owner, 2026-12-02) | Should | REQ-0029 (Amendment 2026-12-02); ADR 0028 section 16.2 value and the glossary terms that name orange (architect); demos in `docs/design/accent-colour-demos.html` |
| A3k | REQ-0031 | Installable web app on phones: add to home screen, opens full screen, new versions reach it, no offline use, install help line on the You page (F-046). Delivered 2026-12-02: PRs #190, #191, #192 merged to `main`; iPhone verified 2026-12-03. Decided 2026-12-02 (DECISION, user); all seven questions answered 2026-12-02. Placed after A3j and before A5 because it is small and changes no lobby data; the user may move it. The logo is picked (Open seat, dark, in the signal colour; REQ-0031 Decisions item 8, 2026-12-02), so the App icon no longer waits for a choice; it is built after A3l | Should | REQ-0001 (login from the installed app), REQ-0017 (live updates in the foreground), REQ-0029 (Top bar and Tab bar, safe areas), REQ-0020 (You page, Account section, for the install help line); logo chosen 2026-12-02 (REQ-0031, Decisions item 8); A3l (signal colour) first; architect for the install and cache approach (no ADR needed unless a new dependency is chosen) |
| A3m | REQ-0029 (Amendments 2026-12-06 and 2026-12-08) | Top bar on `surface`, Next up band on `ground` with poster time, group square and 1.75rem phone blocks (2026-12-06, delivered in PR #207, docs #205 and #206); the App icon mark as the O of the Wordmark (2026-12-08, delivered in PR #209, docs #208). Not yet device-tested by the user on a phone | Should | REQ-0029 (Amendments 2026-12-06 and 2026-12-08), REQ-0031 (App icon), ADR 0028 Amendments 2026-12-06 and 2026-12-08 |
| A4 | REQ-0016 | Discord avatars for users (F-029). Delivered 2026-12-01: #181, #182, #183 (ADR 0018 PR A-1a, A-1b with A-2 in #182, A-3); the Group feed line follows F-036 | Should | REQ-0001, REQ-0002, REQ-0004, REQ-0012 (amended by REQ-0016) |
| A5 | REQ-0017 | Live lobby updates on open screens (F-035). Delivered 2026-12-08: all slices merged (L-1 in #187, L-2 in #193, L-4 in #204, L-3 in #210); the user confirmed live updates with two browsers on the deployed app | Should | REQ-0004, REQ-0005, REQ-0012 (amended by REQ-0017); needs an ADR for the transport |
| A6 | REQ-0018 | Group feed of recent lobby events (F-036). Next to be built, after the architect checks ADR 0020 (Proposed) | Should | REQ-0003, REQ-0004, REQ-0005; REQ-0017 for new entries shown live |
| A6a | REQ-0019 | Larger week view on desktop and scroll to the next lobby (F-017, F-028). Built in its first form. Its width, height and opening rules are superseded by REQ-0029 (A3h), which is built before A4 | Should | REQ-0004, REQ-0012 (both amended by REQ-0019) |
| A6b | REQ-0025 | Wider desktop layout on the main pages: up to 100rem, side columns (group view, lobby page), multi-column Group list (F-044). Delivered in #110, #113 and #123, on `main` (redesign via #168). Open: the Group feed in the Group view side column waits for F-036 (A6) | Should | REQ-0012, REQ-0019 (both amended by REQ-0025), REQ-0024 (the card grid needs the cards of A3c, built before A4) |
| A6c | REQ-0004 and REQ-0012 (Amendment 2026-11-17, Decided 2026-11-17: phone day selection, F-017 and F-028). Superseded by REQ-0029 (A3h): the phone day pills and the swipe are replaced by the phone band per day; not built | Pill row that scrolls only when needed, and a swipe between days on the phone day grid, stopping at Monday and Sunday. Not built yet | Should (ASSUMPTION, product owner, 2026-11-17; the user may override the order) | REQ-0004, REQ-0012, REQ-0019 (the scroll rule kept) |
| A7 | – (F-037, not yet a requirement) | Member availability and group heatmap ("When can everyone play?") | not yet prioritised | REQ-0002, REQ-0003 (lobby from a suggested slot) |

A6a was decided by the user on 2026-11-12 and is placed after A6 by the product owner, in line with the decided order of A4 to A6. It is an extension of the week view, not a new feature, and no other requirement depends on it. The user may move it earlier at any time. Its open questions are listed in REQ-0019.

A6b (REQ-0025, F-044) was decided by the user on 2026-11-14 and placed after A6a by the product owner; the user gave no order. It changes layout only and depends on no other new requirement. Its Group list grid needs the cards of A3c, which are built before A4, so A6b comes after A3c. The user may move it at any time.

Toasts (REQ-0022, A3a) are decided by the user on 2026-11-12 and placed by the user on 2026-11-13 (DECISION, user): they are built as part of the shadcn rollout (ADR 0023), right after ADR 0022 PR5 and before A4. The label A3a sorts between A3 and A4 and is not a new order number. The toasts are small: one house component, one dependency (sonner, exact pin) and the nine places of REQ-0022. Priority Should is the product owner's judgment. The fade-out and the position are DECISION, user, 2026-11-13 (REQ-0022).

A3e (REQ-0027, F-045) was asked by the user on 2026-11-16 ("dropdown lists must be improved in general and feel more custom") and decided the same day. It is NEW, not a duplicate. Its order is decided by the user (DECISION, user, 2026-11-16): cover PR2 of REQ-0026, then ADR 0023 PR B3, then A3e, then the Dialog, all before A4. The logos in the game choice (REQ-0026, Amendment 2026-11-16) cannot be shown in a native select, so they are built after A3e. The logo size amendment (about 4rem on Next up and the lobby page) needs no order and is built in its own branch.

A7 is not a requirement yet. Parked by the user on 2026-11-10 (F-037, Proposed): it is taken up after A4 and A5 are under way. It is written after the questions below are answered.

Open questions for A7 (F-037), kept here so they are not lost:
1. Are "usual times" a weekly pattern, dated slots, or both?
2. Slot size: whole hours, half hours, or free time ranges?
3. Time zones: members are in different zones. Is a slot stored in each member's local time (vision: each member sees local time), and how is the heatmap shown then?
4. Visibility: can members see who is free at a slot, or only a count per slot?
5. Per group, or one availability for all groups?
6. What is "best time"? Top slots, a minimum number of members, or a colour scale?
7. Should a slot need a minimum number of free members before a suggestion is shown?
8. Should availability expire, or be asked again after a time?
9. Leaving a group removes that member's availability (draft: yes)?

Ideas assessed on 2026-11-10 without a new requirement: "Play now" ping and Discord reminders are EXTEND F-015 (F-015 stays Proposed, not ordered). Group statistics are REJECTED. Game presentation: DUPLICATE OF F-030 (B1). Recurring lobbies: DUPLICATE OF F-014 (Proposed).

### A8 and A9, added 2026-11-12

Added 2026-11-12 (DECISION, user). A8 is the account settings panel on the You page (REQ-0020, F-038). A9 is preferred game roles per member (REQ-0021, F-039). Both are placed after A7 because A4 to A6 are in progress. They are small enough to be moved earlier by the user at any time. Personal todo list (F-040) is Proposed and postponed: the user said "wait with this". No requirement; a list of game goals would be EXTEND F-031.

| Order | Requirement | Title | Priority | Depends on |
|---|---|---|---|---|
| A8 | REQ-0020 | Account settings panel on the You page (sections Account, System admin, Log out) | Should | REQ-0001, REQ-0010, REQ-0012 (You page criteria amended by REQ-0020), REQ-0016 (avatar in Account; initials without it) |
| A9 | REQ-0021 | Preferred game roles per member (preselect the seat; shown to group members). Delivered 2026-11-13: ADR 0022 PR1 to PR5 (#99, #100, #101, #102, #104), merged to main (41993e8) | Should | REQ-0005, REQ-0011, REQ-0016 (visibility rule), REQ-0020 (the You page sections; "Game roles" between "Account" and "System admin", ADR 0022); ADR 0022 (design) |

Amendment 2026-11-17 to REQ-0021 (Game chips for preferred game roles in the Group view member list, EXTEND F-039) was Decided on 2026-11-17 and ordered as A3f in the Should table: Should, after REQ-0027 (A3e) and before REQ-0016 (A4). Q1 and Q5 are DECISION (user, 2026-11-17); Q2, Q3, Q4, Q6 and Q7 are product owner ASSUMPTIONS the user may override. Built 2026-11-18 (A3f, PRs #135, #136, #139, #138). Follow-ups are listed at the end of REQ-0021.

## A3g, decided 2026-11-18

REQ-0028 (Visual polish decisions 2026-11-18, DECISION, user, 2026-11-18): eight presentation changes to built features (F-001, F-010, F-028, F-030, F-032, F-043, F-044; EXTEND, no new feature). Priority Should (product owner). Placed after A3e and A3f and before A4, because items 1, 2 and 4 change the shared styles that ADR 0023 and ADR 0027 also change. The architect amends the ADRs and the spec first (REQ-0028 handover), then the UI expert builds the PRs one at a time.

| Order | Requirement | Title | Priority | Depends on |
|---|---|---|---|---|
| A3g | REQ-0028 | Visual polish decisions 2026-11-18: gold for action and state, stripe on week blocks only, Space Grotesk landing headline, no glow on secondary buttons, Home label, Leave group in the Member list, lobby page order, 44 px touch buttons. Delivered 2026-11-18: fix PR 1 #141, items 1 to 8 #145 (docs #142, #143, #144) | Should | ADR 0021, ADR 0023 (Amendment 2026-11-17), ADR 0016 and ADR 0026 amended first (architect); ADR 0023 PR B3 and ADR 0027 PR A (shared `global.css` and Button); REQ-0026 cover PR2 (A3d) |
| T1 | REQ-0029 item 12 (Amendment 2026-11-25) | Delivered 2026-11-25 on `redesign-preview` (final fixes PR), on `main` via PR #168: skip link "Skip to content" to the Main area in the app shell and on the landing page (ADR 0028 section 16.12 item 3, WCAG 2.4.1). Recorded as the Amendment 2026-11-25 criterion of REQ-0029 item 12 | Should | REQ-0029 item 12 (WCAG AA); the Top bar of PR1b |

Suggested order of small PRs (product owner, 2026-11-18; the user may change it):
1. Home label (item 6). Text only.
2. Touch button size and no glow on secondary buttons (items 8 and 4). Button and tokens.
3. Gold rule and tabular counts (item 1), with the admin badge and the invite meter as decided in REQ-0028, and the cover scrim check of ADR 0026 point 8.
4. Genre stripe on week blocks only (item 2).
5. Landing headline in Space Grotesk, serif files dropped (item 3).
6. Leave group as the last item on the Group view page (item 7).
7. Lobby page order (item 5).

PRs 2 to 4 touch shared styles, so they run one after another. PRs 1, 6 and 7 touch no shared style and may run in any order after the architect's amendments.

## Could, after the MVP

Ordered after the Should items, because priority comes first. Not yet a requirement: the requirement is written after the MVP, as F-030 (Decided) with the same scope as before.

| Order | Requirement | Title | Priority | Depends on |
|---|---|---|---|---|
| C1 | REQ-0013 | Landing hero with 3D lobby cards | Could | REQ-0001 (landing page exists), REQ-0014 (themes and motifs for the sample cards, Amendment 2026-11-07) |
| C2 | REQ-0032 | Group picture (F-047), decided 2026-12-03 by the user. Admins set it; shown on Group cards and the Group view header only. Priority Could is the product owner's proposal. Delivered 2026-12-05: confirmed by the user on the Raspberry Pi and real devices | Could | REQ-0026 and ADR 0026 (upload and serving rules, storage pattern), REQ-0016 (rule reversed by REQ-0032 amendment), REQ-0024 (cards), REQ-0029 item 11 (group colour and header, amended); architect (ADR for the non-member 404 and the storage), UI expert (control placement) |

B1 (F-030) moved to A3d on 2026-11-15 (REQ-0026, Should). The per-game accent color part of F-030 is not written and is not ordered: it has no row until it is written. When it is, its accent color overrides the genre theme's accent color for its game (DECISION, user, 2026-11-07).

C1 is after the other Could items because no core flow depends on it, and it adds a visual only. It is `Could` by the product owner's judgment; the user asked for it and may move it earlier. The three.js dependency is decided in ADR 0015. The decorative preview question in REQ-0013 is decided (DECISION, user, 2026-11-08: removed, see REQ-0013 Amendment 2026-11-08). The open question in REQ-0013 (landing copy with a lobby step) is a decision for the user and is not blocking.

Delivered (2026-11-08): C1 (REQ-0013, landing hero) in PR #72, with the removals of REQ-0013 Amendment 2026-11-08 and the steps in one column. Its REQ-0014 criterion (sample cards with genre themes) is delivered with it. Amendment 2026-11-24 (REQ-0013, REQ-0029 PR 5b, built on `redesign-preview`): the sample cards are neutral and unlit, so the hero no longer uses genre themes (REQ-0014) or a glow; on `main` since 2026-11-25 (PR #168).

The item goals idea (F-031) was `Proposed` until 2026-11-25. It is now `Done`, delivered as A3j (REQ-0030) on 2026-11-28, not here.

## Technical tasks (operations)

Technical improvements found while building the operations base. They are not user functionality, so they have no requirement or feature entry. They are not ordered against the MVP requirements above, but all four must be done before the first production deployment.

1. **Secret scanning in pre-commit and CI.** Block committed secrets locally and in CI. Owner: architect (tool choice, new dependency), devops-expert (implementation). Reference: CLAUDE.md, Security; a new ADR is needed for the tool.
2. **Automated PostgreSQL backups with a tested restore.** Scheduled backups, and a restore that has been tested, not only configured. Owner: devops-expert. Reference: ADR 0008.
3. **Monitoring of TLS certificate expiry.** Alert before the certbot margin runs out. Owner: devops-expert. Reference: ADR 0009 (and ADR 0008, operations responsibility).
4. **CI jobs that need service code.** Network-membership check (ADR 0008 review 5) and smoke test in CI (ADR 0009 review 5). Owner: devops-expert. Reference: ADR 0008, ADR 0009. Notes: `bash infra/smoke-test.sh` passed locally against the full dev stack on 2026-11-02 (commit e7305a9). In CI it needs infra/.env from .env.example, dev certs and image tags, and it calls Discord, which adds external flakiness.
## Later

Ideas outside the MVP are listed in `features.md` with status `Proposed`. They are prioritized only after the MVP is delivered and the user has seen how it is used.
