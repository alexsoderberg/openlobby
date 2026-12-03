import { useState } from "react";
import { groupPictureUrl } from "../../api";
import { groupColorIndex } from "../../groupColor";

/**
 * The group's colour square, or its picture cropped to the same square when it has one (ADR 0031 point 8).
 * Decorative: the group name is always text beside it. A picture that fails to load leaves the square as it is.
 */
export function GroupSwatch({
  groupId,
  pictureVersion,
  large = false,
}: {
  groupId: string;
  pictureVersion?: string | null;
  large?: boolean;
}) {
  // The version that failed, so a new upload is tried again.
  const [failedVersion, setFailedVersion] = useState<string>();
  const picture =
    pictureVersion && pictureVersion !== failedVersion
      ? pictureVersion
      : undefined;
  return (
    <span
      className={large ? "group-swatch group-swatch--large" : "group-swatch"}
      data-group-color={groupColorIndex(groupId)}
      aria-hidden="true"
    >
      {picture && (
        <img
          src={groupPictureUrl(groupId, picture)}
          alt=""
          onError={() => setFailedVersion(picture)}
        />
      )}
    </span>
  );
}
