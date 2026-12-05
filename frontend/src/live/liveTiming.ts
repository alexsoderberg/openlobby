/** Signals within this window lead to one reload (ADR 0019 point 7, `liveCoalesceWindow`). */
export const LIVE_COALESCE_WINDOW_MS = 300;

/** After the server refused the stream, the next try (ADR 0019 point 7, `liveRetryDelay`). */
export const LIVE_RETRY_DELAY_MS = 30_000;

/**
 * How long a broken connection may last before the Paused notice shows. The server ends every stream after about
 * 10 minutes and the browser reconnects within a few seconds (Firefox waits 5), which must not flash the notice.
 */
export const PAUSED_NOTICE_DELAY_MS = 10_000;

/** How long a Change marker stays on a lobby that changed (REQ-0017 ASSUMPTION, `changeMarkerDuration`). */
export const CHANGE_MARKER_DURATION_MS = 6_000;
