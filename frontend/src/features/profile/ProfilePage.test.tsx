import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { ApiProvider } from "../../api";
import { en } from "../../i18n/messages/en";
import { fakeApiClient, testUser } from "../../test/fakeApiClient";
import { GAMES_PATH } from "../games";
import { ProfilePage } from "./ProfilePage";

const renderWithApi = (page: ReactElement) =>
  render(<ApiProvider client={fakeApiClient()}>{page}</ApiProvider>);

const headings = () =>
  screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);

describe("ProfilePage", () => {
  it("shows the Account section with the name and no System admin section to a member", () => {
    renderWithApi(
      <ProfilePage
        user={testUser}
        onLogout={vi.fn()}
        onUnauthenticated={vi.fn()}
      />,
    );

    expect(headings()).toEqual([
      en.profileAccountHeading,
      en.preferredGameRoles.heading,
      en.goals.heading,
    ]);
    expect(screen.getByText(testUser.displayName)).toBeTruthy();
    expect(screen.queryByRole("link", { name: en.gameListLink })).toBeNull();
  });

  it("shows the Install help as two text lines in the Account section, with no button or link (REQ-0031)", () => {
    renderWithApi(
      <ProfilePage
        user={testUser}
        onLogout={vi.fn()}
        onUnauthenticated={vi.fn()}
      />,
    );

    const account = within(
      screen
        .getByRole("heading", { name: en.profileAccountHeading })
        .closest("section")!,
    );
    expect(account.getByText(en.installHelpIphone)).toBeTruthy();
    expect(account.getByText(en.installHelpAndroid)).toBeTruthy();
    expect(account.queryByRole("button")).toBeNull();
    expect(account.queryByRole("link")).toBeNull();
  });

  it.each([
    [true, "picture"],
    [false, "initials"],
  ])(
    "shows my Avatar in the Account section from /api/auth/me (hasAvatar %s: %s)",
    (hasAvatar, shows) => {
      renderWithApi(
        <ProfilePage
          user={{ ...testUser, hasAvatar }}
          onLogout={vi.fn()}
          onUnauthenticated={vi.fn()}
        />,
      );

      const account = screen
        .getByRole("heading", { name: en.profileAccountHeading })
        .closest("section")!;
      const avatar = account.querySelector(".initials-icon")!;
      expect(avatar.getAttribute("data-shows")).toBe(shows);
      expect(avatar.getAttribute("aria-hidden")).toBe("true");
      expect(avatar.querySelector("img")?.getAttribute("src")).toBe(
        hasAvatar ? `/api/users/${testUser.userId}/avatar` : undefined,
      );
      expect(screen.getAllByText(testUser.displayName)).toHaveLength(1);
    },
  );

  it("gives a system admin the System admin section with a Game list row, and keeps Log out last", () => {
    const { container } = renderWithApi(
      <ProfilePage
        user={{ ...testUser, isSystemAdmin: true }}
        onLogout={vi.fn()}
        onUnauthenticated={vi.fn()}
      />,
    );

    expect(headings()).toEqual([
      en.profileAccountHeading,
      en.preferredGameRoles.heading,
      en.goals.heading,
      en.profileSystemAdminHeading,
    ]);
    const row = screen.getByRole("link", { name: en.gameListLink });
    expect(row.getAttribute("href")).toBe(GAMES_PATH);
    const focusable = container.querySelectorAll("a, button");
    expect(focusable[focusable.length - 1].textContent).toBe(en.logOut);
  });

  it("shows a failed logout next to the button and retries it", () => {
    const onLogout = vi.fn();
    renderWithApi(
      <ProfilePage
        user={testUser}
        logoutError="service_unavailable"
        onLogout={onLogout}
        onUnauthenticated={vi.fn()}
      />,
    );

    expect(screen.getByRole("alert").textContent).toBe(
      en.errors.service_unavailable,
    );
    fireEvent.click(screen.getByRole("button", { name: en.tryAgain }));
    fireEvent.click(screen.getByRole("button", { name: en.logOut }));
    expect(onLogout).toHaveBeenCalledTimes(2);
  });
});
