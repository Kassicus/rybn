// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

/**
 * "Just one group" begins with no group picked, which the stored shape cannot hold: an empty restriction reads back
 * as no restriction. These render the real dialog with the real selector, and mock the actions, the router and the
 * signed-in user.
 */

const ITEM_ID = "5a1c9e2b-3d4f-4a6b-8c7d-9e0f1a2b3c4d";
const GROUP_ID = "7b2d0c4e-5f6a-4b8c-9d0e-1f2a3b4c5d6e";
const OTHER_GROUP_ID = "0c9b8a7d-6e5f-4d3c-a2b1-0f9e8d7c6b5a";
const ALL = ["family", "friends", "work", "custom"];

const updateWishlistItem = vi.fn();
vi.mock("@/lib/actions/wishlist", () => ({
  updateWishlistItem: (id: string, data: unknown) => updateWishlistItem(id, data),
  deleteWishlistItem: vi.fn(),
}));
vi.mock("@/lib/actions/groups", () => ({
  getMyGroups: () =>
    Promise.resolve({
      data: [
        { id: GROUP_ID, name: "Book club", group_type: "friends" },
        { id: OTHER_GROUP_ID, name: "Climbing gym", group_type: "custom" },
      ],
    }),
}));
// No occasions to choose from, so a save is never asked about: ./WishlistItemSettings.occasions.test.tsx has the tests
// of that.
vi.mock("@/lib/actions/item-occasions", () => ({
  getTagChoices: () => Promise.resolve({ data: [] }),
  getTagsForItems: () => Promise.resolve({ data: {} }),
  tagItemForMyOccasion: vi.fn(),
  tagItemForGroupDate: vi.fn(),
  untagItem: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: null }) }));
// The image picker reaches the storage client, which cannot load in jsdom; no user is signed in here anyway.
vi.mock("@/components/ui/image-input", () => ({ ImageInput: () => null }));

const { WishlistItemSettings } = await import("./WishlistItemSettings");

const radio = (name: string) => screen.getByRole("radio", { name: new RegExp(`^${name}`) }) as HTMLInputElement;

/** The list of groups is a Radix select; its options are also in a plain select it keeps for the browser to fill. */
const pickGroup = async (id: string) => {
  await waitFor(() => expect(document.querySelector(`select option[value="${id}"]`)).not.toBeNull());
  fireEvent.change(document.querySelector("select") as HTMLSelectElement, { target: { value: id } });
};

function openEditor(privacy: { visibleToGroupTypes: string[]; restrictToGroup: string | null }) {
  render(
    <WishlistItemSettings
      itemId={ITEM_ID}
      itemTitle="Water bottle"
      item={{ title: "Water bottle", priority: "medium", privacy_settings: privacy } as never}
    />
  );
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  fireEvent.click(screen.getByRole("button", { name: "Edit Item" }));
}

const saveButton = () => fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));

const saved = async () => {
  await waitFor(() => expect(updateWishlistItem).toHaveBeenCalled());
  return updateWishlistItem.mock.calls[0][1] as { restrict_to_group: unknown; visible_to_group_types: unknown };
};

beforeEach(() => {
  vi.clearAllMocks();
  updateWishlistItem.mockResolvedValue({ data: {} });
});

afterEach(cleanup);

describe("the edit dialog's choice of who can see an item", () => {
  it("stays on 'Just one group' when it is chosen, and offers the groups", () => {
    openEditor({ visibleToGroupTypes: ALL, restrictToGroup: null });
    fireEvent.click(radio("Just one group"));

    expect(radio("Just one group").checked).toBe(true);
    expect(radio("Only you").checked).toBe(false);
    expect(screen.getByRole("combobox")).toBeTruthy();
  });

  it("saves the one group that was picked", async () => {
    openEditor({ visibleToGroupTypes: ALL, restrictToGroup: null });
    fireEvent.click(radio("Just one group"));
    await pickGroup(GROUP_ID);
    saveButton();

    const sent = await saved();
    expect(sent.restrict_to_group).toBe(GROUP_ID);
    expect(sent.visible_to_group_types).toEqual([]);
  });

  it("does not save while no group is picked, says to pick one, and saves once one is", async () => {
    openEditor({ visibleToGroupTypes: ALL, restrictToGroup: null });
    fireEvent.click(radio("Just one group"));
    saveButton();

    expect(await screen.findByText("Choose a group, or pick another option.")).toBeTruthy();
    expect(updateWishlistItem).not.toHaveBeenCalled();

    await pickGroup(GROUP_ID);
    expect(screen.queryByText("Choose a group, or pick another option.")).toBeNull();
    saveButton();

    expect((await saved()).restrict_to_group).toBe(GROUP_ID);
  });

  it("opens on the group an item is already limited to, and saves another one", async () => {
    openEditor({ visibleToGroupTypes: [], restrictToGroup: GROUP_ID });
    expect(radio("Just one group").checked).toBe(true);

    await pickGroup(OTHER_GROUP_ID);
    saveButton();

    expect((await saved()).restrict_to_group).toBe(OTHER_GROUP_ID);
  });

  it("leaves an item limited to one group as it is when only the title is edited", async () => {
    openEditor({ visibleToGroupTypes: [], restrictToGroup: GROUP_ID });
    fireEvent.change(screen.getByDisplayValue("Water bottle"), { target: { value: "Steel water bottle" } });
    saveButton();

    const sent = await saved();
    expect(sent.restrict_to_group).toBe(GROUP_ID);
    expect(sent.visible_to_group_types).toEqual([]);
  });

  it("leaves an older item's group kinds as they are when only the title is edited", async () => {
    openEditor({ visibleToGroupTypes: ["family", "friends"], restrictToGroup: null });
    fireEvent.change(screen.getByDisplayValue("Water bottle"), { target: { value: "Steel water bottle" } });
    saveButton();

    const sent = await saved();
    expect(sent.restrict_to_group).toBeNull();
    expect(sent.visible_to_group_types).toEqual(["family", "friends"]);
  });
});
