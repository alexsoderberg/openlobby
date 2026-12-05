import { useId } from "react";
import { toLobbyMessage, useMessages } from "../../i18n";
import { Alert, Button, Icon } from "../../ui";
import { LOBBY_HAS_ENDED, LOBBY_NOT_FOUND } from "./lobbyErrors";
import { hasEnded } from "./lobbyTime";
import { JoinSeatForm } from "./JoinSeatForm";
import { SeatForm } from "./SeatForm";
import { useLobbyMembership, type Membership } from "./useLobbyMembership";

const isFull = ({ playerCount, maxPlayers }: Membership) =>
  maxPlayers !== null && playerCount >= maxPlayers;

/**
 * "Join lobby" or "Leave lobby" for the viewer. A player can always leave; joining is offered until the
 * lobby has ended. A full lobby keeps its Join control, marked unavailable with "No free spot" beside it; a click
 * still goes to the server, which answers with the full message. A lobby with game roles asks for a seat first, and a player who knows their seat can change it. `onChanged` loads the lobby again.
 */
export function LobbyMembership({
  groupId,
  lobby,
  onChanged,
  onUnauthenticated,
  showEnded = false,
  seat,
}: {
  groupId: string;
  lobby: Membership;
  onChanged: () => void;
  onUnauthenticated: () => void;
  /**
   * Says "Ended" in place of the join button once the clock passes the end. Off where the view already
   * shows the state; a lobby_has_ended answer shows "Ended" everywhere.
   */
  showEnded?: boolean;
  /** The viewer's seat if known: a game role ID, or `null` for flex. Without it a player cannot change seat. */
  seat?: string | null;
}) {
  const m = useMessages();
  const fullTextId = useId();
  const {
    leaving,
    errorCode,
    busy,
    choosing,
    closeSeats,
    openSeats,
    opener,
    join,
    leave,
  } = useLobbyMembership(groupId, lobby, onChanged, onUnauthenticated);
  const hasSeats = (lobby.roleSlots?.length ?? 0) > 0;

  const ended = errorCode === LOBBY_HAS_ENDED || hasEnded(lobby);
  if (!leaving && ended)
    return showEnded || errorCode === LOBBY_HAS_ENDED ? (
      <p role="status">{m.lobbyEnded}</p>
    ) : null;
  // Before the seat choice, so a lobby that fills while it is open shows the full state (ADR 0019 Amendment 2026-12-05).
  const full = !leaving && isFull(lobby);
  const failure =
    errorCode === LOBBY_NOT_FOUND
      ? m.lobbyGone
      : toLobbyMessage(errorCode ?? "");

  if (choosing && lobby.roleSlots && !full) {
    const form = {
      roleSlots: lobby.roleSlots,
      busy,
      error: errorCode === undefined ? undefined : failure,
      onCancel: closeSeats,
      onSubmit: join,
    };
    return leaving ? (
      <SeatForm
        {...form}
        seat={seat}
        submitLabel={m.lobbySeatSave}
        submitIcon="save"
      />
    ) : (
      <JoinSeatForm
        {...form}
        submitLabel={m.lobbySeatJoin}
        submitIcon="join"
        onUnauthenticated={onUnauthenticated}
      />
    );
  }

  return (
    <>
      {errorCode !== undefined && <Alert>{failure}</Alert>}
      {leaving && hasSeats && seat !== undefined && (
        <Button
          ref={opener}
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={openSeats}
        >
          <Icon name="edit" />
          {m.lobbySeatChange}
        </Button>
      )}
      <Button
        ref={leaving ? undefined : opener}
        type="button"
        variant={leaving ? "secondary" : "primary"}
        disabled={busy}
        // aria-disabled, not disabled: focus stays on it when the lobby fills, and the server answers the click.
        aria-disabled={full || undefined}
        aria-describedby={full ? fullTextId : undefined}
        onClick={leaving ? leave : hasSeats && !full ? openSeats : () => join()}
      >
        <Icon name={leaving ? "leave" : "join"} />
        {leaving ? m.lobbyLeave : m.lobbyJoin}
      </Button>
      {full && (
        <span id={fullTextId} className="no-free-spot">
          {m.lobbyNoFreeSpot}
        </span>
      )}
    </>
  );
}
