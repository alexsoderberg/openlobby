# REQ-0032. Group picture
Status: Implemented (2026-12-05)
Feature: F-047
Priority: Could

Decided by the user on 2026-12-03 (DECISION, user, 2026-12-03): reverse the rule that groups get no picture, as a new feature. The product owner's priority proposal is Could; the user did not change it. The rules below follow the Game logo (REQ-0026, ADR 0026), as the user chose, except where stated.

## Problem
A group is known only by its name and its generated colour square (REQ-0029 item 11). A member who has several groups cannot tell them apart at a glance in the Group list and the Group view, and a group's own picture (a picture the group chose) is not possible.

## User story
As a group admin I want to give my group a picture so that its members recognise it at a glance on the Group list and in its Group view.

## Acceptance criteria

Who may change it:
- Given that I am a group admin, when I open the Group view, then I can set, change and remove the group's picture (DECISION, user, 2026-12-03). Where the control sits is the UI expert's decision (ASSUMPTION).
- Given that I am a member and not a group admin, when I open the Group view, then no control to set, change or remove the picture is shown, and a request to set, change or remove it is refused (403) and nothing is saved (DECISION, user, 2026-12-03; roles are checked in application, CLAUDE.md Security).
- Given that I am a system admin and not a member of the group, when I try to set or remove its picture, then it is refused (DECISION, user, 2026-12-03: system admins have no rights in groups, vision.md).

Setting and replacing:
- Given that I am a group admin, when I upload a PNG, JPEG or WebP file of at most 512 KiB, then the picture is saved and the group shows it on the Group list and in the Group view header (DECISION, user, 2026-12-03: the rules of REQ-0026 for game logos).
- Given that the file is checked, when it is not PNG, JPEG or WebP by its bytes (a renamed file is not accepted by its name), then the upload is refused with an error that says the type is not allowed, and the previous picture, if any, stays.
- Given that the file is larger than 512 KiB, when I upload it, then it is refused with an error that says the file is too large, and the previous picture, if any, stays.
- Given that the group already has a picture, when I upload another, then the new one replaces it. A group has at most one picture.
- Given that I upload a picture, when I choose a file, then no picture is fetched from Discord or from any other source. Only an upload is possible (DECISION, user, 2026-12-03; REQ-0016 excludes server icons).

Removing:
- Given that I am a group admin and the group has a picture, when I remove it, then the group shows no picture again and the Group list and Group view show the plain colour square, as today, with no initials.
- Given that a group has no picture, when its Group list card or Group view header is shown, then they look exactly as before this requirement (DECISION, user, 2026-12-03, "your recommendation stands" as ASSUMPTION: the same look as today).

Where it is shown:
- Given that a group has a picture, when I see its card on the Group list (REQ-0024), then the picture replaces the group's square in that card. The group name stays as text beside it (DECISION, user, 2026-12-03).
- Given that a group has a picture, when I open its Group view, then the picture replaces the group's square in the page header (REQ-0029 item 11) (DECISION, user, 2026-12-03).
- Given that a group has a picture, when I see its running order blocks, its legend (REQ-0029 item 11) or any lobby row, then the group colour is shown as before and the picture is not shown there (DECISION, user, 2026-12-03: the group colour stays in running order blocks and legend).
- Given that a group has a picture, when I see Home, Next up, the Top bar, the Member list, the Group feed, the lobby page or the invite page, then the picture is not shown there (DECISION, user, 2026-12-03).
- Given that the picture is shown, when it is drawn, then it is cropped to the same square as the swatch it replaces, and a screen reader hears the group name once, not the picture (ASSUMPTION: the picture is decorative beside the name, as REQ-0016 treats avatars).

Who can see it:
- Given that I am a member of a group, when I open its Group list card or Group view, then I see its picture if it has one.
- Given that I am not a member of the group (or I left it), when I request the picture, then I get 404 `group_picture_not_found` (ASSUMPTION: the error code name is the architect's, and it is the same answer as for a group without a picture, so membership is not revealed). Nothing is shown for it.
- Given that an invite link is opened by someone who is not a member, when the invite page shows the group (REQ-0002), then no picture is shown or returned, and the page looks as it does today (DECISION, user, 2026-12-03 "not invite page").
- Given that the last member leaves and the group is deleted (REQ-0006), when the group is gone, then its picture is deleted with it.

Pictures in a list:
- Given that I see the Group list with several groups, when a group has a picture, then its card shows the picture; the cards keep the layout of REQ-0024.

Accessibility:
- Given that the picture is shown, when I use a keyboard, then the picture is not a separate focus stop, and the card or header keeps its focus state (REQ-0024, REQ-0029 item 12).
- Given that the picture cannot be loaded, when the page is shown, then the group's plain colour square is shown instead, with no initials, no error is shown and the rest of the page works (REQ-0016 rule for pictures).

## Out of scope
- Showing the picture in running order blocks, the legend, Home, Next up, the Top bar, the Member list, the Group feed, the lobby page or the invite page (DECISION, user, 2026-12-03).
- Importing a Discord server icon or any other picture from outside the upload (REQ-0016).
- Changing the group colour: it stays derived from the group ID and is not a setting (REQ-0029 item 11).
- Animated pictures: only the rules of ADR 0026 for game logos apply (ASSUMPTION: an animated picture is shown as its first frame, as REQ-0016 does for person pictures).
- Cropping or editing in the app. The picture is shown cropped to a square.
- A history of earlier pictures, or a picture per member or per lobby.
- Live updates of the picture: the Group list and Group view show a new picture on the next load (ASSUMPTION; F-035 covers lobbies only).

## Related features
- F-030 and REQ-0026 (Game logo): the same upload rules and the same serving rule. Not a duplicate: a game's logo is the game's identity, a group picture is the group's identity, and a picture of a group is seen only by its members (game images are shown to all logged-in users).
- F-029 and REQ-0016 (Discord avatars): person pictures. Not a duplicate: a person's picture is taken from Discord, a group's picture is uploaded. REQ-0016's rule "Groups get no picture" is reversed for groups by this requirement (see its Amendment 2026-12-03).
- F-043 and REQ-0024 (Group cards): the picture is shown on the card (see REQ-0024 Amendment 2026-12-03).
- REQ-0029 item 11 (Group colour): the colour stays in blocks and legend; the picture replaces the square only in the header and cards (see REQ-0029 Amendment 2026-12-03).
- F-002 (group creation) and F-010 (leave group, group deleted with its last member): the picture follows the group's life.

## Open questions
- ASSUMPTION: where the control to set or remove the picture sits in the Group view (the UI expert decides within the criteria).
- ASSUMPTION: the error code for a picture that is not found (`group_picture_not_found`) and the route are the architect's decision (ADR needed: a new table in calendar and a non-member 404 rule, which differs from ADR 0026's public game art).
- DECISION, user, 2026-12-03: the fallback, both for a group without a picture and for a picture that cannot be loaded, is the plain colour square as today, with no initials.
- Priority Could is the product owner's proposal; the user may change it.
