import { useId, useRef, useState } from "react";
import type { Group } from "../../api";
import { toUserMessage, useMessages } from "../../i18n";
import { Button, ConfirmDialog, Icon } from "../../ui";
import { useGroupPicture } from "./useGroupPicture";

/** The browser's file choice offers only the types the server accepts; the server still checks the bytes and size. */
const ACCEPTED_TYPES = "image/png,image/jpeg,image/webp";

/**
 * The group admin's control for the group picture (REQ-0032): a file choice that saves at once, and a removal after
 * confirmation. The picture itself is shown in the header, so this shows no preview. The outcome is an inline
 * status, not a Toast (ADR 0031 point 8).
 */
export function GroupPictureSettings({
  group,
  onChanged,
  onUnauthenticated,
}: {
  group: Group;
  onChanged: () => void;
  onUnauthenticated: () => void;
}) {
  const m = useMessages();
  const headingId = useId();
  const hintId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const [confirming, setConfirming] = useState(false);
  const picture = useGroupPicture(group.id, onChanged, onUnauthenticated);
  const { state } = picture;
  const hasPicture = Boolean(group.pictureVersion);

  return (
    <section className="group-picture" aria-labelledby={headingId}>
      <div className="heading-row">
        <h2 id={headingId}>{m.groupPictureHeading}</h2>
      </div>
      <div className="image-field__row">
        <Button
          type="button"
          variant="secondary"
          disabled={picture.busy}
          aria-describedby={hintId}
          onClick={() => fileRef.current?.click()}
        >
          <Icon name="upload" />
          {hasPicture ? m.groupPictureChange : m.groupPictureChoose}
        </Button>
        {hasPicture && (
          <Button
            type="button"
            variant="danger"
            disabled={picture.busy}
            onClick={() => setConfirming(true)}
          >
            <Icon name="remove" />
            {m.groupPictureRemove}
          </Button>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept={ACCEPTED_TYPES}
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          // Cleared, so choosing the same file again uploads it again.
          event.currentTarget.value = "";
          if (file) void picture.upload(file);
        }}
      />
      <p id={hintId} className="form-hint">
        {m.groupPictureHint}
      </p>
      <p ref={statusRef} tabIndex={-1} role="status" className="status">
        {state.status === "saving" && m.groupPictureSaving}
        {state.status === "saved" && m.groupPictureSaved}
        {state.status === "removed" && m.groupPictureRemoved}
      </p>
      {state.status === "failed" && (
        <p role="alert" className="field-error">
          {toUserMessage(state.code)}
        </p>
      )}
      {confirming && (
        <ConfirmDialog
          heading={m.groupPictureRemoveHeading(group.name)}
          body={m.groupPictureRemoveConfirm}
          submitLabel={m.groupPictureRemoveSubmit}
          submitIcon="remove"
          danger
          keepLabel={m.groupPictureRemoveKeep}
          busy={picture.busy}
          onConfirm={picture.remove}
          onClose={(removed) => {
            setConfirming(false);
            // The opener goes with the picture, so focus goes to the status that tells what happened.
            if (removed) statusRef.current?.focus();
          }}
        />
      )}
    </section>
  );
}
