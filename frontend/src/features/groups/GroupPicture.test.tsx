import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  ApiError,
  ApiProvider,
  type ApiClient,
  type Group,
  type GroupOverview,
} from "../../api";
import { en } from "../../i18n/messages/en";
import { fakeApiClient, testUser } from "../../test/fakeApiClient";
import { GroupCard } from "./GroupCard";
import { GroupDetails } from "./GroupDetails";

const VERSION = "a".repeat(64);
const png = new File([new Uint8Array([0x89, 0x50])], "crew.png", {
  type: "image/png",
});

const overview: GroupOverview = {
  id: "g1",
  name: "Friday crew",
  memberCount: 1,
  members: [{ userId: "u1", displayName: "Maja Lind" }],
  nextLobby: null,
};

const group = (role: "admin" | "member", pictureVersion: string | null) =>
  ({
    id: "g1",
    name: "Friday crew",
    pictureVersion,
    members: [{ userId: testUser.userId, displayName: "Maja Lind", role }],
  }) satisfies Group;

function renderView(
  shown: Group,
  overrides: Partial<ApiClient> = {},
  onRefresh = vi.fn(),
) {
  const client = fakeApiClient(overrides);
  const view = (g: Group) => (
    <ApiProvider client={client}>
      <GroupDetails
        state={{ status: "loaded", group: g }}
        viewerId={testUser.userId}
        onRetry={vi.fn()}
        onRefresh={onRefresh}
        onUnauthenticated={vi.fn()}
      />
    </ApiProvider>
  );
  const { rerender } = render(view(shown));
  return { client, onRefresh, rerender: (g: Group) => rerender(view(g)) };
}

const swatchOf = (scope: ParentNode) => scope.querySelector(".group-swatch")!;
const settings = () =>
  screen.getByRole("region", { name: en.groupPictureHeading });
const choose = (file: File) =>
  fireEvent.change(settings().querySelector('input[type="file"]')!, {
    target: { files: [file] },
  });

describe("the group picture on the Group card", () => {
  it("replaces the colour square with a decorative picture when the group has one", () => {
    render(
      <GroupCard group={{ ...overview, pictureVersion: VERSION }} now={0} />,
    );
    const swatch = swatchOf(document);
    const image = swatch.querySelector("img")!;
    expect(image.getAttribute("src")).toBe(
      `/api/groups/g1/picture?v=${VERSION}`,
    );
    expect(image.getAttribute("alt")).toBe("");
    expect(swatch.getAttribute("aria-hidden")).toBe("true");
    // The name is read once, from the text.
    expect(screen.getByRole("link").getAttribute("aria-label")).toBeNull();
    expect(screen.getByRole("link").textContent).toContain("Friday crew");
  });

  it.each([null, undefined])(
    "shows the colour square unchanged without a picture (%s)",
    (pictureVersion) => {
      render(<GroupCard group={{ ...overview, pictureVersion }} now={0} />);
      const swatch = swatchOf(document);
      expect(swatch.children).toHaveLength(0);
      expect(swatch.className).toBe("group-swatch");
    },
  );

  it("falls back to the colour square, without error text, when the picture fails to load", () => {
    render(
      <GroupCard group={{ ...overview, pictureVersion: VERSION }} now={0} />,
    );
    fireEvent.error(swatchOf(document).querySelector("img")!);
    expect(swatchOf(document).children).toHaveLength(0);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("the group picture in the Group view", () => {
  it("shows the picture in the large square of the header", () => {
    renderView(group("member", VERSION));
    const swatch = swatchOf(screen.getByRole("banner"));
    expect(swatch.className).toContain("group-swatch--large");
    expect(swatch.querySelector("img")?.getAttribute("src")).toBe(
      `/api/groups/g1/picture?v=${VERSION}`,
    );
  });

  it("gives a member who is not a group admin no control", () => {
    renderView(group("member", VERSION));
    expect(
      screen.queryByRole("region", { name: en.groupPictureHeading }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: en.groupPictureChange }),
    ).toBeNull();
  });

  it("gives a group admin a file choice for the three types, and no Remove without a picture", () => {
    renderView(group("admin", null));
    const input =
      settings().querySelector<HTMLInputElement>('input[type="file"]')!;
    const click = vi.spyOn(input, "click");
    fireEvent.click(
      within(settings()).getByRole("button", { name: en.groupPictureChoose }),
    );
    expect(click).toHaveBeenCalled();
    expect(input.accept).toBe("image/png,image/jpeg,image/webp");
    expect(
      within(settings()).queryByRole("button", { name: en.groupPictureRemove }),
    ).toBeNull();
  });

  it("uploads the chosen file at once, says so inline and loads the group again", async () => {
    const { client, onRefresh } = renderView(group("admin", null));

    choose(png);

    expect(
      await within(settings()).findByText(en.groupPictureSaved),
    ).toBeTruthy();
    expect(client.setGroupPicture).toHaveBeenCalledWith("g1", png);
    expect(onRefresh).toHaveBeenCalledOnce();
    // Said once, in the section: no Toast (ADR 0031 point 8).
    expect(screen.getAllByText(en.groupPictureSaved)).toHaveLength(1);
  });

  it.each([
    ["invalid_image_type", 400],
    ["image_too_large", 413],
    ["not_allowed", 403],
  ])("shows %s as text and keeps the picture", async (code, status) => {
    const { onRefresh } = renderView(group("admin", VERSION), {
      setGroupPicture: () => Promise.reject(new ApiError(status, code)),
    });

    choose(png);

    expect((await within(settings()).findByRole("alert")).textContent).toBe(
      en.errors[code as keyof typeof en.errors],
    );
    expect(
      swatchOf(screen.getByRole("banner")).querySelector("img"),
    ).not.toBeNull();
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("removes the picture only after confirmation in the Confirm dialog", async () => {
    const { client, onRefresh, rerender } = renderView(group("admin", VERSION));
    // Held from before the dialog, which hides the page from the accessibility tree while it is open.
    const section = settings();

    const remove = within(section).getByRole("button", {
      name: en.groupPictureRemove,
    });
    expect(remove.dataset.variant).toBe("danger");
    fireEvent.click(remove);
    const dialog = await screen.findByRole("alertdialog", {
      name: en.groupPictureRemoveHeading("Friday crew"),
    });
    expect(client.removeGroupPicture).not.toHaveBeenCalled();
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: en.groupPictureRemoveSubmit,
      }),
    );

    const status = await within(section).findByText(en.groupPictureRemoved);
    await waitFor(() => expect(document.activeElement).toBe(status));
    expect(client.removeGroupPicture).toHaveBeenCalledWith("g1");
    expect(onRefresh).toHaveBeenCalledOnce();

    rerender(group("admin", null));
    expect(swatchOf(screen.getByRole("banner")).children).toHaveLength(0);
  });

  it("sends nothing when the admin keeps the picture", async () => {
    const { client } = renderView(group("admin", VERSION));

    fireEvent.click(
      within(settings()).getByRole("button", { name: en.groupPictureRemove }),
    );
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(
      within(dialog).getByRole("button", { name: en.groupPictureRemoveKeep }),
    );

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(client.removeGroupPicture).not.toHaveBeenCalled();
  });
});
