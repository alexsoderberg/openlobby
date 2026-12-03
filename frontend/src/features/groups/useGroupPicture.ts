import { useState } from "react";
import { useApi, type ChangeResult } from "../../api";
import { useChangeAction } from "../../hooks";

export type GroupPictureStatus =
  | { status: "idle" }
  | { status: "saving" }
  | { status: "saved" | "removed" }
  | { status: "failed"; code: string };

/**
 * Uploads and removes the group's picture. The answer has no version (ADR 0031 point 3), so `onChanged` loads the
 * group again and the new picture comes with it.
 */
export function useGroupPicture(
  groupId: string,
  onChanged: () => void,
  onUnauthenticated: () => void,
) {
  const api = useApi();
  const { busy, run } = useChangeAction(onUnauthenticated);
  const [state, setState] = useState<GroupPictureStatus>({ status: "idle" });

  async function upload(image: Blob) {
    setState({ status: "saving" });
    const code = await run(() => api.setGroupPicture(groupId, image));
    if (code !== undefined) return setState({ status: "failed", code });
    setState({ status: "saved" });
    onChanged();
  }

  async function remove(): ChangeResult {
    const code = await run(() => api.removeGroupPicture(groupId));
    if (code !== undefined) return code;
    setState({ status: "removed" });
    onChanged();
    return undefined;
  }

  return { state, busy, upload, remove };
}
