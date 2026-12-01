import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { cssRules } from "../test/cssTokens";
import { Avatar } from "./Avatar";

const pictureOf = (container: HTMLElement) => container.querySelector("img");
const boxOf = (container: HTMLElement) =>
  container.querySelector(".initials-icon")!;

describe("Avatar", () => {
  it("shows the person's picture as a decorative image when they have one", () => {
    const { container } = render(
      <Avatar
        person={{ userId: "u1", displayName: "Maja Lind", hasAvatar: true }}
      />,
    );

    expect(pictureOf(container)?.getAttribute("src")).toBe(
      "/api/users/u1/avatar",
    );
    expect(pictureOf(container)?.getAttribute("alt")).toBe("");
    expect(boxOf(container).getAttribute("aria-hidden")).toBe("true");
    expect(screen.queryByText("ML")).toBeNull();
  });

  it.each([false, undefined])(
    "shows the initials without a picture (%s)",
    (hasAvatar) => {
      const { container } = render(
        <Avatar
          person={{
            userId: "u1",
            displayName: "Maja Lind",
            hasAvatar: hasAvatar,
          }}
        />,
      );

      expect(pictureOf(container)).toBeNull();
      expect(screen.getByText("ML").getAttribute("aria-hidden")).toBe("true");
    },
  );

  it("falls back to the initials when the picture fails, without an error or a retry", () => {
    const { container, rerender } = render(
      <Avatar
        person={{ userId: "u1", displayName: "Maja Lind", hasAvatar: true }}
      />,
    );
    fireEvent.error(pictureOf(container)!);

    expect(pictureOf(container)).toBeNull();
    expect(screen.getByText("ML")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();

    rerender(
      <Avatar
        person={{ userId: "u1", displayName: "Maja Lind", hasAvatar: true }}
      />,
    );
    expect(pictureOf(container)).toBeNull();

    rerender(
      <Avatar
        person={{ userId: "u2", displayName: "Ola Berg", hasAvatar: true }}
      />,
    );
    expect(pictureOf(container)).not.toBeNull();
  });

  // jsdom has no layout, so the check is the shared box and the rule that makes the picture fill it.
  it("draws picture and initials in the same box", () => {
    const picture = render(
      <Avatar
        person={{ userId: "u1", displayName: "Maja Lind", hasAvatar: true }}
      />,
    );
    const initials = render(
      <Avatar person={{ userId: "u1", displayName: "Maja Lind" }} />,
    );

    expect(boxOf(picture.container).className).toBe(
      boxOf(initials.container).className,
    );
    expect(pictureOf(picture.container)?.parentElement).toBe(
      boxOf(picture.container),
    );
    const fill = cssRules.find(
      ({ selector }) => selector === ".initials-icon > img",
    )!.body;
    expect(fill).toMatch(/width:\s*100%/);
    expect(fill).toMatch(/height:\s*100%/);
    expect(
      cssRules.find(({ selector }) => selector === ".initials-icon")!.body,
    ).toMatch(/overflow:\s*hidden/);
  });

  it("does not write the name, which the caller shows beside it", () => {
    render(
      <p>
        <Avatar
          person={{ userId: "u1", displayName: "Maja Lind", hasAvatar: true }}
        />
        Maja Lind
      </p>,
    );

    expect(screen.getAllByText("Maja Lind")).toHaveLength(1);
  });
});
