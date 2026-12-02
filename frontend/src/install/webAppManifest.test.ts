import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { publicDir, solid } from "../test/cssTokens";

// The install files of ADR 0030 sections 2 and 3: a JSON file cannot read a CSS token, so this test ties them together.
const manifest = JSON.parse(
  readFileSync(join(publicDir, "manifest.webmanifest"), "utf8"),
);
const indexHtml = readFileSync(
  join(import.meta.dirname, "../../index.html"),
  "utf8",
);

describe("web app manifest", () => {
  it("names the app and opens the whole site full screen", () => {
    expect(manifest).toMatchObject({
      name: "OpenLobby",
      short_name: "OpenLobby",
      start_url: "/",
      scope: "/",
      display: "standalone",
    });
  });

  it("uses the Stage ground colour from global.css", () => {
    const ground = solid("--color-ground");
    expect(manifest.background_color).toBe(ground);
    expect(manifest.theme_color).toBe(ground);
  });

  it("is linked from index.html", () => {
    expect(indexHtml).toMatch(
      /<link\s+rel="manifest"\s+href="\/manifest\.webmanifest"\s*\/?>/,
    );
  });
});
