import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Brand } from "./Brand";

// The master of the App icon; the Wordmark inlines its two shapes (ADR 0028 Amendment 2026-12-08 item 2).
const master = new DOMParser().parseFromString(
  readFileSync(
    join(
      import.meta.dirname,
      "../../../docs/design/app-logo/open-seat-dark.svg",
    ),
    "utf8",
  ),
  "image/svg+xml",
);

const wordmark = () => screen.getByRole("link", { name: "OpenLobby" });
const attributes = (element: Element, names: string[]) =>
  names.map((name) => element.getAttribute(name));

describe("Brand", () => {
  it("is a link to the start named OpenLobby, with its visible letters inside the name", () => {
    render(<Brand />);

    expect(wordmark().getAttribute("href")).toBe("/");
    // Voice control (WCAG 2.5.3): the letters a person sees are part of the name; CSS sets their case.
    const name = wordmark().getAttribute("aria-label")!.toLowerCase();
    expect(name).toContain(wordmark().textContent!.toLowerCase());
  });

  it("hides the mark and the letters from assistive technology", () => {
    render(<Brand />);

    const mark = wordmark().querySelector("svg")!;
    expect(attributes(mark, ["aria-hidden", "focusable"])).toEqual([
      "true",
      "false",
    ]);
    expect(wordmark().querySelector("span")!.getAttribute("aria-hidden")).toBe(
      "true",
    );
  });

  it("draws the ring and the dot of the App icon master", () => {
    render(<Brand />);

    const mark = wordmark().querySelector("svg")!;
    const ring = ["d", "stroke-width"];
    const dot = ["cx", "cy", "r"];
    expect(attributes(mark.querySelector("path")!, ring)).toEqual(
      attributes(master.querySelector("path")!, ring),
    );
    expect(attributes(mark.querySelector("circle")!, dot)).toEqual(
      attributes(master.querySelector("circle")!, dot),
    );
  });
});
