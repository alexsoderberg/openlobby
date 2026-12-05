import { describe, expect, it } from "vitest";
import { PAGE_FADING, PAGE_SCROLLED } from "../app/navigation";
import { cssRules } from "../test/cssTokens";

const PHONE = "@media (width < 47.5rem)";

const bodyOf = (selector: string, scope?: string) =>
  cssRules
    .filter(
      (rule) =>
        rule.selector === selector &&
        (scope ? rule.scopes.includes(scope) : rule.scopes.length === 0),
    )
    .map((rule) => rule.body)
    .join(" ");

describe("page change", () => {
  it("fades the old page out where it stands before a new page from a scrolled one", () => {
    expect(bodyOf(`:root[${PAGE_FADING}] .shell__main`)).toMatch(
      /animation:\s*page-out var\(--duration-page-out\) var\(--ease-out\) both/,
    );
  });

  it("covers the phone Top bar with a fading ground layer, so its nav, the Tab bar, stays", () => {
    const bar = bodyOf(`:root[${PAGE_FADING}] .top-bar`, PHONE);
    expect(bar).toMatch(/position:\s*relative/);
    expect(bar).not.toMatch(/opacity|animation|z-index/);
    const layer = bodyOf(`:root[${PAGE_FADING}] .top-bar::before`, PHONE);
    expect(layer).toMatch(/background:\s*var\(--color-ground\)/);
    expect(layer).toMatch(/pointer-events:\s*none/);
    expect(layer).toMatch(
      /animation:\s*fade-in var\(--duration-page-out\) var\(--ease-out\) both/,
    );
  });

  it("hides the old page, without motion, after a page change that moved the scroll", () => {
    const body = bodyOf(
      `:root[${PAGE_SCROLLED}]::view-transition-old(app-main)`,
    );
    expect(body).toMatch(/opacity:\s*0/);
    expect(body).toMatch(/animation:\s*none/);
  });

  it("crossfades the root, so the phone Top bar fades in, after a page change that moved the scroll", () => {
    expect(
      bodyOf(`:root[${PAGE_SCROLLED}]::view-transition-old(root)`),
    ).toMatch(/animation:\s*page-out var\(--duration-page-out\)/);
    expect(
      bodyOf(`:root[${PAGE_SCROLLED}]::view-transition-new(root)`),
    ).toMatch(
      /animation:\s*fade-in var\(--duration-page\) var\(--ease-out\) var\(--delay-page-in\)/,
    );
  });

  it("keeps the toast region still, out of the root crossfade", () => {
    const body = bodyOf("[data-sonner-toaster][data-x-position]");
    expect(body).toMatch(/view-transition-name:\s*app-toaster/);
    expect(body).toMatch(/view-transition-class:\s*still/);
  });
});
