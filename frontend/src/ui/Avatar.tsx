import { useState } from "react";
import { avatarUrl, type UserRef } from "../api";
import { initialsOf } from "./initials";

/**
 * A person's picture in a square with small corners, or the initials of their name when they have none or it fails
 * to load (ADR 0018 Amendment 2026-12-01, ADR 0028 section 16.8). Decorative: the name is always written next to it
 * or on the link. Picture and initials share one box, so the swap moves nothing.
 */
export function Avatar({
  person: { userId, displayName, hasAvatar = false },
}: {
  person: Pick<UserRef, "userId" | "displayName" | "hasAvatar">;
}) {
  // The person whose picture failed, so a reused element tries again for another person; no retry loop.
  const [failedUserId, setFailedUserId] = useState<string>();
  const picture = hasAvatar && failedUserId !== userId;
  return (
    <span
      className="initials-icon"
      data-shows={picture ? "picture" : "initials"}
      aria-hidden="true"
    >
      {picture ? (
        <img
          src={avatarUrl(userId)}
          alt=""
          onError={() => setFailedUserId(userId)}
        />
      ) : (
        initialsOf(displayName)
      )}
    </span>
  );
}
