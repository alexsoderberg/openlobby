import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { beginPageLoads, pageLoadsSettled } from "../hooks";

const NAVIGATE_EVENT = "app:navigate";
const API_PREFIX = "/api/";
/**
 * How long a transition holds the old page for the new page's data before animating anyway. Short, since the
 * screen is frozen meanwhile and a longer hold reads as lag after the tap; a slower page fills in as it fades in.
 */
const PAGE_LOAD_WAIT_MS = 150;
/**
 * Set on the root after a page change that moved the scroll, until the next one: a new page from a scrolled one,
 * or back and forward. global.css then hides the old page and crossfades the root, so the phone Top bar, which
 * the scroll brought back, fades in. A transition that starts while another runs skips the old one and sets this
 * again for itself.
 */
export const PAGE_SCROLLED = "data-page-scrolled";
/** Set on the root while the old page fades out where it stands, before a new page from a scrolled one. */
export const PAGE_FADING = "data-page-fading";
/** The element whose fade (global.css) marks when the old page is invisible. */
const FADING_PAGE = ".shell__main";

function motionAllowed() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return !reduced && !!document.startViewTransition;
}

/**
 * Fades the old page out (global.css) and resolves once the fade has ended, or was cancelled by a newer change.
 * getAnimations computes the new style first, so the fade exists; a fade already running is awaited, not restarted.
 */
async function fadeOutPage() {
  document.documentElement.setAttribute(PAGE_FADING, "");
  const fades = document.querySelector(FADING_PAGE)?.getAnimations() ?? [];
  await Promise.allSettled(fades.map((fade) => fade.finished));
}

/**
 * Runs a screen update inside a view transition, or plainly when the browser or the user opts out of motion.
 * The transition waits for the new page's first load, so it animates to the loaded page instead of a loading one.
 */
function withTransition(update: () => void, scrollBefore: number) {
  if (!motionAllowed()) return update();
  document.startViewTransition(async () => {
    beginPageLoads();
    update();
    await pageLoadsSettled(PAGE_LOAD_WAIT_MS);
    document.documentElement.toggleAttribute(
      PAGE_SCROLLED,
      window.scrollY !== scrollBefore,
    );
  });
}

/** Moves to another page of the app without a page load. */
export function navigate(path: string) {
  if (path === window.location.pathname + window.location.search) return;
  window.history.pushState(null, "", path);
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}

function isAppLink(anchor: HTMLAnchorElement) {
  const href = anchor.getAttribute("href") ?? "";
  return (
    href.startsWith("/") &&
    !href.startsWith("//") &&
    !href.startsWith("/\\") &&
    !href.startsWith(API_PREFIX) &&
    !anchor.getAttribute("target") &&
    !anchor.hasAttribute("download")
  );
}

function isPlainClick(event: MouseEvent) {
  return (
    event.button === 0 &&
    !event.defaultPrevented &&
    !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
  );
}

/** The current address path. Link clicks, `navigate` and back/forward change it, each through a view transition. */
export function usePathname() {
  const [current, setPathname] = useState(() => window.location.pathname);
  const pathname = useRef(current);

  useEffect(() => {
    // The scroll of the page being left: on back and forward the browser may restore the new scroll before
    // popstate, but the scroll event that reports it comes later, at the next frame.
    let pageScroll = window.scrollY;
    const onScroll = () => (pageScroll = window.scrollY);
    let latestChange = 0;
    const sync = async (event: Event) => {
      if (window.location.pathname === pathname.current) return;
      pathname.current = window.location.pathname;
      const change = ++latestChange;
      // Back and forward keep the scroll the browser restores; a new page starts at the top.
      const newPage = event.type === NAVIGATE_EVENT;
      // Live for a new page: a tap right after a momentum scroll can come before the scroll event.
      const scrollBefore = newPage ? window.scrollY : pageScroll;
      // Observed on iOS: Safari misplaces the old page when the scroll moves inside a view transition, so the
      // scroll happens before it, while the faded page cannot be seen. A newer change during the fade replaces it.
      if (newPage && window.scrollY > 0 && motionAllowed()) {
        await fadeOutPage();
        if (change !== latestChange) return;
        window.scrollTo(0, 0);
      }
      withTransition(() => {
        document.documentElement.removeAttribute(PAGE_FADING);
        flushSync(() => setPathname(pathname.current));
        if (newPage) window.scrollTo(0, 0);
      }, scrollBefore);
    };
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element).closest("a");
      if (!anchor || !isPlainClick(event) || !isAppLink(anchor)) return;
      event.preventDefault();
      navigate(anchor.getAttribute("href") as string);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("popstate", sync);
    window.addEventListener(NAVIGATE_EVENT, sync);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("popstate", sync);
      window.removeEventListener(NAVIGATE_EVENT, sync);
      document.removeEventListener("click", onClick);
    };
  }, []);

  return current;
}
