import type { Game } from "../../api";
import { useMessages } from "../../i18n";
import { GameLogo, Select, type DropdownOption } from "../../ui";
import { LobbyField, fieldProps } from "./LobbyField";
import { OTHER_GAME } from "./lobbyInput";

type FieldError = (name: string) => string | undefined;

/** A game as a row of a Game choice: its logo or monogram before the name (REQ-0026, REQ-0027). */
export const gameOption = (game: Game): DropdownOption => ({
  value: game.id,
  label: game.name,
  leading: (
    <GameLogo gameId={game.id} name={game.name} version={game.logoVersion} />
  ),
});

/** The game choice and the free-text name for "Other". */
export function LobbyGameFields({
  id,
  games,
  gameValue,
  onGameChange,
  errorFor,
}: {
  id: string;
  games: Game[];
  gameValue: string;
  onGameChange: (value: string) => void;
  errorFor: FieldError;
}) {
  return (
    <>
      <GameSelect
        id={id}
        games={games}
        value={gameValue}
        onChange={onGameChange}
        errorId={errorFor("game")}
      />
      {gameValue === OTHER_GAME && (
        <CustomGameField id={id} errorId={errorFor("customGameName")} />
      )}
    </>
  );
}

/** No game (an open lobby), the group's games in the server's order (most used first), then "Other". */
function GameSelect({
  id,
  games,
  value,
  onChange,
  errorId,
}: {
  id: string;
  games: Game[];
  value: string;
  onChange: (value: string) => void;
  errorId?: string;
}) {
  const m = useMessages();
  return (
    <LobbyField
      id={`${id}-game`}
      label={m.lobbyGameLabel}
      hint={m.lobbyGameHint}
    >
      <Select
        {...fieldProps(`${id}-game`, true, errorId)}
        name="game"
        value={value}
        onValueChange={onChange}
        options={[
          { value: "", label: m.lobbyGameNone },
          ...games.map(gameOption),
          { value: OTHER_GAME, label: m.lobbyGameOther },
        ]}
      />
    </LobbyField>
  );
}

function CustomGameField({ id, errorId }: { id: string; errorId?: string }) {
  const m = useMessages();
  return (
    <LobbyField
      id={`${id}-custom`}
      label={m.lobbyCustomGameLabel}
      hint={m.lobbyCustomGameHint}
    >
      <input
        {...fieldProps(`${id}-custom`, true, errorId)}
        name="customGameName"
        type="text"
        autoComplete="off"
      />
    </LobbyField>
  );
}
