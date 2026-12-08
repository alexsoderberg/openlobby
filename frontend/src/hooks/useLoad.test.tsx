import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { useLoad, type LoadState } from "./useLoad";

describe("useLoad", () => {
  it("keeps the loaded value", async () => {
    const load = vi.fn(() => Promise.resolve("value"));
    const { result } = renderHook(() => useLoad(load));

    await waitFor(() =>
      expect(result.current.state).toEqual({
        status: "loaded",
        value: "value",
      }),
    );
  });

  it("keeps the error of a failed load", async () => {
    const error = new ApiError(503, "service_unavailable");
    const load = () => Promise.reject(error);
    const { result } = renderHook(() => useLoad(load));

    await waitFor(() =>
      expect(result.current.state).toEqual({ status: "failed", error }),
    );
  });

  it("runs the load again on reload", async () => {
    const load = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new ApiError(503, "service_unavailable"))
      .mockResolvedValueOnce("value");
    const { result } = renderHook(() => useLoad(load));
    await waitFor(() => expect(result.current.state.status).toBe("failed"));

    act(() => result.current.reload());

    await waitFor(() =>
      expect(result.current.state).toEqual({
        status: "loaded",
        value: "value",
      }),
    );
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("keeps the loaded value while a refresh loads again", async () => {
    const load = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce("old")
      .mockResolvedValueOnce("new");
    const { result } = renderHook(() => useLoad(load));
    await waitFor(() => expect(result.current.state.status).toBe("loaded"));

    act(() => result.current.refresh());

    expect(result.current.state).toEqual({ status: "loaded", value: "old" });
    await waitFor(() =>
      expect(result.current.state).toEqual({ status: "loaded", value: "new" }),
    );
  });

  it("hands an expired session to onUnauthenticated and stays loading", async () => {
    const onUnauthenticated = vi.fn();
    const load = () => Promise.reject(new ApiError(401, "unauthenticated"));
    const { result } = renderHook(() => useLoad(load, onUnauthenticated));

    await waitFor(() => expect(onUnauthenticated).toHaveBeenCalledOnce());
    expect(result.current.state).toEqual({ status: "loading" });
  });

  it("keeps an expired session as a failure when no handler is given", async () => {
    const error = new ApiError(401, "unauthenticated");
    const load = () => Promise.reject(error);
    const { result } = renderHook(() => useLoad(load));

    await waitFor(() =>
      expect(result.current.state).toEqual({ status: "failed", error }),
    );
  });

  it("renders nothing when a refresh loads the same data", async () => {
    const load = vi.fn(() => Promise.resolve([{ id: "a", players: [1] }]));
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useLoad(load);
    });
    await waitFor(() => expect(result.current.state.status).toBe("loaded"));
    const shown = result.current.state;
    const rendersBefore = renders;

    await act(async () => result.current.refresh());

    expect(load).toHaveBeenCalledTimes(2);
    expect(renders).toBe(rendersBefore);
    expect(result.current.state).toBe(shown);
  });

  it("keeps the unchanged parts of a refreshed value, so they keep their identity", async () => {
    const load = vi
      .fn<() => Promise<{ id: string; players: number[] }[]>>()
      .mockResolvedValueOnce([
        { id: "a", players: [1] },
        { id: "b", players: [1] },
      ])
      .mockResolvedValueOnce([
        { id: "a", players: [1] },
        { id: "b", players: [1, 2] },
      ]);
    const { result } = renderHook(() => useLoad(load));
    await waitFor(() => expect(result.current.state.status).toBe("loaded"));
    const [oldA, oldB] = loadedValue(result.current.state);

    await act(async () => result.current.refresh());

    const [newA, newB] = loadedValue(result.current.state);
    expect(newA).toBe(oldA);
    expect(newB).not.toBe(oldB);
    expect(newB.players).toEqual([1, 2]);
  });

  it("shows the latest of two refreshes, whichever answers last", async () => {
    let answerSlow: (value: string) => void = () => undefined;
    const load = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce("first")
      .mockReturnValueOnce(new Promise((resolve) => (answerSlow = resolve)))
      .mockResolvedValueOnce("latest");
    const { result } = renderHook(() => useLoad(load));
    await waitFor(() => expect(result.current.state.status).toBe("loaded"));

    await act(async () => {
      result.current.refresh();
      result.current.refresh();
    });
    await act(async () => answerSlow("stale"));

    expect(result.current.state).toEqual({ status: "loaded", value: "latest" });
  });

  describe("refreshLive (a live update)", () => {
    it("liveRefreshKeepsValueWhenServerUnreachable", async () => {
      const { result } = await loadedThenFailing(unreachable);

      await act(async () => result.current.refreshLive());

      expect(result.current.state).toEqual({
        status: "loaded",
        value: "shown",
      });
      expect(result.current.stale).toBe(true);
    });

    it("liveRefreshKeepsValueOn5xx", async () => {
      const { result } = await loadedThenFailing(serverError);

      await act(async () => result.current.refreshLive());

      expect(result.current.state).toEqual({
        status: "loaded",
        value: "shown",
      });
      expect(result.current.stale).toBe(true);
    });

    it("liveRefreshReplacesValueOn4xx", async () => {
      const { result } = await loadedThenFailing(refusal);

      await act(async () => result.current.refreshLive());

      expect(result.current.state).toEqual({
        status: "failed",
        error: refusal,
      });
      expect(result.current.stale).toBe(false);
    });

    it("liveRefreshClearsStaleOnNextLoad", async () => {
      const { result, load } = await loadedThenFailing(unreachable);
      await act(async () => result.current.refreshLive());
      load.mockResolvedValueOnce("shown");

      await act(async () => result.current.refreshLive());

      expect(result.current.state).toEqual({
        status: "loaded",
        value: "shown",
      });
      expect(result.current.stale).toBe(false);
    });

    it("liveRefreshOnFailedStateShowsError", async () => {
      const load = vi
        .fn<() => Promise<string>>()
        .mockRejectedValueOnce(refusal)
        .mockRejectedValueOnce(unreachable);
      const { result } = renderHook(() => useLoad(load));
      await waitFor(() => expect(result.current.state.status).toBe("failed"));

      await act(async () => result.current.refreshLive());

      expect(result.current.state).toEqual({
        status: "failed",
        error: unreachable,
      });
      expect(result.current.stale).toBe(false);
    });
  });

  describe("refresh (after a write)", () => {
    it("refreshShowsErrorWhenServerUnreachable", async () => {
      const { result } = await loadedThenFailing(unreachable);

      await act(async () => result.current.refresh());

      expect(result.current.state).toEqual({
        status: "failed",
        error: unreachable,
      });
      expect(result.current.stale).toBe(false);
    });

    it("refreshShowsErrorOn5xx", async () => {
      const { result } = await loadedThenFailing(serverError);

      await act(async () => result.current.refresh());

      expect(result.current.state).toEqual({
        status: "failed",
        error: serverError,
      });
    });

    it("refreshReplacesValueOn4xx", async () => {
      const { result } = await loadedThenFailing(refusal);

      await act(async () => result.current.refresh());

      expect(result.current.state).toEqual({
        status: "failed",
        error: refusal,
      });
    });
  });
});

const unreachable = new ApiError(0, "service_unavailable");
const serverError = new ApiError(503, "service_unavailable");
const refusal = new ApiError(404, "lobby_not_found");

/** A hook that has loaded "shown" and whose next load fails with `error`. */
async function loadedThenFailing(error: ApiError) {
  const load = vi
    .fn<() => Promise<string>>()
    .mockResolvedValueOnce("shown")
    .mockRejectedValueOnce(error);
  const view = renderHook(() => useLoad(load));
  await waitFor(() => expect(view.result.current.state.status).toBe("loaded"));
  return { ...view, load };
}

function loadedValue<T>(state: LoadState<T>): T {
  if (state.status !== "loaded") throw new Error("not loaded");
  return state.value;
}
