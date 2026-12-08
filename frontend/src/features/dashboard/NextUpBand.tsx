import { groupColorIndex } from "../../groupColor";
import { formatDateTimeRange, formatTime, useMessages } from "../../i18n";
import { lobbyLabel, RoleSlots } from "../../lobby";
import { ChangeMarker } from "../../live";
import { LobbyMembership, lobbyPath } from "../lobbies";
import { timingText } from "./countdown";
import type { DashboardLobby } from "./dashboardLobby";

/**
 * The band at the top of Home: the lobby that starts first, its start time at poster size, the countdown, the
 * label, when, the spots, the group, the role slots and join or leave (REQ-0029 item 4, Amendment 2026-12-06).
 * "Nothing booked" without one. The eyebrow ("Next up", or "Running" or "Ended" in place of the countdown) and the
 * countdown are the only signal text of the app (ADR 0028 Amendment 2026-12-06 item 2.4).
 */
export function NextUpBand({
  lobby,
  changed,
  now,
  onChanged,
  onUnauthenticated,
}: {
  lobby: DashboardLobby | undefined;
  /** Changed by a live update a moment ago, or newly Next up: the band carries the Change marker. */
  changed: boolean;
  now: number;
  onChanged: () => void;
  onUnauthenticated: () => void;
}) {
  const m = useMessages();
  const timing = lobby && timingText(m.dashboard, lobby, now);
  const upcoming = lobby !== undefined && now < Date.parse(lobby.startsAt);
  return (
    <section
      className="next-up-band"
      aria-label={m.dashboard.nextUpHeading}
      data-changed={changed || undefined}
    >
      {changed && <ChangeMarker />}
      <div className="next-up-band__when">
        <h2 className="next-up-band__eyebrow">
          {upcoming || !timing ? m.dashboard.nextUpHeading : timing}
        </h2>
        {lobby ? (
          <>
            <p className="next-up-band__time">{formatTime(lobby.startsAt)}</p>
            {upcoming && <p className="next-up-band__countdown">{timing}</p>}
          </>
        ) : (
          <p className="next-up-band__empty">{m.dashboard.nothingBooked}</p>
        )}
      </div>
      {lobby && (
        <>
          <div className="next-up-band__lobby">
            <h3 className="next-up-band__label">
              <a href={lobbyPath(lobby.groupId, lobby.id)}>
                {lobbyLabel(lobby, m)}
              </a>
            </h3>
            <p className="next-up-band__meta">
              <span>{formatDateTimeRange(lobby.startsAt, lobby.endsAt)}</span>
              <span>{m.lobbyPlayers(lobby.playerCount, lobby.maxPlayers)}</span>
              <span
                className="next-up-band__group"
                data-group-color={groupColorIndex(lobby.groupId)}
              >
                {lobby.groupName}
              </span>
            </p>
            <RoleSlots lobby={lobby} />
          </div>
          <div className="next-up-band__actions">
            <LobbyMembership
              groupId={lobby.groupId}
              lobby={lobby}
              onChanged={onChanged}
              onUnauthenticated={onUnauthenticated}
            />
          </div>
        </>
      )}
    </section>
  );
}
