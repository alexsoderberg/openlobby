import type { ReactNode } from "react";
import type { Group } from "../../api";
import { useMessages } from "../../i18n";
import { Avatar, ErrorAlert, Icon } from "../../ui";
import { Lobbies } from "../lobbies";
import { GameChips } from "./GameChip";
import { GROUPS_PATH } from "./groupPath";
import { GroupPictureSettings } from "./GroupPictureSettings";
import { GroupSwatch } from "./GroupSwatch";
import { MakeGroupAdminAction } from "./MakeGroupAdminAction";
import type { GroupState } from "./useGroup";

/** Shows a group: its header, its lobbies, and its members. The admin marker is text, so it does not depend on color. */
export function GroupDetails({
  state,
  viewerId,
  onRetry,
  onRefresh,
  onUnauthenticated,
  headerAction,
  footerAction,
}: {
  state: Exclude<GroupState, { status: "notFound" }>;
  /** The logged-in user, to tell whether they are a group admin (Make group admin, Group picture). */
  viewerId: string;
  onRetry: () => void;
  /** Loads the group again without leaving the page. */
  onRefresh: () => void;
  onUnauthenticated: () => void;
  /** Shown in the header before Create lobby, e.g. the Invite button. */
  headerAction?: ReactNode;
  /** Shown last on the page, after the Member list, e.g. Leave group (REQ-0028 item 7). */
  footerAction?: ReactNode;
}) {
  const m = useMessages();

  if (state.status === "loading") return <p role="status">{m.groupLoading}</p>;
  if (state.status === "error")
    return <ErrorAlert code={state.code} onRetry={onRetry} />;

  const { group } = state;
  const viewerIsAdmin = group.members.some(
    (member) => member.userId === viewerId && member.role === "admin",
  );
  return (
    <>
      <p className="crumb">
        <a href={GROUPS_PATH}>
          <Icon name="back" />
          {m.backToGroups}
        </a>
      </p>
      <div className="group-view side-layout">
        <Lobbies
          groupId={group.id}
          groupName={group.name}
          members={group.members}
          renderHeader={({ createButton, upcomingCount }) => (
            <GroupHeader group={group} upcomingCount={upcomingCount}>
              {headerAction}
              {createButton}
            </GroupHeader>
          )}
          onUnauthenticated={onUnauthenticated}
        />
        <div className="side-column">
          <MemberList
            group={group}
            viewerIsAdmin={viewerIsAdmin}
            onRefresh={onRefresh}
            onUnauthenticated={onUnauthenticated}
          />
          {viewerIsAdmin && (
            <GroupPictureSettings
              group={group}
              onChanged={onRefresh}
              onUnauthenticated={onUnauthenticated}
            />
          )}
          {footerAction}
        </div>
      </div>
    </>
  );
}

/** The group colour square or picture, the name at display size, the counts, and the actions at the right (REQ-0029 item 5). */
function GroupHeader({
  group,
  upcomingCount,
  children,
}: {
  group: Group;
  upcomingCount?: number;
  children: ReactNode;
}) {
  const m = useMessages();
  const members = m.groupMemberCount(group.members.length);
  return (
    <header className="group-head">
      <GroupSwatch
        groupId={group.id}
        pictureVersion={group.pictureVersion}
        large
      />
      <div className="group-head__title">
        <h1>{group.name}</h1>
        <p className="group-head__summary">
          {upcomingCount === undefined
            ? members
            : m.groupSummary(members, m.groupUpcomingLobbyCount(upcomingCount))}
        </p>
      </div>
      <div className="group-head__actions">{children}</div>
    </header>
  );
}

/** One row per member: the name, the admin marker and the member's Game chips (REQ-0021 Amendment 2026-11-17). */
function MemberList({
  group,
  viewerIsAdmin,
  onRefresh,
  onUnauthenticated,
}: {
  group: Group;
  /** Whether the viewer may make others group admins. */
  viewerIsAdmin: boolean;
  onRefresh: () => void;
  onUnauthenticated: () => void;
}) {
  const m = useMessages();
  return (
    <section>
      <div className="heading-row">
        <h2>{m.membersHeading}</h2>
      </div>
      <ul className="row-list" role="list">
        {group.members.map((member) => (
          <li key={member.userId} className="member-row">
            <Avatar person={member} />
            <span className="member-row__name">{member.displayName}</span>
            {member.role === "admin" && (
              <span className="badge">{m.groupAdminMarker}</span>
            )}
            <GameChips roles={member.preferredGameRoles} />
            {viewerIsAdmin && member.role !== "admin" && (
              <MakeGroupAdminAction
                groupId={group.id}
                member={member}
                onSettled={onRefresh}
                onUnauthenticated={onUnauthenticated}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
