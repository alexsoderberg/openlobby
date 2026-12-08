import { useContext } from "react";
import { useMessages } from "../i18n";
import { LiveContext } from "./liveContext";

/**
 * The Paused notice: text on a live screen while its updates are paused, or while it shows data kept from before a
 * live reload the server could not answer (`stale`, ADR 0019 Amendment 2026-12-05 point 4; REQ-0017). Not an error, so a status and
 * not an alert. The region stays in the page, empty and without height, so a screen reader hears the text arrive.
 */
export function PausedNotice({ stale }: { stale: boolean }) {
  const m = useMessages();
  const { paused } = useContext(LiveContext);
  return (
    <div role="status" className="paused-notice">
      {(paused || stale) && <p>{m.live.paused}</p>}
    </div>
  );
}
