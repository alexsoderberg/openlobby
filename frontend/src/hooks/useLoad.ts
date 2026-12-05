import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError, isUnauthenticated } from "../api";
import { keepUnchanged } from "./keepUnchanged";
import { trackLoad } from "./pageLoads";

export type LoadState<T> =
  | { status: "loading" }
  | { status: "loaded"; value: T }
  | { status: "failed"; error: unknown };

const CLIENT_ERROR_MIN = 400;
const SERVER_ERROR_MIN = 500;

/** The outcome on screen, and whether it is kept from before a live reload that failed (ADR 0019 Amendment 2026-12-05 point 4). */
type Shown<T> = { state: LoadState<T>; stale: boolean };
const LOADING: Shown<never> = { state: { status: "loading" }, stale: false };

/** How a reload treats a failure: a write's reload shows it, a live reload keeps the value unless the server refused. */
type ReloadRule = "write" | "live";

/**
 * Runs `load` and keeps its outcome. The first load is registered so a page transition can wait for it. `load` and
 * `onUnauthenticated` must be stable (useCallback), because a change of either runs the load again. With
 * `onUnauthenticated`, an expired session is handed over and the state stays loading, since the page is left.
 * Without it, the error is kept for the caller to read.
 *
 * `refresh` (after a write) shows any failure. `refreshLive` (a live update) replaces the value on a refusal (4xx),
 * and keeps it with `stale` set when the server is unreachable or fails (status 0, 5xx). `stale` is cleared by the
 * next load of any outcome.
 */
export function useLoad<T>(
  load: () => Promise<T>,
  onUnauthenticated?: () => void,
) {
  const [current, setCurrent] = useState<Shown<T>>(LOADING);
  const [attempt, setAttempt] = useState(0);
  const loadAgain = useRef<(rule: ReloadRule) => void>(() => undefined);
  // The outcome on screen, read outside render: an outcome equal to it is not set at all, so nothing renders.
  const shown = useRef<Shown<T>>(LOADING);

  // A layout effect, so the first load is already registered when a view transition has committed the page.
  useLayoutEffect(() => {
    let ignore = false;
    let latest = 0;
    // flushSync commits the outcome inside the handler, so the tracked promise settles only once the screen shows it.
    const show = (next: Shown<T>) => {
      if (next === shown.current) return;
      shown.current = next;
      flushSync(() => setCurrent(next));
    };
    const run = (rule: ReloadRule) => {
      const request = ++latest;
      const isLatest = () => !ignore && request === latest;
      return load().then(
        (value) => {
          if (isLatest()) show(loadedOutcome(shown.current, value));
        },
        (error: unknown) => {
          if (!isLatest()) return;
          if (onUnauthenticated && isUnauthenticated(error))
            onUnauthenticated();
          else show(failedOutcome(shown.current, error, rule));
        },
      );
    };
    const loading = run("write");
    // Only the first load holds a page transition; refreshes and retries happen on a page already on screen.
    if (attempt === 0) trackLoad(loading);
    loadAgain.current = (rule) => void run(rule);
    return () => {
      ignore = true;
    };
  }, [load, onUnauthenticated, attempt]);

  /**
   * Loads again after a write and keeps showing the current value until the new one arrives. It renders nothing
   * until then, and nothing at all when the new value equals the shown one (REQ-0017). A failure is shown.
   */
  const refresh = useCallback(() => loadAgain.current("write"), []);

  /** Loads again for a live update: as `refresh`, but a server that cannot answer keeps the value, marked stale. */
  const refreshLive = useCallback(() => loadAgain.current("live"), []);

  /** Loads again from the loading state, e.g. to retry after a failure. */
  const reload = useCallback(() => {
    shown.current = LOADING;
    setCurrent(LOADING);
    setAttempt((count) => count + 1);
  }, []);

  return {
    state: current.state,
    stale: current.stale,
    reload,
    refresh,
    refreshLive,
  };
}

/** A refusal the server gave (4xx), such as a deleted lobby, as opposed to an unreachable or failing server. */
const isServerAnswer = (error: unknown) =>
  error instanceof ApiError &&
  error.status >= CLIENT_ERROR_MIN &&
  error.status < SERVER_ERROR_MIN;

/** A live reload keeps a shown value when the server could not answer (REQ-0017); everything else shows the failure. */
function failedOutcome<T>(
  previous: Shown<T>,
  error: unknown,
  rule: ReloadRule,
): Shown<T> {
  const keep =
    rule === "live" &&
    previous.state.status === "loaded" &&
    !isServerAnswer(error);
  if (!keep) return { state: { status: "failed", error }, stale: false };
  return previous.stale ? previous : { state: previous.state, stale: true };
}

/** The loaded outcome of `value`. Unchanged data keeps its identity, and no change keeps the outcome itself. */
function loadedOutcome<T>(previous: Shown<T>, value: T): Shown<T> {
  const { state } = previous;
  if (state.status !== "loaded")
    return { state: { status: "loaded", value }, stale: false };
  const kept = keepUnchanged(state.value, value);
  if (kept === state.value)
    return previous.stale ? { state, stale: false } : previous;
  return { state: { status: "loaded", value: kept }, stale: false };
}
