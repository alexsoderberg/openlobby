import { useEffect, type RefObject } from "react";

// Read by the .create-popover rules in styles/global.css.
const TOP = "--visual-viewport-top";
const BOTTOM = "--visual-viewport-bottom";

/**
 * Writes the visible part of the window to CSS custom properties on the element, so a fixed layer can stay above
 * the on-screen keyboard. iOS Safari, and Chrome on Android from version 108, do not resize the layout viewport
 * for the keyboard, only the visual viewport, so `bottom: 0` stays under it. When the keyboard opens, the focused
 * field inside the element is scrolled back into view. It runs as long as the element is mounted, also while it
 * is hidden, so a frame that closes with the keyboard open does not jump, and the next opening is measured from
 * the current place.
 */
export function useVisualViewport(
  ref: RefObject<HTMLElement | null>,
  viewport: VisualViewport | null | undefined = window.visualViewport,
) {
  useEffect(() => {
    const element = ref.current;
    if (!viewport || !element) return undefined;
    const place = () => {
      element.style.setProperty(TOP, `${viewport.offsetTop}px`);
      element.style.setProperty(
        BOTTOM,
        `${viewport.offsetTop + viewport.height}px`,
      );
    };
    const resize = () => {
      place();
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && element.contains(focused)) {
        focused.scrollIntoView({ block: "nearest" });
      }
    };
    place();
    viewport.addEventListener("resize", resize);
    viewport.addEventListener("scroll", place);
    return () => {
      viewport.removeEventListener("resize", resize);
      viewport.removeEventListener("scroll", place);
    };
  }, [ref, viewport]);
}
