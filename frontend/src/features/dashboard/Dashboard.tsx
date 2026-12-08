import { useState } from "react";
import type { GroupSummary } from "../../api";
import { useNow } from "../../hooks";
import { useMessages } from "../../i18n";
import { PausedNotice, useChangedIds, useGroupChanges } from "../../live";
import { ErrorAlert } from "../../ui";
import { RunningOrder } from "../../runningOrder";
import { GROUPS_PATH, type GroupsState } from "../groups";
import { nextUpOf, thisWeekOf, type DashboardLobby } from "./dashboardLobby";
import { GroupLegend } from "./GroupLegend";
import { NextUpBand } from "./NextUpBand";
import { useDashboardLobbies } from "./useDashboardLobbies";

/** How often the countdown and the Now line are refreshed (ms). They show minutes, so a few seconds of delay do not show. */
const CLOCK_REFRESH_MS = 15_000;

/**
 * The home screen: the Next up band and the running order of This week across all groups. Any failed request gives one page-level
 * error with a retry and no partial data (ADR 0014).
 */
export function Dashboard({
  groups,
  onRetryGroups,
  onUnauthenticated,
}: {
  groups: GroupsState;
  onRetryGroups: () => void;
  onUnauthenticated: () => void;
}) {
  const m = useMessages();
  return (
    <>
      <h1>{m.shell.home}</h1>
      <DashboardBody
        groups={groups}
        onRetryGroups={onRetryGroups}
        onUnauthenticated={onUnauthenticated}
      />
    </>
  );
}

function DashboardBody({
  groups,
  onRetryGroups,
  onUnauthenticated,
}: {
  groups: GroupsState;
  onRetryGroups: () => void;
  onUnauthenticated: () => void;
}) {
  const m = useMessages();
  if (groups.status === "loading")
    return <p role="status">{m.dashboard.loading}</p>;
  if (groups.status === "error")
    return <ErrorAlert code={groups.code} onRetry={onRetryGroups} />;
  if (groups.groups.length === 0)
    return (
      <div className="empty-state">
        <p className="empty-state__title">{m.dashboard.noGroups}</p>
        <p>{m.dashboard.noGroupsHint}</p>
        <a href={GROUPS_PATH}>{m.dashboard.noGroupsLink}</a>
      </div>
    );
  return (
    <DashboardLobbies
      groups={groups.groups}
      onUnauthenticated={onUnauthenticated}
    />
  );
}

function DashboardLobbies({
  groups,
  onUnauthenticated,
}: {
  groups: GroupSummary[];
  onUnauthenticated: () => void;
}) {
  const m = useMessages();
  const { state, stale, reload, refresh, refreshLive } = useDashboardLobbies(
    groups,
    onUnauthenticated,
  );
  // A lobby change in any of the user's groups loads all their lobbies again, in place (REQ-0017).
  useGroupChanges(
    groups.map(({ id }) => id),
    refreshLive,
  );
  if (state.status === "loading")
    return <p role="status">{m.dashboard.loading}</p>;
  if (state.status === "error")
    return <ErrorAlert code={state.code} onRetry={reload} />;
  return (
    <>
      <PausedNotice stale={stale} />
      <DashboardContent
        lobbies={state.value}
        onChanged={refresh}
        onUnauthenticated={onUnauthenticated}
      />
    </>
  );
}

/**
 * The choice of Next up and the week is made at each load, the first and every reload. Only the countdown and the
 * Now line keep moving between loads.
 */
function DashboardContent({
  lobbies,
  onChanged,
  onUnauthenticated,
}: {
  lobbies: DashboardLobby[];
  onChanged: () => void;
  onUnauthenticated: () => void;
}) {
  const m = useMessages();
  const now = useNow(CLOCK_REFRESH_MS);
  const [loaded, setLoaded] = useState({ lobbies, at: now });
  if (loaded.lobbies !== lobbies) setLoaded({ lobbies, at: now });
  const loadedAt = loaded.at;
  const week = thisWeekOf(lobbies, loadedAt);
  const changedIds = useChangedIds(lobbies);
  const nextUp = nextUpOf(lobbies, loadedAt);

  return (
    <>
      <NextUpBand
        lobby={nextUp}
        changed={nextUp !== undefined && changedIds.has(nextUp.id)}
        now={now}
        onChanged={onChanged}
        onUnauthenticated={onUnauthenticated}
      />
      <RunningOrder
        heading={m.dashboard.thisWeekHeading}
        days={week}
        now={new Date(now)}
        changedIds={changedIds}
      />
      <GroupLegend days={week} />
    </>
  );
}
