import type { Group, Lobby } from "../../api";

/** The member who created the lobby, or undefined when they have left the group. */
export function creatorOf(
  members: Group["members"],
  lobby: Lobby,
): Group["members"][number] | undefined {
  return members.find((member) => member.userId === lobby.createdByUserId);
}
