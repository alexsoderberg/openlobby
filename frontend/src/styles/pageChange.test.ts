import { describe, expect, it } from "vitest";
import { PAGE_SCROLLED } from "../app/navigation";
import { cssRules } from "../test/cssTokens";

const bodyOf = (selector: string) =>
  cssRules
    .filter((rule) => rule.selector === selector && rule.scopes.length === 0)
    .map((rule) => rule.body)
    .join(" ");

describe("page change", () => {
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
