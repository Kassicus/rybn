// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { taggableOccasions } from "@/lib/occasions/taggable";
import { IDS, SAM, world } from "@/lib/mobile/test-shopping";

/**
 * "For an occasion" on the add page: the occasions the person may tag an item for are offered as boxes, the new item
 * is tagged for the ticked ones once it has been added, and adding an item with none ticked is asked about first.
 * These render the real page with the real picker and question, and mock the actions, the router, the signed-in user
 * and the pieces that cannot run in jsdom. The choices are what the test world offers Sam: his own birthday (no row
 * yet) and Christmas 2026 (a date of Rivera Family).
 */

const ITEM = "d0a1b2c3-0007-4a00-8000-000000000007";
const CHOICES = taggableOccasions(world().upcoming, SAM);

const createWishlistItem = vi.fn();
vi.mock("@/lib/actions/wishlist", () => ({
  createWishlistItem: (data: unknown) => createWishlistItem(data),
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
const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
}));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: null }) }));
vi.mock("@/components/ui/image-input", () => ({ ImageInput: () => null }));
vi.mock("@/components/wishlist/WishlistPrivacySelector", () => ({ WishlistPrivacySelector: () => null }));
vi.mock("@/components/layout/BreadcrumbSetter", () => ({ BreadcrumbSetter: () => null }));

const { default: AddWishlistItemPage } = await import("./page");

