import { describe, expect, it } from "vitest";
import { cssRules, token } from "../test/cssTokens";

const chipRule = (scopes: string[]) =>
  cssRules.find(
    (rule) =>
      rule.selector === ".game-chip" && rule.scopes.join() === scopes.join(),
  );

// jsdom does no layout, so this reads the Game chip rules of REQ-0021 Amendment 2026-11-17 from the stylesheet.
describe("Game chip", () => {
  it("has no min size of its own, so it stays a small inline item under a mouse", () => {
    expect(chipRule([])?.body).not.toMatch(/min-(width|height)/);
  });

  it("grows to the 44px tap size on a coarse pointer", () => {
    const coarse = chipRule(["@media (pointer: coarse)"])?.body;
    expect(coarse).toMatch(/min-width:\s*var\(--size-tap\);/);
    expect(coarse).toMatch(/min-height:\s*var\(--size-tap\);/);
    expect(token("--size-tap")).toBe("2.75rem");
  });
});
