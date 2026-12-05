# REQ-0012. Dashboard and app shell
Status: Implemented
Feature: F-028
Priority: Must

Build status (2026-11-05): all criteria are built (PRs #42, #43, #45, #46, #47, #48). The "Join lobby" and "Leave lobby" buttons on the Next up card came with REQ-0005 (`joinedByMe`, PR #50). Amendment 2026-11-07 (week view toggle): status stays Implemented.

## Problem
After login a member has no overview across their groups. To see whether anyone is playing tonight, they must open each group. Group views are not part of one layout, so moving between groups and creating a group are not reachable from one place. Phones are the main way friends check in, and the app is not designed for them yet.

## User story
As a member, I want to land on a dashboard with Next up and This week across all my groups, and move between the dashboard and my groups from one navigation, so that I see at a glance when we can play and reach any group in one tap.

## Acceptance criteria

Dashboard (F-028):
- Given that I am logged in, when I open `/`, then the dashboard is shown as the home screen, not the group list (DECISION, user; ADR 0014, point 6).
- Given that my groups have upcoming lobbies, when the dashboard opens, then the "Next up" card shows the lobby that starts first among all lobbies of my groups, with date, clock time, countdown, label (game, mode and activity, REQ-0015; "Open" for a lobby without a game), group name and Spot / max players ("3/5 players", or "3 players" when the lobby has no max players). The card shows no player names (DECISION, user; ADR 0014, point 3).
- Given that the Next up lobby has not started, when the card is shown, then the countdown has this structure: "in 2 d 3 h" when 1 day or more remains, "in 3 h 12 min" when 1 hour or more remains, "in 12 min" when 1 minute or more remains, and "in under a minute" below that. Values are rounded down. The exact copy is the UI expert's within this structure (ASSUMPTION).
- Given that the next lobby has started but not ended, when the card is shown, then it shows "Running" instead of the countdown (ASSUMPTION).
- Given that the dashboard is open and the Next up lobby reaches its end time, when the time passes, then the card shows "Ended" instead of "Running" until the page is reloaded. After a reload the ended lobby is no longer listed, and the next lobby is shown as Next up (ASSUMPTION; same rule as REQ-0005 for a lobby that ends while the view is open).
- ~~Given that REQ-0005 is not yet delivered, when the Next up card is shown, then it has no "Join lobby" or "Leave lobby" button (DECISION, user, 2026-11-04).~~ Superseded 2026-11-05: REQ-0005 is delivered (PR #50), so the buttons are shown as in the next criterion.
- Given that REQ-0005 is delivered, when I click "Join lobby" or "Leave lobby" on the card, then REQ-0005 applies, including full and "Ended". The card's button state needs `joinedByMe` on `Lobby` (ADR 0014, point 5); that field is delivered with REQ-0005, not with this requirement.
- Given that my groups have lobbies, when the dashboard opens, then "This week" lists every lobby that has not ended yet and whose time overlaps Monday–Sunday of the current week (local time), in start-time order, each with clock time, label (REQ-0015), group name and Spot / max players, including lobbies that started before Monday and are still running (shown in Monday's column on desktop). The Next up lobby is also listed (DECISION, user; DECISION, product owner).
- Given that I am on a screen 760 px or wider, when I see "This week", then seven columns Monday to Sunday show a time grid with each lobby as a block in its start day's column, with the end-next-day marker from REQ-0004 (DECISION, user, 2026-11-04; F-017 applies to the group view only). Amended 2026-11-04 (Fifth amendment): the grid, its block height and the midnight rules are as in REQ-0004 (Amendment 2026-11-04 (time grid)). Old wording: "seven columns Monday to Sunday show each lobby on its start day (a lobby that started before Monday is shown on Monday), with the end-next-day marker from REQ-0004".
- Given that I am on a screen narrower than 760 px, when I see "This week", then seven Day pills Monday to Sunday are shown on top, a Day pill has a dot when its day has lobbies, and the time grid of the selected day is shown below them. Today is selected when the dashboard opens (DECISION, user; ASSUMPTION for the default day). Amended 2026-11-04 (Fifth amendment): the time grid replaces the Agenda list. Old wording: "the selected day's lobbies are listed below as the Agenda".
- Given that I select a Day pill, when the day has no lobbies, then the text "Nothing booked" is shown for that day (ASSUMPTION: wording).
- Given that I am in no group, when the dashboard opens, then there is no card and no week, and the text "You are not in a group yet" and a link to the Group list `/groups`, where the "+" creates a group, are shown (ASSUMPTION: wording; Third amendment 2026-11-04, item 1).
- Given that I am in at least one group but none of my groups has an upcoming lobby, when the dashboard opens, then Next up shows the text "Nothing booked" instead of a card, and This week shows its days with no lobbies and "Nothing booked" on each day (ASSUMPTION: wording).
- Given that a lobby has ended or been deleted, when the dashboard opens, then it is not shown (REQ-0004 rules).
- Given that any request for the dashboard fails (the group list or the lobby list of any group), when the dashboard opens, then it shows one page-level error with a retry action, and no card, week or partial set of lobbies. No toast is shown for this case (ADR 0014, point 4).
- Given that the page-level error is shown, when I press retry and the requests succeed, then the dashboard shows its normal content.
- Given that the dashboard is open, when lobbies change, then the change is shown after reloading the page in the MVP (REQ-0004: no real-time updates). From REQ-0017 (Amendment 2026-11-10) it is shown without a reload.
- Given that I am on the dashboard, when I look for another week or a month, then there is no navigation to another week and no month view. Week navigation stays on the group calendar (REQ-0004) (ASSUMPTION).

App shell (presentation of F-001, F-002, F-004, F-005 and F-017; no new feature):
- Given that I am logged in, when I see any page, then the Top bar shows the full Wordmark "OpenLobby", never as a Group icon, and my own avatar with my display name next to it. My avatar is my Discord picture when I have one, and otherwise my initials in the same round form as a Group icon (REQ-0016; DECISION, user; ASSUMPTION for the display name, REQ-0001).
- Given that I am on a phone (narrower than 760 px), when I see the app, then the Tab bar shows three items in this order: Home, Groups and You. The Tab bar respects the bottom safe area of the device, and the active tab is marked (DECISION, user, 2026-11-04; replaces the four-item Tab bar, see Second amendment 2026-11-04). There is no Calendar tab (DECISION, user).
- Given that I am on a phone and on the Group list page `/groups`, when I see the page, then a floating "+" (Create group button) is shown above the Tab bar at the bottom right, outside the Tab bar, clear of the device's safe area and not overlapping the Tab bar (DECISION, user, 2026-11-04). The "+" is shown only on `/groups` (DECISION, user, 2026-11-04; Third amendment, item 1).
- Given that I select the Groups tab, when the group list opens at `/groups`, then it shows all groups I am a member of, and selecting one opens its group view (DECISION, user; ADR 0014, point 6).
- Given that I select the You tab, when the profile opens at `/profile`, then it shows my display name and avatar, a "Log out" button, and, if I am a system admin, a "Game list" link (DECISION, user; REQ-0010). Amendment 2026-11-12 (REQ-0020): the page is the account settings panel with the sections Account, System admin (system admin only) and Log out, in this order; the "Game list" link is a row in the System admin section.
- Given that I am not a system admin, when I open the You tab or the You page, then no "Game list" link is shown (REQ-0010, F-025; wording amended 2026-11-04). Amendment 2026-11-12 (REQ-0020): the same applies to the "System admin" section, which is not shown.
- Given that I am on a screen 760 px or wider, when I select my avatar in the Top bar, then the You page (`/profile`) opens with the same content as the You tab (DECISION, product owner, 2026-11-04; replaces the profile menu, see Amendment 2026-11-04).
- Given that I am on a phone and open the dashboard, when I see the top of it, then the Group strip is shown: a horizontally swipeable row of my Group icons. Tapping a group opens its group view (DECISION, user).
- Given that I am on a screen 760 px or wider, when I see the app, then the Group rail is on the left: the Home control (house icon) at the top, a separator, one Group icon per group with the group name as accessible name, the active group marked, and, on the Group list page `/groups` only, the "+" (Create group button) at the bottom (DECISION, user; Third amendment, item 1).
- Given that I select Home (the house icon in the Group rail or the Home tab), when I am on any page, then the dashboard opens at `/` and that control is marked active (DECISION, user; ADR 0014, point 6).
- Given that I select a group, when its group view opens, then the view shows the group's upcoming lobbies and members in the main area, at the address /groups/{groupId}, with the navigation still visible (DECISION, user; Fourth amendment 2026-11-04). The group view has no invite links section; inviting is done in the invite popover from the Invite button in its header (REQ-0002). The rules of REQ-0002 and REQ-0004 for members and non-members are unchanged.

Motion and hover (DECISION, user, 2026-11-04; see Second amendment 2026-11-04):
- Given that I point at or hover a content section or panel (e.g. Upcoming lobbies, Create lobby, Next up, This week), when the pointer is over it, then the section has no hover effect.
- Given that I point at or focus an interactive control (button, link, or a row that navigates), when the pointer is over it or it has keyboard focus, then it shows its hover or focus state.
- Given that I change page inside the logged-in app (Dashboard, Groups, a group view, a lobby page, You, Game list), when the new page opens, then the page content animates smoothly, while the Top bar, Group rail and Tab bar stay still.
- Given that reduced motion is on, when I change page, then the change is instant without animation. Given that the browser does not support the page transition, when I change page, then the change is instant.

Create group button behind "+" (presentation of F-002; behavior of REQ-0002 unchanged):
- Given that I am logged in and on `/groups`, when I press the Create group button (bottom of the Group rail, or the floating "+" on phones), then the Create group form opens from the pressed "+", its name field is focused, and the "+" turns into "×" (DECISION, user). The Create group button creates a group only, in the MVP (DECISION, user). Lobbies are created with their own button in the group view (DECISION, user).
- Given that the Create group form is open, when I press Esc, "Cancel" or "×", or tap outside the form, then the form closes and focus returns to the "+" (DECISION, user).
- Given that I enter a name of 1–50 characters and save, when the group is created, then it follows REQ-0002 and its group view opens (ASSUMPTION).
- Given that I enter an empty name or a name longer than 50 characters, when I save, then the error from REQ-0002 is shown and no group is saved.
- Given that reduced motion is on, when the form opens or closes, then the Create group form appears and disappears without animation (DECISION, user). Timing and easing belong to the design spec, not to this requirement.
- Given that I am on the Dashboard, a Group view, a lobby page, You or Game list, when I see the page, then no "+" (Create group button) is shown, neither at the bottom of the Group rail nor as a floating button on phones (DECISION, user, 2026-11-04; Third amendment, item 1).

Mobile first (cross-cutting, applies to all UI requirements):
- Given that I use a phone 390 px wide, when I use any page, then the page does not scroll sideways (except the Group strip), every tap target is at least 44 px, and input text is 16 px so the browser does not zoom (DECISION, user).

## Out of scope
- Lobbies of several groups together in a group view. The cross-group views are the dashboard and the Group list cards (Amendment 2026-11-16).
- Month view and week navigation on the dashboard.
- Discord avatars (F-029): see REQ-0016 (Decided 2026-11-10, after the MVP). The MVP showed initials only.
- Game accent colors (F-030): Decided, backlog B1, after the MVP.
- Creating a lobby from the "+", and a Calendar tab on the phone (DECISION, user).
- Creating a lobby from a click on an empty time in "This week". The grid spans groups and the form needs one group, as with the Dashboard list (DECISION, product owner, 2026-11-04; Fifth amendment). Say out of scope; no criterion.
- Real-time updates in the MVP (Amendment 2026-11-10: REQ-0017 after the MVP), notifications, search, customizing the dashboard.
- A native mobile app (vision.md).
- A greeting such as "Good evening, <name>" and the date line above the dashboard heading. The name is already in the Top bar, and a time-of-day greeting needs its own rules and translations (DECISION, product owner).
- A relative heading on Next up such as "Tonight 20:00" (or "Today" / "Tomorrow"). The card shows the start date and clock time (criterion above), which needs no relative-day rules or translations (DECISION, product owner).
- The hint "You become its admin. Invite friends with a link afterwards." in the Create group form. It restates REQ-0002 and adds no behavior; the UI expert may show it as copy without a criterion (DECISION, product owner).

## Related features
F-028 (this requirement) is new: no feature shows lobbies across groups. It changes the out-of-scope line of REQ-0004 for this view only. It is not a duplicate of F-004 (list per group) or F-017 (calendar per group): the data is the same, but the scope is different, and REQ-0004 excludes cross-group views on purpose.

F-017 is unchanged for the group view: list is the default, week is the switch, no month view (DECISION, product owner). The This week section is a cross-group overview, not the calendar view. It has no view switch, so it does not create a second calendar. Amended 2026-11-07: it has a toggle between the week calendar and a compact day list of the same lobbies (Amendment 2026-11-07). That is a choice between two forms of the same section, not a second calendar, and it does not change the group view's switch. On desktop and on phones it is the same time grid as the group week view (DECISION, user, 2026-11-04; Fifth amendment). The list-first rule of F-017 applies to the group view only; the dashboard has no list view for This week. Old wording: "On phones the Day pills and Agenda show that week as a list, which keeps the list-first rule. On desktop it is a 7-day grid".

F-001: after login the dashboard is shown at `/` instead of the group list. Groups are reached through the Group list at `/groups`, the Group strip and the Group rail. This changes the login criterion of REQ-0001, recorded as Amendment 2026-11-04 in REQ-0001. It is not a new feature.

F-002: the create group action moves behind "+", and the "+" is shown only on `/groups` (Third amendment 2026-11-04). Presentation only; no new feature.

F-005: "Join lobby" and "Leave lobby" on the card use REQ-0005 rules; no new feature. The card's button state needs `joinedByMe` (ADR 0014, point 5), which is delivered with REQ-0005.

REQ-0010 / F-025: a system admin sees a "Game list" link in the You tab and on the You page (DECISION, user; "profile menu" amended 2026-11-04). Non-admins see no such link (REQ-0010). Amendment 2026-11-12 (REQ-0020): the link is a row in the "System admin" section of the You page.

## Amendment 2026-11-04
Three product owner decisions made while building the UI (PR #42), proposed by the orchestrator; the user agreed to proceed. Status stays Decided. Each item below is binding for the UI expert.

1. Avatar opens the You page on screens 760 px or wider (DECISION, product owner, 2026-11-04). The You page has the same content as the You tab: display name, avatar, "Log out" and, for system admins, "Game list". Amendment 2026-11-12 (REQ-0020): this content is now in sections (Account, System admin, Log out), the same on both. There is no separate profile dropdown menu. Reason: same content, less code; keyboard and screen-reader users get one consistent page.
   - Replaced criterion (old wording, kept for reference): "Given that I am on a screen 760 px or wider, when I select my avatar in the Top bar, then the same profile menu opens with the same content as the You tab (ASSUMPTION)."
   - Criteria amended in place: the avatar criterion in the App shell section, the "You tab or the You page" criterion, and the REQ-0010 line under Related features.
2. Log out lands on the landing page (DECISION, product owner, 2026-11-04).
   - Given that I am logged in, when I press "Log out" on the You page or the You tab, then I am logged out and the landing page at `/` is shown.
3. Lobbies link to their lobby page (DECISION, product owner, 2026-11-04). Reason: the natural next step from the dashboard; the lobby page already exists (REQ-0004).
   - Given that a lobby is shown on Next up, or in This week in the grid or the agenda, when I select it, then its lobby page at `/groups/{groupId}/lobbies/{lobbyId}` opens.

## Second amendment 2026-11-04
Three user decisions, recorded as DECISION, user, 2026-11-04. Status stays Decided. Each item below is binding for the UI expert. Item 3 replaces the four-item tab bar from the criteria above.

1. No hover effect on content sections (DECISION, user, 2026-11-04). Sections and panels such as Upcoming lobbies and Create lobby have no hover animation or hover highlight. Interactive controls (buttons, links, rows that navigate) keep their focus and hover state.
   - Criteria added in the section "Motion and hover" above.
2. Smooth page transitions inside the app (DECISION, user, 2026-11-04). Changing page inside the logged-in app (Dashboard, Groups, a group view, a lobby page, You, Game list) animates the content smoothly, so that the app feels like an application. The Top bar, Group rail and Tab bar stay still. With reduced motion the change is instant. Browsers without support change instantly. Timing and easing belong to the design spec.
   - Criteria added in the section "Motion and hover" above.
3. Phone tab bar with three items and a floating "+" (DECISION, user, 2026-11-04).
   - Replaced criterion (old wording, kept for reference): "Given that I am on a phone, when I see the app, then the Tab bar shows, in this order, Home, Groups, a large "+" (Create group button) and You (DECISION, user, 2026-11-04)."
   - Amended in place: the phone Tab bar criterion now shows Home, Groups and You. A new criterion puts the "+" as a floating button above the Tab bar at the bottom right, outside the Tab bar and clear of the safe area. The Create group criterion now names the floating "+" on phones.
   - Desktop Group rail "+" is unchanged.

## Third amendment 2026-11-04
One user decision, recorded as DECISION, user, 2026-11-04. Status stays Decided. Item 1 is binding for the UI expert.

1. The "+" (Create group) is shown only on the Group list page `/groups` (DECISION, user, 2026-11-04). On phones it is the floating "+"; on screens 760 px or wider it is the "+" at the bottom of the Group rail. It is not shown on the Dashboard, a Group view, a lobby page, You or Game list. A member creates a group from `/groups`. User's words (translated): "The button for adding a group should not be visible once you have gone into a group. It should only be visible on the main Groups page, i.e. /groups."
   - Replaced criteria (old wording, kept for reference):
     - Phone: "Given that I am on a phone, when I see the app, then a floating "+" (Create group button) is shown above the Tab bar at the bottom right, ..." (the "+" was shown on every page).
     - Group rail: "... the "+" (Create group button) at the bottom (DECISION, user)." (the "+" was shown on every page).
     - Create group: "Given that I am logged in, when I press the Create group button (bottom of the Group rail, or the floating "+" on phones), then ..." (no page condition).
     - Dashboard without a group: "... and a prompt to create a group with the "+" are shown (ASSUMPTION: wording)." (the "+" is not shown on the Dashboard).
   - Criteria amended in place: the phone "+", the Group rail "+", the Create group criterion (now on `/groups`), and the Dashboard without a group (now a link to `/groups`). One criterion added: no "+" on any other page.
   - Consequence (ASSUMPTION): a member with no group reaches the "+" through the link on the Dashboard. The UI expert sets the link text within the Dashboard's wording rule.

## Fourth amendment 2026-11-04
One user decision, recorded as DECISION, user, 2026-11-04. Status stays Decided. Binding for the UI expert.

1. The group view has no invite links section (DECISION, user, 2026-11-04). Inviting moves to an invite popover, opened by the Invite button in the group view header or by right-clicking the group's icon in the Group rail. Details are in REQ-0002, Amendment 2026-11-04. User's words (translated): "I don't like such a big section just for invites."
   - Replaced criterion (old wording, kept for reference): "Given that I select a group, when its group view opens, then the view shows the group's upcoming lobbies, members and invite links in the main area, at the address /groups/{groupId}, with the navigation still visible (DECISION, user)."
   - Criterion amended in place: the group view criterion in the acceptance criteria (App shell) lists upcoming lobbies and members only.

## Fifth amendment 2026-11-04

One user decision, recorded as DECISION, user, 2026-11-04. Status stays Decided. Binding for the UI expert. The user's words (translated): "I also want the lobby's duration shown graphically. A calendar where the days are vertical and you can see which time slots the lobby spans."

1. "This week" uses the time grid of REQ-0004 (Amendment 2026-11-04 (time grid)) on desktop and on phones (DECISION, user). The criteria amended in place above (desktop columns, phone pills with the grid) are the link to it.
   - Given that I am on a dashboard with lobbies in This week, when the grid is shown, then each block shows the lobby's label (REQ-0015), time range, Spot / max players and group name (DECISION, user; the group name is the only addition to the group view).
   - Given that the dashboard opens, when the grid loads, then the scroll rule of REQ-0004 applies to the displayed week (desktop) or to the selected day (phone). Today's day is selected on the phone (criterion above).
   - Given that a lobby is shown in the grid, when I select its block, then its lobby page opens (criterion of the Third amendment, item 3, and REQ-0004 for the block's height and layout).
   - Given that I select an empty time in the grid, when I select it, then nothing opens, because the grid on the dashboard has no group context (DECISION, product owner, 2026-11-04; out of scope above).
2. The "This week" criterion that lists lobbies in start-time order and the rules for which lobbies appear are unchanged. The grid shows the same set of lobbies, so a lobby that started before Monday and has not ended is shown from 00:00 in Monday's column (criterion above).

## Amendment 2026-11-07 (week view toggle)
One user decision, recorded as DECISION, user, 2026-11-07. Status stays Implemented. The build status above covers everything before this amendment. Binding for the UI expert. The user's words (translated): "The calendar on the dashboard should be a toggle switch. Either you show the whole calendar as now, or only the days and booked sessions are shown, as it was before. Each user chooses this themselves." Where the choice is saved is decided by the user on the same date: per browser, not per account (DECISION, user, 2026-11-07).

What the compact form was (from the history above): before the Fifth amendment, on a phone "This week" showed the Day pills and, below them, the Agenda, which listed the lobbies of the selected day only, each with clock time, game, group name and Spot / max players (the original criterion). On desktop it was a 7-column grid. The day list in this amendment is a different shape from the old Agenda: it shows every day of the week that has lobbies at once (ASSUMPTION; see open questions).

Acceptance criteria:
- Given that I see the This week section, when I look at it, then a toggle switch with two options is shown inside the section. The options are icons only, with no visible text, in one segmented toggle (a pill track with a sliding thumb): a calendar icon for "Week calendar" and a list icon for "Day list". Each option has the accessible name "Week calendar" or "Day list" (`aria-label`) and shows that name as a tooltip (DECISION, user, 2026-11-07: "show 'list' and 'calendar' as icons instead of text, and also make them a toggle switch"). Old wording: "a toggle with two options is shown inside the section: "Week calendar" and "Day list" (ASSUMPTION: wording).
- Given that the toggle is shown, when I select an option, then This week shows that view and the other option is no longer selected. Both views show the same lobbies, following the This week criteria above (not ended, overlapping this week, Next up included).
- Given that "Week calendar" is selected, when I am on a screen 760 px or wider, then the time grid of the Fifth amendment is shown; when I am on a screen narrower than 760 px, then the Day pills and the time grid of the selected day are shown. Both are unchanged.
- Given that "Day list" is selected, when I am on any screen size, then each day of this week (Monday to Sunday, local time) that has lobbies is shown, in Monday-to-Sunday order, with a heading that gives the weekday and date, and under it its lobbies in start-time order, each with clock time, label (REQ-0015), group name and Spot / max players. Days without lobbies are not shown.
- Given that a lobby started before Monday and has not ended, when "Day list" is selected, then it is listed under Monday with its start time (the time grid shows it from 00:00 in Monday's column).
- Given that a lobby is listed in the day list, when I select it, then its lobby page opens (Third amendment, item 3).
- Given that "Day list" is selected and no lobby of mine is in this week, when the section is shown, then no day is listed and the text "Nothing booked this week" is shown (ASSUMPTION: wording). Given that "Week calendar" is selected and no lobby is in this week, then the empty rule of the Dashboard criteria applies unchanged (each day shows "Nothing booked").
- Given that a lobby is shown in the day list, when it is shown, then its genre theme appears as REQ-0014 defines for lobby lists (REQ-0014 is Implemented in PR #70; see F-032).
- Given that I have chosen an option, when I reload the page or open the dashboard again later in the same browser, then the same option is selected and shown.
- Given that I open the dashboard in another browser or on another device, when no choice is saved there, then "Week calendar" is shown. A choice made in one browser does not change other browsers or the account (DECISION, user, 2026-11-07).
- Given that I have not chosen in this browser, or the saved value is not one of the two options, when the dashboard opens, then "Week calendar" is shown (ASSUMPTION: default, today's behavior).
- Given that the browser does not allow saving (storage unavailable or refused), when I select an option, then the view switches as normal and no error is shown. The choice is lost on the next load, and the default applies (ASSUMPTION).
- Given that "Day list" was saved in this browser, when the dashboard opens, then This week shows the day list from its first paint, not the week calendar followed by a switch (no flash of the wrong view).
- Given that the dashboard is loading, when the lobbies arrive, then the toggle is shown together with This week; the dashboard has no This week placeholder while loading, so there is no toggle to move (DECISION, orchestrator, 2026-11-07: a loading skeleton for the whole dashboard is out of scope for this amendment).
- Given that the page-level error of the dashboard is shown, then no toggle is shown, because the error rule above shows no week content.
- Given that I am in no group, then no toggle is shown, because there is no This week section.
- Given that I open a group view, when I use its list / week switch, then it works as F-017 and REQ-0004 define. The choice in This week does not apply to the group view, and the group view has no day list.
- Given that I use a keyboard or a screen reader, when I reach the toggle, then both options can be reached and selected with the keyboard alone, and the selected option is announced as selected. The selected state is not shown by colour alone.

Out of scope:
- Saving the choice in the account, on the server or in the database (DECISION, user, 2026-11-07).
- A day list in the group view or in Next up, and any third view. The group view keeps its own switch (F-017).
- Day pills in the day list.
- A month view and week navigation on the dashboard (unchanged).

Related features:
F-028 (this amendment extends it). The day list shows the same lobbies as This week, across groups, so it is not F-004 (list per group). It is a compact form of the This week section, not a second calendar, so it is not F-017 either.

Open questions:
- ASSUMPTION: the day list shows all days with lobbies at once, as drafted. The old phone Agenda showed only the selected day. The user decides if one day at a time is wanted instead.
- ASSUMPTION: the wording of "Nothing booked this week" is set by the UI expert within these rules. The toggle options are icons; their accessible names are fixed by the criterion above (Amendment 2026-11-07, icon toggle).
- ASSUMPTION: a saved choice stays after log out, because it belongs to the browser and not to the account. Everyone who uses the same browser shares the choice.

## Open questions
- ASSUMPTION: Group icons are generated from the group name's initials. Presentation only.
- ASSUMPTION: Empty states use designed text, and loading uses placeholders instead of "Loading...". Exact copy is set by the UI expert. Failed loads on the dashboard use the page-level error with retry (ADR 0014, point 4), not toasts. Whether other actions use toasts is the UI expert's call.

## Amendment 2026-11-10 (ideas: avatars and live updates)
Status stays Implemented. Decided by the user on 2026-11-10. Avatars delivered by REQ-0016 (2026-12-01); live updates (REQ-0017) pending. Binding for the UI expert.
1. Real-time updates: the dashboard shows lobby changes without a reload (REQ-0017). The out-of-scope line "Real-time updates" is now "Real-time updates in the MVP (REQ-0017 after the MVP)". Old wording: "Real-time updates, notifications, search, customizing the dashboard."
2. Avatars: the Top bar and You page show my Discord picture when I have one, and initials otherwise (REQ-0016). Group icons stay generated initials. Old wording: "My avatar shows my initials ... because the MVP has no avatar images".
3. The dashboard shows no Group feed. The Group feed is in the group view only (REQ-0018).

## Amendment 2026-12-03 (REQ-0032, group picture)
DECISION, user, 2026-12-03. Group icons stay generated initials unless the group has a picture that its admin uploaded (REQ-0032, F-047). The picture is shown on the Group list cards and the Group view header only, in place of the group's square there. It is not shown on the Dashboard, Next up, the Top bar or the Tab bar, and the Top bar keeps the Wordmark. Old wording of the initials rule: "Group icons stay generated initials."

## Amendment 2026-12-03 (Tab indicator)
DECISION, user, 2026-12-03. The Top bar and the Tab bar stay still on a page change, as in the second amendment 2026-11-04, but the Tab indicator moves: on a screen 760 px or wider, the line under the active tab (Home, Groups or You) slides to the new tab; on a phone, the signal fill of the active Tab bar item slides to the new item. The floating "+" on `/groups` (third amendment 2026-11-04) now fades with the page. With reduced motion the indicator jumps to the new tab, with no slide and no fade. Timing and easing belong to the design spec. REQ-0029 Amendment 2026-12-03 has the same rule. Confirmed on the Raspberry Pi by the user, 2026-12-05: the Tab indicator slides.

## Amendment 2026-11-08 (REQ-0015, game modes and open lobbies)
Status stays Implemented. Decided by the user on 2026-11-08 (REQ-0015, F-033, F-034). Implemented in ADR 0017 PR1 to PR6 (2026-11-11), together with REQ-0011 (backlog A2 and A3).

1. Wherever this requirement says "game" for a lobby on the dashboard (Next up card, This week list, grid blocks, day list), the lobby's label is shown instead: "game › mode › activity", leaving out a missing mode or activity, or "Open" for a lobby with no game (REQ-0015, "Display"). Old wording: "with date, clock time, countdown, game, group name and Spot / max players" (Next up), and "each with clock time, game, group name and Spot / max players" (This week and day list) are kept as in the criteria above for reference.
2. A lobby with no game shows the neutral genre theme (REQ-0014, Amendment 2026-11-08).
3. The buttons on the Next up card (REQ-0005) work for open lobbies as for any lobby. Setting or changing the game, mode or activity is not offered on the card; it is done on the lobby page (REQ-0015). This is a decision of the product owner within REQ-0015 (ASSUMPTION for the UI expert to confirm).

## Amendment 2026-11-12 (REQ-0019, week view width and scroll)
Status stays Implemented. Decided by the user on 2026-11-12, specified in REQ-0019 (Should). Binding for the UI expert.
- Desktop: This week uses the same grid as the group view (REQ-0019): it fills the width of the main area (up to 72rem box, centred; until REQ-0025) and the window height down to a small margin, at least 32rem. The other parts of the Dashboard keep their current layout. Phones are unchanged.
- Opening scroll: the grid opens at the next lobby of the selected week or day that has not ended (a Running lobby counts), or at the current time when there is none. Later data or day changes keep the scroll position. This replaces the scroll rule of the Fifth amendment (REQ-0004 Amendment 2026-11-04, time grid).
- A now line is shown in today's column. It is not shown in the Day list.

## Amendment 2026-11-13 (week block fit)
Status stays Implemented. DECISION, user, 2026-11-13. Implemented 2026-11-14. The This week blocks use the same block component as REQ-0004, so the block text rule of REQ-0015 (Amendment 2026-11-13, week block fit) applies: the game name may be shortened (with an ellipsis, or cut at a whole line) where the block is too short, shown in full where it has room, and no part of a line is shown cut in half.

## Amendment 2026-11-14 (REQ-0025, wider desktop layout)
Status stays Implemented. Decided by the user on 2026-11-14, specified in REQ-0025 (F-044, Should). Built on main: 100rem box and side columns (#110, #113), Group list grid (#123); the Dashboard side column is superseded by REQ-0029 item 4 (#168). The Group feed side column waits for F-036 (REQ-0025).
- Desktop: the main area box is up to 100rem wide including its padding, centred, on every logged-in page, not 72rem (REQ-0025; DECISION, user, 2026-11-14, the app's max width; DECISION, product owner, 2026-11-14, the scope: every logged-in page). Old wording: "up to 72rem".
- From 98rem (DECISION, user, 2026-11-14), Next up is in a side column on the right and This week is in the main column. Below 98rem the layout is one column, as today. Content, rules and buttons of Next up and This week are unchanged.
- Dashboard with no upcoming lobby in any group, but at least one group: Next up keeps its side column and shows "Nothing booked" (ASSUMPTION, REQ-0025). With no group, no side column is shown.
- The rules of the empty and error states above are unchanged. Phones are unchanged.

## Amendment 2026-11-16 (REQ-0024, group cards)
Status stays Implemented. Recorded 2026-11-16 as the Group list cards are built. DECISION, user, 2026-11-13 (REQ-0024, question 9). Binding for the UI expert.
- The out-of-scope line "Only the dashboard is cross-group." is replaced by "The cross-group views are the dashboard and the Group list cards." Old wording: "Only the dashboard is cross-group."
- The Group list cards (F-043, REQ-0024) show one next lobby per group, with the same next-lobby rule as Next up. They show no list of lobbies, so the rule "no list of several groups' lobbies in a group view" is unchanged.
## Amendment 2026-11-17 (phone day selection) - Decided
Status stays Implemented. Decided by the user on 2026-11-17; the details are in REQ-0004, Amendment 2026-11-17 (phone day selection). Not built yet.
- Decided: the day pills of This week on a phone follow REQ-0004 Amendment 2026-11-17, including the pill row rule and the swipe between days on the day grid. The swipe stops at Monday and Sunday (DECISION, user, 2026-11-17). This week shows the current week only, so a swipe never shows a day of another week.
- Desktop and the Day list are not changed by this amendment.

## Amendment 2026-11-18 (REQ-0028, item 6: the word "Home")
DECISION, user, 2026-11-18. The Home tab, the Home control of the Group rail and the heading of the Dashboard page show the same visible word, "Home". The word itself is an ASSUMPTION (product owner) that the user may change. The glossary term "Dashboard" stays for code and documents. See REQ-0028. Implemented 2026-11-18 (PR #145).
