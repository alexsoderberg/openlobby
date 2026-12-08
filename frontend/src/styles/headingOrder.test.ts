import { describe, expect, it } from "vitest";
import { cssRules, token } from "../test/cssTokens";

/** The font sizes that the rules with exactly this selector set, at any width. */
const fontSizes = (selector: string) =>
  cssRules
    .filter((rule) => rule.selector === selector)
    .flatMap(({ body }) =>
      Array.from(body.matchAll(/font-size:\s*([^;]+);/g), ([, size]) => size),
    );

/** The rem values a size can take: a token is resolved, a clamp() or min() gives its rem bounds. */
const remValues = (size: string): number[] => {
  const resolved = size.replace(/var\((--[\w-]+)\)/g, (_, name: string) =>
    token(name),
  );
  const values = Array.from(resolved.matchAll(/([\d.]+)rem/g), ([, value]) =>
    Number(value),
  );
  if (values.length === 0) throw new Error(`No rem value in ${size}`);
  return values;
};

// REQ-0029 Amendment 2026-12-06 section D: the page heading "Home" (h1) is never smaller than "This week" (the
// running order's h2). jsdom computes no style, so this reads the rules: h1's smallest size against h2's largest.
describe("heading order on Home", () => {
  it("never sets Home smaller than This week", () => {
    const home = fontSizes("h1").flatMap(remValues);
    const thisWeek = fontSizes("h2").flatMap(remValues);
    expect(Math.min(...home)).toBeGreaterThanOrEqual(Math.max(...thisWeek));
  });

  it("gives the running order heading no size of its own", () => {
    expect(
      cssRules.filter(
        ({ selector, body }) =>
          selector.includes(".running-order__head") && /font-size/.test(body),
      ),
    ).toEqual([]);
  });
});
