import { expect } from "vitest";

/** Checks that `container` shows a regular game logo, then `name` as text after it (REQ-0026); returns the logo. */
export function expectGameLogoBeforeName(container: Element, name: string) {
  const logo = container.querySelector('[data-slot="game-logo"]');
  expect(logo?.getAttribute("data-size")).toBe("regular");
  const text = Array.from(container.querySelectorAll("*"))
    .flatMap((element) => Array.from(element.childNodes))
    .find(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent === name,
    );
  expect(
    logo!.compareDocumentPosition(text!) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  return logo!;
}
