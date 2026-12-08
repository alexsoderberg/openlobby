import { describe, expect, it } from "vitest";
import { cssRules, declarations } from "../test/cssTokens";

// The Top bar's one nav and the header "+" change place at 760px (ADR 0028 sections 3 and 16.12).
const WIDE = "@media (min-width: 47.5rem)";

const bodyOf = (selector: string, scope?: string) =>
  cssRules
    .filter(
      (rule) =>
        rule.selector === selector &&
        (scope ? rule.scopes.includes(scope) : rule.scopes.length === 0),
    )
    .map((rule) => rule.body)
    .join(" ");

describe("Top bar", () => {
  // ADR 0028 Amendment 2026-12-06 item 4: surface at every width, text-colour content, a rule edge to the ground.
  it("is the surface colour role with text-colour content and a rule edge, at every width", () => {
    const bar = bodyOf(".top-bar");
    expect(bar).toMatch(/background:\s*var\(--color-surface\)/);
    expect(bar).toMatch(/(^|[;\s])color:\s*var\(--color-text\)/);
    expect(bar).toMatch(/border-bottom:\s*1px solid var\(--color-rule\)/);
    expect(bodyOf(".top-bar", WIDE)).not.toMatch(/background/);
  });

  it("draws the active Top bar tab in the text colour over a 3px signal underline from 760px", () => {
    expect(bodyOf(".tab", WIDE)).toMatch(/color:\s*var\(--color-text\)/);
    expect(bodyOf('.tab[aria-current="page"]', WIDE)).toMatch(
      /color:\s*var\(--color-text\)/,
    );
    const underline = bodyOf(".tab-bar__indicator", WIDE);
    expect(underline).toMatch(/height:\s*var\(--width-rule-heavy\)/);
    expect(underline).not.toMatch(/background/);
    expect(bodyOf(".tab-bar__indicator")).toMatch(
      /background:\s*var\(--color-signal\)/,
    );
    expect(declarations.get("--width-rule-heavy")).toBe("3px");
  });

  it("edges my avatar, a control, with the control line", () => {
    expect(bodyOf(".top-bar__user > .initials-icon")).toMatch(
      /border:\s*1px solid var\(--color-control-line\)/,
    );
  });

  it("hides the header plus on phones and shows it from 760px", () => {
    expect(bodyOf(".plus-button--header")).toMatch(/display:\s*none/);
    expect(bodyOf(".plus-button--header", WIDE)).toMatch(
      /display:\s*inline-grid/,
    );
  });

  it("fixes the nav to the bottom on phones and puts it back in the bar from 760px", () => {
    const phone = bodyOf(".tab-bar");
    expect(phone).toMatch(/position:\s*fixed/);
    expect(phone).toMatch(/bottom:\s*0/);
    const wide = bodyOf(".tab-bar", WIDE);
    expect(wide).toMatch(/position:\s*relative/);
    expect(wide).toMatch(/inset:\s*auto/);
    expect(wide).toMatch(/z-index:\s*auto/);
  });

  it("keeps the phone Top bar free of a stacking context, so the fixed Tab bar stays above the page and takes taps", () => {
    expect(bodyOf(".top-bar")).not.toMatch(
      /view-transition-name|z-index|position:\s*sticky/,
    );
    expect(bodyOf(".top-bar", WIDE)).toMatch(/view-transition-name:\s*app-top/);
  });

  it("fades the floating + out and in with the page that has it alone", () => {
    expect(bodyOf(".plus-button--fab")).not.toMatch(/view-transition-class/);
    expect(bodyOf("::view-transition-old(app-plus):only-child")).toMatch(
      /animation:\s*page-out var\(--duration-page-out\)/,
    );
    expect(bodyOf("::view-transition-new(app-plus):only-child")).toMatch(
      /animation:\s*fade-in var\(--duration-page\)/,
    );
  });

  it("names the Tab bar and the tab indicator for the page transition, and moves the indicator and the tabs together", () => {
    expect(bodyOf(".tab-bar")).toMatch(/view-transition-name:\s*app-tabs/);
    expect(bodyOf(".tab-bar__indicator")).toMatch(
      /view-transition-name:\s*tab-indicator/,
    );
    expect(bodyOf(".tab-bar__indicator")).toMatch(
      /view-transition-class:\s*tab-move/,
    );
    expect(bodyOf(".tab")).toMatch(/view-transition-class:\s*tab-move/);
  });

  it("lets taps through the tab indicator to the tab", () => {
    expect(bodyOf(".tab-bar__indicator")).toMatch(/pointer-events:\s*none/);
  });

  it("reserves the active tab's weight in every label with a hidden copy that screen readers skip", () => {
    const copy = bodyOf(".tab__label::after");
    expect(copy).toMatch(/content:\s*attr\(data-label\)\s*\/\s*""/);
    expect(copy).toMatch(/visibility:\s*hidden/);
    expect(copy).toMatch(/height:\s*0/);
    const weight = "font-weight: var(--font-weight-tab-active)";
    expect(copy).toContain(weight);
    expect(bodyOf('.tab[aria-current="page"]', WIDE)).toContain(weight);
    expect(Number(declarations.get("--font-weight-tab-active"))).toBe(700);
  });

  // The Wordmark reads the same wherever Brand is used: the uppercase sits on .brand, not on each place.
  it("uppercases the Wordmark on its own class, in every place", () => {
    expect(bodyOf(".brand")).toMatch(/text-transform:\s*uppercase/);
    expect(
      cssRules.filter(
        ({ selector, body }) =>
          selector !== ".brand" &&
          selector.includes(".brand") &&
          /text-transform/.test(body),
      ),
    ).toEqual([]);
  });

  // ADR 0028 Amendment 2026-12-08: the mark is the O at cap height on the baseline, in signal; the letters are text colour.
  it("draws the Wordmark mark at cap height on the baseline in signal, and its letters in the text colour", () => {
    const mark = bodyOf(".brand__mark");
    expect(mark).toMatch(
      /width:\s*0\.72em;\s*height:\s*0\.72em;\s*width:\s*1\.04cap;\s*height:\s*1\.04cap;/,
    );
    expect(mark).toMatch(/vertical-align:\s*baseline/);
    expect(mark).toMatch(/(^|[;\s])fill:\s*var\(--color-signal\)/);
    expect(mark).toMatch(/(^|[;\s])stroke:\s*var\(--color-signal\)/);
    expect(bodyOf(".brand")).toMatch(/(^|[;\s])color:\s*var\(--color-text\)/);
    expect(
      cssRules.filter(
        ({ selector, body }) =>
          /\.brand(?!__mark)/.test(selector) && /--color-signal/.test(body),
      ),
    ).toEqual([]);
  });
});
