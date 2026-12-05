import { useCallback } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useLoad } from "../hooks";
import {
  PAGE_FADING,
  PAGE_SCROLLED,
  navigate,
  usePathname,
} from "./navigation";

function Probe() {
  const pathname = usePathname();
  return (
    <>
      <output>{pathname}</output>
      <a href="/groups">Groups</a>
      <a href="/api/auth/login">Login</a>
      <a href="/groups" target="_blank">
        Blank
      </a>
      <a href="/groups" download>
        Download
      </a>
      <a href="https://example.com/groups">External</a>
      <a href="/\evil.example">Backslash</a>
    </>
  );
}

afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(document, "startViewTransition");
  document.documentElement.removeAttribute(PAGE_SCROLLED);
  document.documentElement.removeAttribute(PAGE_FADING);
  Object.assign(window, { scrollY: 0 });
  window.history.replaceState(null, "", "/");
});

const PAGE_LOAD_WAIT_MS = 150; // the cap in navigation.ts

describe("page navigation", () => {
  it("runs the page change inside a view transition when the browser has them", () => {
    const start = vi.fn((update: () => void) => update());
    Object.assign(document, { startViewTransition: start });
    render(<Probe />);

    act(() => navigate("/profile"));

    expect(start).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toBe("/profile");
    expect(window.location.pathname).toBe("/profile");
  });

  it("crossfades the root only when the page change moved the scroll, also before the scroll event came", async () => {
    let transition: Promise<void> | undefined;
    Object.assign(document, {
      startViewTransition: (update: () => Promise<void>) => {
        transition = update();
      },
    });
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {
      Object.assign(window, { scrollY: 0 });
      fireEvent.scroll(window);
    });
    const root = document.documentElement;
    render(<Probe />);

    // A tap right after a momentum scroll: the scroll event has not come yet.
    Object.assign(window, { scrollY: 300 });
    act(() => navigate("/profile"));
    await act(async () => {}); // the fade, which has no page to wait for here
    await act(async () => transition);
    expect(root.hasAttribute(PAGE_SCROLLED)).toBe(true);

    act(() => navigate("/groups"));
    await act(async () => transition);
    expect(root.hasAttribute(PAGE_SCROLLED)).toBe(false);
    scrollTo.mockRestore();
  });

  it("hides the old page on back when the browser restored the scroll before popstate", async () => {
    let transition: Promise<void> | undefined;
    Object.assign(document, {
      startViewTransition: (update: () => Promise<void>) => {
        transition = update();
      },
    });
    render(<Probe />);
    Object.assign(window, { scrollY: 300 });
    fireEvent.scroll(window);

    Object.assign(window, { scrollY: 0 });
    act(() => {
      window.history.replaceState(null, "", "/games");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await act(async () => transition);

    expect(document.documentElement.hasAttribute(PAGE_SCROLLED)).toBe(true);
  });

  describe("from a scrolled page", () => {
    const root = document.documentElement;
    let endFade: () => void;
    function scrolledPage() {
      const fade = new Promise<void>((resolve) => (endFade = resolve));
      // jsdom has no animations: the page's fade is the one global.css starts.
      Object.defineProperty(Element.prototype, "getAnimations", {
        configurable: true,
        value(this: Element) {
          return this.matches(".shell__main") && root.hasAttribute(PAGE_FADING)
            ? [{ finished: fade }]
            : [];
        },
      });
      const steps: string[] = [];
      const start = vi.fn((update: () => void) => {
        steps.push("transition");
        update();
      });
      Object.assign(document, { startViewTransition: start });
      const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {
        steps.push(root.hasAttribute(PAGE_FADING) ? "scroll faded" : "scroll");
        Object.assign(window, { scrollY: 0 });
      });
      render(
        <>
          <main className="shell__main" />
          <Probe />
        </>,
      );
      Object.assign(window, { scrollY: 300 });
      fireEvent.scroll(window);
      return { start, scrollTo, steps };
    }
    const goBack = (path: string) =>
      act(() => {
        window.history.replaceState(null, "", path);
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
    afterEach(() => {
      Reflect.deleteProperty(Element.prototype, "getAnimations");
      vi.restoreAllMocks();
    });

    it("fades the old page out where it stands, scrolls to the top once it is invisible, then swaps", async () => {
      const { steps } = scrolledPage();

      act(() => navigate("/profile"));
      await act(async () => {});
      expect(root.hasAttribute(PAGE_FADING)).toBe(true);
      expect(steps).toEqual([]);

      await act(async () => endFade());
      expect(steps.slice(0, 2)).toEqual(["scroll faded", "transition"]);
      expect(root.hasAttribute(PAGE_FADING)).toBe(false);
      expect(screen.getByRole("status").textContent).toBe("/profile");
    });

    it("keeps only the latest page change when a second one starts during the fade", async () => {
      const { start } = scrolledPage();

      act(() => navigate("/profile"));
      act(() => navigate("/groups"));
      await act(async () => endFade());

      expect(start).toHaveBeenCalledTimes(1);
      expect(root.hasAttribute(PAGE_FADING)).toBe(false);
      expect(screen.getByRole("status").textContent).toBe("/groups");
    });

    it("drops a pending fade when back or forward comes during it", async () => {
      const { start, scrollTo } = scrolledPage();

      act(() => navigate("/profile"));
      goBack("/games");
      expect(root.hasAttribute(PAGE_FADING)).toBe(false);
      expect(screen.getByRole("status").textContent).toBe("/games");
      await act(async () => endFade());

      expect(start).toHaveBeenCalledTimes(1);
      expect(scrollTo).not.toHaveBeenCalled();
      expect(screen.getByRole("status").textContent).toBe("/games");
    });

    it("does not fade on back and forward, which keep the scroll the browser restores", () => {
      const { start, scrollTo } = scrolledPage();

      goBack("/games");

      expect(start).toHaveBeenCalledTimes(1);
      expect(scrollTo).not.toHaveBeenCalled();
      expect(root.hasAttribute(PAGE_FADING)).toBe(false);
    });

    it("changes the page and scrolls at once when the user prefers reduced motion", () => {
      const { start, steps } = scrolledPage();
      vi.spyOn(window, "matchMedia").mockReturnValue({
        matches: true,
      } as MediaQueryList);

      act(() => navigate("/profile"));

      expect(start).not.toHaveBeenCalled();
      expect(steps).toEqual(["scroll"]);
      expect(screen.getByRole("status").textContent).toBe("/profile");
    });

    it("changes the page and scrolls at once without view transitions", () => {
      const { steps } = scrolledPage();
      Reflect.deleteProperty(document, "startViewTransition");

      act(() => navigate("/profile"));

      expect(steps).toEqual(["scroll"]);
      expect(root.hasAttribute(PAGE_FADING)).toBe(false);
      expect(screen.getByRole("status").textContent).toBe("/profile");
    });
  });

  it("does not fade an unscrolled page before the page change", () => {
    const start = vi.fn((update: () => void) => update());
    Object.assign(document, { startViewTransition: start });
    render(<Probe />);

    act(() => navigate("/profile"));

    expect(start).toHaveBeenCalledTimes(1);
    expect(document.documentElement.hasAttribute(PAGE_FADING)).toBe(false);
  });

  describe("holding the transition for the new page's data", () => {
    let finish: (value: string) => void;
    const load = () => new Promise<string>((resolve) => (finish = resolve));
    function Page() {
      const { state } = useLoad(load);
      return <p>{state.status === "loaded" ? state.value : "loading"}</p>;
    }
    function Leaving() {
      useLoad(useCallback(() => new Promise<string>(() => {}), []));
      return null;
    }
    function Router() {
      const pathname = usePathname();
      if (pathname === "/slow") return <Page />;
      return pathname === "/" ? <Leaving /> : null;
    }
    function startTransitions() {
      const transitions: Promise<void>[] = [];
      Object.assign(document, {
        startViewTransition: (update: () => Promise<void>) => {
          transitions.push(update());
        },
      });
      return transitions;
    }

    it("releases only after the loaded page is on screen", async () => {
      const transitions = startTransitions();
      render(<Router />);
      let released = false;

      act(() => navigate("/slow"));
      void transitions[0].then(() => (released = true));
      await act(async () => {});
      expect(released).toBe(false);
      // Outside act, so only the hook's own commit can put the page on screen before the transition resolves.
      finish("done");
      await transitions[0];

      expect(screen.getByText("done")).toBeTruthy();
    });

    it("does not wait for a load of the page being left", async () => {
      vi.useFakeTimers();
      const transitions = startTransitions();
      render(<Router />);
      let released = false;

      act(() => navigate("/other"));
      void transitions[0].then(() => (released = true));
      await act(async () => vi.advanceTimersByTimeAsync(PAGE_LOAD_WAIT_MS - 1));

      expect(released).toBe(true);
    });
  });

  it("changes the page directly when there are no view transitions", () => {
    render(<Probe />);

    fireEvent.click(screen.getByRole("link", { name: "Groups" }));

    expect(screen.getByRole("status").textContent).toBe("/groups");
  });

  it("follows back and forward", () => {
    render(<Probe />);
    act(() => navigate("/groups"));

    act(() => {
      window.history.replaceState(null, "", "/games");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(screen.getByRole("status").textContent).toBe("/games");
  });

  it("changes the page directly when the user prefers reduced motion", () => {
    const start = vi.fn();
    Object.assign(document, { startViewTransition: start });
    const matchMedia = window.matchMedia;
    window.matchMedia = () => ({ matches: true }) as MediaQueryList;
    render(<Probe />);

    act(() => navigate("/profile"));

    window.matchMedia = matchMedia;
    expect(start).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe("/profile");
  });

  it("does not add a history entry for the page it is already on", () => {
    render(<Probe />);
    const push = vi.spyOn(window.history, "pushState");

    act(() => navigate("/"));

    expect(push).not.toHaveBeenCalled();
    push.mockRestore();
  });

  it("neither animates nor scrolls when only the query changes", () => {
    window.history.replaceState(null, "", "/groups");
    const start = vi.fn((update: () => void) => update());
    Object.assign(document, { startViewTransition: start });
    const scroll = vi.spyOn(window, "scrollTo");
    render(<Probe />);

    act(() => navigate("/groups?tab=x"));

    expect(start).not.toHaveBeenCalled();
    expect(scroll).not.toHaveBeenCalled();
    scroll.mockRestore();
  });

  describe("leaves to the browser", () => {
    function clickIsHandledByApp(
      name: string,
      init: MouseEventInit = {},
    ): boolean {
      render(<Probe />);
      const push = vi.spyOn(window.history, "pushState");
      let prevented = true;
      window.addEventListener(
        "click",
        (event) => {
          prevented = event.defaultPrevented;
          event.preventDefault(); // jsdom cannot load another document
        },
        { once: true },
      );
      fireEvent.click(screen.getByRole("link", { name }), init);
      const pushed = push.mock.calls.length > 0;
      push.mockRestore();
      return prevented && pushed;
    }

    it.each([
      ["Login", {}],
      ["Blank", {}],
      ["Download", {}],
      ["External", {}],
      ["Backslash", {}],
      ["Groups", { ctrlKey: true }],
      ["Groups", { metaKey: true }],
      ["Groups", { shiftKey: true }],
      ["Groups", { altKey: true }],
      ["Groups", { button: 1 }],
    ] as [string, MouseEventInit][])("%s %j", (name, init) => {
      expect(clickIsHandledByApp(name, init)).toBe(false);
      expect(window.location.pathname).toBe("/");
    });
  });
});
