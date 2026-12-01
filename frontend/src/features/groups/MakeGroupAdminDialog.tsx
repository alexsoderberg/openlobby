import type { ChangeResult, Group } from "../../api";
import { useMessages } from "../../i18n";
import { Avatar, ConfirmDialog } from "../../ui";

export function MakeGroupAdminDialog({
  member,
  ...rest
}: {
  member: Group["members"][number];
  busy: boolean;
  onConfirm: () => ChangeResult;
  onClose: (made: boolean) => void;
}) {
  const m = useMessages();
  return (
    <ConfirmDialog
      lead={<Avatar person={member} />}
      heading={m.makeAdminHeading(member.displayName)}
      body={m.makeAdminConfirm}
      submitLabel={m.makeAdminSubmit}
      submitIcon="makeAdmin"
      keepLabel={m.makeAdminKeep}
      {...rest}
    />
  );
}
