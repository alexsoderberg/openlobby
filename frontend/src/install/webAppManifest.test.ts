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

  it("lists the App icons of 192 and 512 px and a maskable one", () => {
    expect(manifest.icons).toEqual([
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ]);
  });
});

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const COLOUR_TYPE_RGB = 2;

/** The IHDR fields of a PNG: it is always the first chunk, right after the signature. */
function readPng(src: string) {
  const bytes = readFileSync(join(publicDir, src));
  return {
    signature: bytes.subarray(0, 8),
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    colourType: bytes[25],
  };
}

// A missing file would be served as index.html with status 200 by try_files, so the files are checked here (ADR 0030 section 3).
describe("App icon files", () => {
  const touchIcon = { src: "/icons/apple-touch-icon.png", sizes: "180x180" };
  const icons: { src: string; sizes: string; purpose?: string }[] = [
    ...manifest.icons,
    touchIcon,
  ];

  it.each(icons)("$src is a PNG of $sizes", ({ src, sizes }) => {
    const png = readPng(src);
    expect(png.signature).toEqual(PNG_SIGNATURE);
    expect(`${png.width}x${png.height}`).toBe(sizes);
  });

  it.each(
    icons.filter((icon) => icon.purpose === "maskable" || icon === touchIcon),
  )("$src is opaque", ({ src }) => {
    expect(readPng(src).colourType).toBe(COLOUR_TYPE_RGB);
  });

  it("index.html links the touch icon and the favicon", () => {
    expect(indexHtml).toMatch(
      /<link\s+rel="apple-touch-icon"\s+href="\/icons\/apple-touch-icon\.png"\s*\/?>/,
    );
    expect(indexHtml).toMatch(
      /<link\s+rel="icon"\s+type="image\/png"\s+sizes="192x192"\s+href="\/icons\/icon-192\.png"\s*\/?>/,
    );
  });
});
