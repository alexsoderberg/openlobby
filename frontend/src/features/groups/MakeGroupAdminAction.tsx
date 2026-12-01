import { useState } from "react";
import type { Group } from "../../api";
import { useMessages } from "../../i18n";
import { IconButton } from "../../ui";
import { MakeGroupAdminDialog } from "./MakeGroupAdminDialog";
import { useMakeGroupAdmin } from "./useMakeGroupAdmin";

/** The Make group admin button of one member row, with its confirmation. */
export function MakeGroupAdminAction({
  groupId,
  member,
  onSettled,
  onUnauthenticated,
}: {
  groupId: string;
  member: Group["members"][number];
  onSettled: () => void;
  onUnauthenticated: () => void;
}) {
  const m = useMessages();
  const [confirming, setConfirming] = useState(false);
  const { busy, make } = useMakeGroupAdmin(
    groupId,
    onSettled,
    onUnauthenticated,
  );

  return (
    <>
      <IconButton
        icon="makeAdmin"
        label={m.makeAdmin}
        subject={member.displayName}
        onClick={() => setConfirming(true)}
      />
      {confirming && (
        <MakeGroupAdminDialog
          member={member}
          busy={busy}
          onConfirm={() => make(member.userId)}
          onClose={(made) => {
            setConfirming(false);
            // After the exit: the reload turns the member into an admin and takes this row's button away.
            if (made) onSettled();
          }}
        />
      )}
    </>
  );
}
