// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

/**
 * "Just one group" begins with no group picked, which the stored shape cannot hold: an empty restriction reads back
 * as no restriction. These render the real page with the real selector, and mock the actions, the router, the
 * signed-in user and the pieces that cannot run in jsdom.
 */

const GROUP_ID = "7b2d0c4e-5f6a-4b8c-9d0e-1f2a3b4c5d6e";

const createWishlistItem = vi.fn();
vi.mock("@/lib/actions/wishlist", () => ({
  createWishlistItem: (data: unknown) => createWishlistItem(data),
}));
vi.mock("@/lib/actions/groups", () => ({
  getMyGroups: () => Promise.resolve({ data: [{ id: GROUP_ID, name: "Book club", group_type: "friends" }] }),
}));
// No occasions to choose from, so adding is never asked about: ./occasions.test.tsx has the tests of that.
vi.mock("@/lib/actions/item-occasions", () => ({
  getTagChoices: () => Promise.resolve({ data: [] }),
  getTagsForItems: vi.fn(),
  tagItemForMyOccasion: vi.fn(),
  tagItemForGroupDate: vi.fn(),
  untagItem: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: null }) }));
vi.mock("@/components/ui/image-input", () => ({ ImageInput: () => null }));
vi.mock("@/components/layout/BreadcrumbSetter", () => ({ BreadcrumbSetter: () => null }));

const { default: AddWishlistItemPage } = await import("./page");

const radio = (name: string) => screen.getByRole("radio", { name: new RegExp(`^${name}`) }) as HTMLInputElement;

/** The list of groups is a Radix select; its options are also in a plain select it keeps for the browser to fill. */
const pickGroup = async (id: string) => {
  await waitFor(() => expect(document.querySelector(`select option[value="${id}"]`)).not.toBeNull());
  fireEvent.change(document.querySelector("select") as HTMLSelectElement, { target: { value: id } });
};

const openPage = () => {
  render(<AddWishlistItemPage />);
  fireEvent.change(screen.getByPlaceholderText("What is it?"), { target: { value: "Water bottle" } });
};

const add = () => fireEvent.click(screen.getByRole("button", { name: "Add to wishlist" }));

beforeEach(() => {
  vi.clearAllMocks();
  createWishlistItem.mockResolvedValue({ data: {} });
});

afterEach(cleanup);

describe("the add page's choice of who can see an item", () => {
  it("stays on 'Just one group' when it is chosen, and offers the groups", () => {
    openPage();
    fireEvent.click(radio("Just one group"));

    expect(radio("Just one group").checked).toBe(true);
    expect(radio("Only you").checked).toBe(false);
    expect(screen.getByRole("combobox")).toBeTruthy();
  });

  it("saves the one group that was picked", async () => {
    openPage();
    fireEvent.click(radio("Just one group"));
    await pickGroup(GROUP_ID);
    add();

    await waitFor(() => expect(createWishlistItem).toHaveBeenCalled());
    const sent = createWishlistItem.mock.calls[0][0];
    expect(sent.restrict_to_group).toBe(GROUP_ID);
    expect(sent.visible_to_group_types).toEqual([]);
  });

  it("does not save while no group is picked, and says to pick one", async () => {
    openPage();
    fireEvent.click(radio("Just one group"));
    add();

    expect(await screen.findByText("Choose a group, or pick another option.")).toBeTruthy();
    expect(createWishlistItem).not.toHaveBeenCalled();
  });

  it("saves 'Only you' chosen after 'Just one group' was left with no group", async () => {
    openPage();
    fireEvent.click(radio("Just one group"));
    fireEvent.click(radio("Only you"));
    add();

    await waitFor(() => expect(createWishlistItem).toHaveBeenCalled());
    const sent = createWishlistItem.mock.calls[0][0];
    expect(sent.restrict_to_group).toBeNull();
    expect(sent.visible_to_group_types).toEqual([]);
  });
});
