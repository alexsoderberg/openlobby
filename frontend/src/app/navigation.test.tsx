import { useCallback } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useLoad } from "../hooks";
import { PAGE_SCROLLED, navigate, usePathname } from "./navigation";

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

  it("hides the old page only when the page change moved the scroll", async () => {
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

    Object.assign(window, { scrollY: 300 });
    fireEvent.scroll(window);
    act(() => navigate("/profile"));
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
