// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { taggableOccasions } from "@/lib/occasions/taggable";
import { IDS, SAM, world } from "@/lib/mobile/test-shopping";

/**
 * "For an occasion" in the edit dialog: the editor opens on the item's own tags, a save writes the ticks that changed
 * after the item itself, and saving an item that would be tagged for nothing is asked about first. These render the
 * real dialog with the real picker and question, and mock the actions, the router and the signed-in user. The choices
 * are what the test world offers Sam: his own birthday (no row yet) and Christmas 2026 (a date of Rivera Family).
 */

const ITEM_ID = "5a1c9e2b-3d4f-4a6b-8c7d-9e0f1a2b3c4d";
/** A tag for a date that is no longer among the choices: it has passed. */
const LAST_CHRISTMAS = "0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b";
const CHOICES = taggableOccasions(world().upcoming, SAM);

const updateWishlistItem = vi.fn();
vi.mock("@/lib/actions/wishlist", () => ({
  updateWishlistItem: (id: string, data: unknown) => updateWishlistItem(id, data),
  deleteWishlistItem: vi.fn(),
}));
const getTagChoices = vi.fn();
const getTagsForItems = vi.fn();
const tagItemForMyOccasion = vi.fn();
const tagItemForGroupDate = vi.fn();
const untagItem = vi.fn();
vi.mock("@/lib/actions/item-occasions", () => ({
  getTagChoices: () => getTagChoices(),
  getTagsForItems: (itemIds: string[]) => getTagsForItems(itemIds),
  tagItemForMyOccasion: (itemId: string, kind: string) => tagItemForMyOccasion(itemId, kind),
  tagItemForGroupDate: (itemId: string, occasionId: string) => tagItemForGroupDate(itemId, occasionId),
  untagItem: (itemId: string, occasionId: string) => untagItem(itemId, occasionId),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: null }) }));
vi.mock("@/components/ui/image-input", () => ({ ImageInput: () => null }));
vi.mock("@/components/wishlist/WishlistPrivacySelector", () => ({ WishlistPrivacySelector: () => null }));

const { WishlistItemSettings } = await import("./WishlistItemSettings");

const item = {
  title: "Personalized name mug",
  priority: "medium" as const,
  privacy_settings: { visibleToGroupTypes: ["family" as const], restrictToGroup: null },
};

const box = (name: RegExp) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
const birthday = () => box(/^Sam Rivera's Birthday/);
const christmas = () => box(/^Christmas 2026/);
const question = () => screen.queryByRole("alertdialog", { name: "No occasion picked" });
const saveButton = () => screen.queryByRole("button", { name: "Save Changes" });
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
const boxesShown = () => screen.findByRole("checkbox", { name: /^Christmas 2026/ });

/** The item is tagged for these occasions, as the database has it. */
const taggedFor = (...occasionIds: string[]) =>
  getTagsForItems.mockResolvedValue({ data: occasionIds.length > 0 ? { [ITEM_ID]: occasionIds } : {} });

/** The dialog, opened on its editor, once the boxes have come. */
const openEditor = async () => {
  render(<WishlistItemSettings itemId={ITEM_ID} itemTitle={item.title} item={item} />);
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  fireEvent.click(screen.getByRole("button", { name: "Edit Item" }));
  await boxesShown();
};

beforeEach(() => {
  vi.clearAllMocks();
  updateWishlistItem.mockResolvedValue({ data: {} });
  getTagChoices.mockResolvedValue({ data: CHOICES });
  taggedFor();
  tagItemForMyOccasion.mockResolvedValue({ data: { occasionId: "b1" } });
  tagItemForGroupDate.mockResolvedValue({ data: { occasionId: IDS.xmas } });
  untagItem.mockResolvedValue({ ok: true });
});

afterEach(cleanup);

describe("the edit dialog's occasions", () => {
  it("reads nothing until the editor is opened", () => {
    render(<WishlistItemSettings itemId={ITEM_ID} itemTitle={item.title} item={item} />);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));

    expect(getTagChoices).not.toHaveBeenCalled();
    expect(getTagsForItems).not.toHaveBeenCalled();
  });

  it("opens with the choices the item is tagged for ticked", async () => {
    taggedFor(IDS.xmas);
    await openEditor();

    expect(getTagsForItems).toHaveBeenCalledWith([ITEM_ID]);
    expect(christmas().checked).toBe(true);
    expect(birthday().checked).toBe(false);
  });

  it("writes no tag when the ticks were not touched", async () => {
    taggedFor(IDS.xmas);
    await openEditor();
    save();

    await waitFor(() => expect(saveButton()).toBeNull());
    expect(updateWishlistItem).toHaveBeenCalledTimes(1);
    expect(tagItemForMyOccasion).not.toHaveBeenCalled();
    expect(tagItemForGroupDate).not.toHaveBeenCalled();
    expect(untagItem).not.toHaveBeenCalled();
    expect(question()).toBeNull();
  });

  it("tags the item for a newly ticked occasion and untags an unticked one, after the item itself is saved", async () => {
    taggedFor(IDS.xmas);
    await openEditor();
    fireEvent.click(birthday());
    fireEvent.click(christmas());
    save();

    await waitFor(() => expect(saveButton()).toBeNull());
    expect(tagItemForMyOccasion.mock.calls).toEqual([[ITEM_ID, "birthday"]]);
    expect(untagItem.mock.calls).toEqual([[ITEM_ID, IDS.xmas]]);
    expect(tagItemForGroupDate).not.toHaveBeenCalled();
    const saved = updateWishlistItem.mock.invocationCallOrder[0];
    expect(saved).toBeLessThan(tagItemForMyOccasion.mock.invocationCallOrder[0]);
    expect(saved).toBeLessThan(untagItem.mock.invocationCallOrder[0]);
  });

  it("writes no tag when the item could not be saved", async () => {
    updateWishlistItem.mockResolvedValue({ error: "Could not save" });
    await openEditor();
    fireEvent.click(christmas());
    save();

    expect(await screen.findByText("Could not save")).toBeTruthy();
    expect(tagItemForGroupDate).not.toHaveBeenCalled();
  });

  it("reads the item's tags afresh each time the editor is opened, showing nothing of the time before", async () => {
    await openEditor();
    fireEvent.click(birthday());
    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    taggedFor(IDS.xmas);
    fireEvent.click(screen.getByRole("button", { name: "Edit Item" }));
    // Until the fresh reading comes there are no boxes, so none of the earlier ticks can be saved.
    expect(screen.queryByRole("checkbox")).toBeNull();
    await boxesShown();

    expect(getTagChoices).toHaveBeenCalledTimes(2);
    expect(christmas().checked).toBe(true);
    expect(birthday().checked).toBe(false);
  });
});

