// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import type { ReactNode } from "react";
import { IDS, world } from "@/lib/mobile/test-shopping";

/**
 * The tags on an owner's own item: a chip for each tag on it, named by its date while that date is among the ones the
 * owner can see, and a control that offers what the owner may tag it for now. These render the real component and
 * mock the actions and the router. The select is replaced with plain elements that draw its items as options, which
 * is all these tests read of it: which occasions are offered.
 */

const untagItem = vi.fn();
vi.mock("@/lib/actions/item-occasions", () => ({
  tagItemForMyOccasion: vi.fn(),
  tagItemForGroupDate: vi.fn(),
  untagItem: (itemId: string, occasionId: string) => untagItem(itemId, occasionId),
}));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh }),
}));
vi.mock("@/components/ui/select", () => ({
  Select: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SelectTrigger: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <div role="listbox">{children}</div>,
  SelectItem: ({ children }: { children: ReactNode }) => (
    <div role="option" aria-selected={false}>
      {children}
    </div>
  ),
}));

const { ItemOccasionTags } = await import("./ItemOccasionTags");

const ITEM = "d0a1b2c3-0006-4a00-8000-000000000006";
// The test world's upcoming occasions, handed to the component as they are: Sam's birthday (no row yet), Christmas
// 2026 (for everyone), Mom's birthday, Priya's birthday, and Dad's Birthday (a date of Rivera Family for Dad).
const w = world();
const MOM = w.people.mom.id;
const DAD = w.people.dad.id;

const tags = (userId: string, taggedOccasionIds: string[]) =>
  render(
    <ItemOccasionTags
      itemId={ITEM}
      userId={userId}
      taggedOccasionIds={taggedOccasionIds}
      availableOccasions={w.upcoming}
    />
  );

/** The occasions the add control offers, once it is opened. */
const offered = () => {
  fireEvent.click(screen.getByRole("button", { name: "Tag for occasion" }));
  return screen.getAllByRole("option").map((o) => o.textContent);
};

const removeControl = (label: string) => screen.getByRole("button", { name: `Remove tag for ${label}` }) as HTMLButtonElement;

beforeEach(() => {
  vi.clearAllMocks();
  untagItem.mockResolvedValue({ ok: true });
});

afterEach(cleanup);

describe("ItemOccasionTags", () => {
  it("on Mom's list, names the chip of a tag for Dad's Birthday, a date for Dad, and does not offer it", () => {
    tags(MOM, [IDS.dadBirthday]);
    expect(screen.getByText("Dad's Birthday · February 20th")).toBeTruthy();
    expect(removeControl("Dad's Birthday")).toBeTruthy();
    expect(offered()).toEqual(["Christmas 2026", "Mom's Birthday"]);
  });

  it("on Mom's list, takes the tag for Dad's Birthday off with its remove control", async () => {
    tags(MOM, [IDS.dadBirthday]);
    const remove = removeControl("Dad's Birthday");
    fireEvent.click(remove);
    await waitFor(() => expect(untagItem).toHaveBeenCalledWith(ITEM, IDS.dadBirthday));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(remove.disabled).toBe(false));
  });

  it("on Dad's list, names the chip of a tag for Dad's Birthday and does not offer it again", () => {
    tags(DAD, [IDS.dadBirthday]);
    expect(screen.getByText("Dad's Birthday · February 20th")).toBeTruthy();
    expect(removeControl("Dad's Birthday")).toBeTruthy();
    expect(offered()).toEqual(["Christmas 2026"]);
  });

  it("reads Past occasion on the chip of a tag whose occasion is not among the upcoming ones", () => {
    tags(MOM, ["77777777-7777-4777-8777-777777777777"]);
    expect(screen.getByText("Past occasion")).toBeTruthy();
    expect(removeControl("Past occasion")).toBeTruthy();
  });

  it("handed other people's birthdays, neither offers one nor names a chip by one", () => {
    tags(DAD, [IDS.momBirthday]);
    expect(screen.getByText("Past occasion")).toBeTruthy();
    expect(screen.queryByText(/Mom's Birthday/)).toBeNull();
    expect(offered()).toEqual(["Christmas 2026", "Dad's Birthday"]);
  });
});
