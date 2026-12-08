import { useMessages } from "../i18n";

/**
 * The word of a Change marker, on a Line-up row and the Next up band that carry `data-changed`; CSS draws the
 * change bar beside it. Running order blocks have no room for it and carry the bar only (REQ-0017).
 */
export function ChangeMarker() {
  const m = useMessages();
  return <span className="change-marker">{m.live.changed}</span>;
}