describe("saving an edited item that would be tagged for nothing", () => {
  it("asks first, and saves nothing meanwhile", async () => {
    await openEditor();
    save();

    await waitFor(() => expect(question()).not.toBeNull());
    expect(updateWishlistItem).not.toHaveBeenCalled();
  });

  it("saves it on 'Save anyway'", async () => {
    await openEditor();
    save();
    await waitFor(() => expect(question()).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Save anyway" }));

    await waitFor(() => expect(saveButton()).toBeNull());
    expect(updateWishlistItem).toHaveBeenCalledTimes(1);
    expect(tagItemForMyOccasion).not.toHaveBeenCalled();
    expect(tagItemForGroupDate).not.toHaveBeenCalled();
    expect(question()).toBeNull();
  });

  it("asks when the item's only tag was unticked, and removes that tag on 'Save anyway'", async () => {
    taggedFor(IDS.xmas);
    await openEditor();
    fireEvent.click(christmas());
    save();
    await waitFor(() => expect(question()).not.toBeNull());
    expect(updateWishlistItem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save anyway" }));

    await waitFor(() => expect(saveButton()).toBeNull());
    expect(untagItem.mock.calls).toEqual([[ITEM_ID, IDS.xmas]]);
  });

  it("goes back to the boxes on 'Pick one', saving nothing", async () => {
    await openEditor();
    save();
    await waitFor(() => expect(question()).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Pick one" }));

    expect(question()).toBeNull();
    expect(updateWishlistItem).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(birthday());
    expect(saveButton()).not.toBeNull();
  });

  it("does not ask about an item that keeps a tag for a date that has passed, and leaves that tag alone", async () => {
    taggedFor(LAST_CHRISTMAS);
    await openEditor();
    save();

    await waitFor(() => expect(saveButton()).toBeNull());
    expect(updateWishlistItem).toHaveBeenCalledTimes(1);
    expect(untagItem).not.toHaveBeenCalled();
    expect(question()).toBeNull();
  });

  it("does not ask when there is nothing to choose from", async () => {
    getTagChoices.mockResolvedValue({ data: [] });
    render(<WishlistItemSettings itemId={ITEM_ID} itemTitle={item.title} item={item} />);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit Item" }));
    await screen.findByText(/^No dates coming up\./);
    save();

    await waitFor(() => expect(saveButton()).toBeNull());
    expect(updateWishlistItem).toHaveBeenCalledTimes(1);
    expect(question()).toBeNull();
  });

  it("does not ask, and changes no tag, when the item's tags could not be read", async () => {
    getTagsForItems.mockResolvedValue({ error: "Failed to load tags. Please try again." });
    render(<WishlistItemSettings itemId={ITEM_ID} itemTitle={item.title} item={item} />);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit Item" }));
    await screen.findByText(/^Couldn't load your dates\./);
    save();

    await waitFor(() => expect(saveButton()).toBeNull());
    expect(updateWishlistItem).toHaveBeenCalledTimes(1);
    expect(untagItem).not.toHaveBeenCalled();
    expect(question()).toBeNull();
  });
});

describe("an edit that was saved but whose tick was not", () => {
  it("says which occasion, stays open, and shows the item's tags as they now stand", async () => {
    tagItemForGroupDate.mockResolvedValue({ error: "Failed to tag this item. Please try again." });
    await openEditor();
    fireEvent.click(christmas());
    save();

    expect(
      await screen.findByText(
        "Your changes were saved, except what the item is for: Christmas 2026 could not be changed. The boxes show how it stands now."
      )
    ).toBeTruthy();
    expect(updateWishlistItem).toHaveBeenCalledTimes(1);
    expect(saveButton()).not.toBeNull();
    // Read again: the item is still tagged for nothing, so the box the person ticked is not.
    await waitFor(() => expect(getTagsForItems).toHaveBeenCalledTimes(2));
    await boxesShown();
    expect(christmas().checked).toBe(false);
  });
});