const box = (name: RegExp) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
const birthday = () => box(/^Sam Rivera's Birthday/);
const christmas = () => box(/^Christmas 2026/);
const question = () => screen.queryByRole("alertdialog", { name: "No occasion picked" });
const add = () => fireEvent.click(screen.getByRole("button", { name: "Add to wishlist" }));

/** The page with a title typed, once its choices have come: the boxes are there, or the sentence that stands for them. */
const openPage = async (shown: () => Promise<unknown> = () => screen.findByRole("checkbox", { name: /^Christmas 2026/ })) => {
  render(<AddWishlistItemPage />);
  fireEvent.change(screen.getByPlaceholderText("What is it?"), { target: { value: "Water bottle" } });
  await shown();
};

beforeEach(() => {
  vi.clearAllMocks();
  createWishlistItem.mockResolvedValue({ data: { id: ITEM } });
  getTagChoices.mockResolvedValue({ data: CHOICES });
  tagItemForMyOccasion.mockResolvedValue({ data: { occasionId: "b1" } });
  tagItemForGroupDate.mockResolvedValue({ data: { occasionId: IDS.xmas } });
});

afterEach(cleanup);

describe("the add page's occasions", () => {
  it("offers what the person may tag an item for, none of it ticked", async () => {
    await openPage();

    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    expect(birthday().checked).toBe(false);
    expect(christmas().checked).toBe(false);
    // A new item has no tags to read.
    expect(getTagsForItems).not.toHaveBeenCalled();
  });

  it("tags the new item for each ticked occasion, a birthday with no row by its kind and a group's date by its row", async () => {
    await openPage();
    fireEvent.click(birthday());
    fireEvent.click(christmas());
    add();

    await waitFor(() => expect(push).toHaveBeenCalledWith("/wishlist"));
    expect(createWishlistItem).toHaveBeenCalledTimes(1);
    expect(tagItemForMyOccasion.mock.calls).toEqual([[ITEM, "birthday"]]);
    expect(tagItemForGroupDate.mock.calls).toEqual([[ITEM, IDS.xmas]]);
    expect(untagItem).not.toHaveBeenCalled();
    expect(question()).toBeNull();
  });

  it("tags nothing before the item exists", async () => {
    await openPage();
    fireEvent.click(christmas());
    createWishlistItem.mockResolvedValue({ error: "Could not save" });
    add();

    expect(await screen.findByText("Could not save")).toBeTruthy();
    expect(tagItemForGroupDate).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("adding an item with no occasion ticked", () => {
  it("asks first, and adds nothing meanwhile", async () => {
    await openPage();
    add();

    await waitFor(() => expect(question()).not.toBeNull());
    expect(createWishlistItem).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("adds the item tagged for nothing on 'Add anyway'", async () => {
    await openPage();
    add();
    await waitFor(() => expect(question()).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Add anyway" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/wishlist"));
    expect(createWishlistItem).toHaveBeenCalledTimes(1);
    expect(createWishlistItem.mock.calls[0][0].title).toBe("Water bottle");
    expect(tagItemForMyOccasion).not.toHaveBeenCalled();
    expect(tagItemForGroupDate).not.toHaveBeenCalled();
    expect(question()).toBeNull();
  });

  it("goes back to the boxes on 'Pick one', adding nothing, and adds without asking once one is ticked", async () => {
    await openPage();
    add();
    await waitFor(() => expect(question()).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Pick one" }));

    expect(question()).toBeNull();
    expect(createWishlistItem).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(birthday());

    fireEvent.click(christmas());
    add();

    await waitFor(() => expect(push).toHaveBeenCalledWith("/wishlist"));
    expect(question()).toBeNull();
    expect(tagItemForGroupDate.mock.calls).toEqual([[ITEM, IDS.xmas]]);
  });

  it("asks again when the item is still tagged for nothing after 'Pick one'", async () => {
    await openPage();
    add();
    await waitFor(() => expect(question()).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Pick one" }));
    add();

    await waitFor(() => expect(question()).not.toBeNull());
    expect(createWishlistItem).not.toHaveBeenCalled();
  });

  it("does not ask when there is nothing to choose from", async () => {
    getTagChoices.mockResolvedValue({ data: [] });
    await openPage(() => screen.findByText(/^No dates coming up\./));
    add();

    await waitFor(() => expect(push).toHaveBeenCalledWith("/wishlist"));
    expect(createWishlistItem).toHaveBeenCalledTimes(1);
    expect(question()).toBeNull();
  });

  it("does not ask when the choices could not be loaded", async () => {
    getTagChoices.mockResolvedValue({ error: "Failed to load upcoming occasions." });
    await openPage(() => screen.findByText(/^Couldn't load your dates\./));
    add();

    await waitFor(() => expect(push).toHaveBeenCalledWith("/wishlist"));
    expect(createWishlistItem).toHaveBeenCalledTimes(1);
    expect(question()).toBeNull();
  });

  it("does not ask about a form that cannot be saved yet: the missing title is said first", async () => {
    render(<AddWishlistItemPage />);
    await screen.findByRole("checkbox", { name: /^Christmas 2026/ });
    add();

    expect(await screen.findByText("Title is required")).toBeTruthy();
    expect(question()).toBeNull();
    expect(createWishlistItem).not.toHaveBeenCalled();
  });
});

describe("an item that was added but could not be tagged", () => {
  it("says which occasion is missing, and offers the wishlist in place of adding it again", async () => {
    tagItemForGroupDate.mockResolvedValue({ error: "Failed to tag this item. Please try again." });
    await openPage();
    fireEvent.click(birthday());
    fireEvent.click(christmas());
    add();

    expect(
      await screen.findByText(
        "Your item was added, but it could not be tagged for Christmas 2026. You can tag it from your wishlist."
      )
    ).toBeTruthy();
    expect(createWishlistItem).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Add to wishlist" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Go to my wishlist" }));

    expect(push).toHaveBeenCalledWith("/wishlist");
    expect(createWishlistItem).toHaveBeenCalledTimes(1);
  });

  it("says so too when the tagging call itself fails", async () => {
    tagItemForMyOccasion.mockRejectedValue(new Error("network"));
    await openPage();
    fireEvent.click(birthday());
    add();

    expect(
      await screen.findByText(
        "Your item was added, but it could not be tagged for Sam Rivera's Birthday. You can tag it from your wishlist."
      )
    ).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });
});
