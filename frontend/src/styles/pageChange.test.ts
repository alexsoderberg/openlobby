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
});
