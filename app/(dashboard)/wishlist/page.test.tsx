// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import type { UpcomingOccasion } from "@/lib/occasions/display";
import { IDS, world } from "@/lib/mobile/test-shopping";

/**
 * The owner's own list hands each item's card the occasions a tag's chip may be named by: the owner's own birthday
 * and anniversary, and every group date of their groups, offered to them or not. These render the real page, mock the
 * reads and the signed-in user, and replace the card with a stand-in that records what it is handed.
 */

const w = world();
const MOM = w.people.mom.id;
const ITEM = "d0a1b2c3-0007-4a00-8000-000000000007";

// Another couple's anniversary, beside the test world's upcoming occasions, so that both kinds of someone else's
// day are among what the page reads.
const othersAnniversary: UpcomingOccasion = {
  occasionId: "8c2e4a6b-1d3f-4a5c-9e7b-0f1a2b3c4d5e", kind: "anniversary", name: null, occasionDate: "2027-03-08",
  celebrantId: w.people.alex.id, celebrantUsername: "alex", celebrantDisplayName: "Alex Rivera", groupId: null,
  groupName: null, partnerId: w.people.jordan.id, partnerUsername: "jordan", partnerDisplayName: null, forPeople: null,
};
// Sam's birthday, Christmas 2026, Mom's birthday, Priya's birthday, Dad's Birthday (a date for Dad), and the above.
const upcoming = [...w.upcoming, othersAnniversary];

const getMyWishlist = vi.fn();
const getUpcomingOccasions = vi.fn();
const getTagsForItems = vi.fn();
vi.mock("@/lib/actions/wishlist", () => ({ getMyWishlist: () => getMyWishlist() }));
vi.mock("@/lib/actions/occasions", () => ({ getUpcomingOccasions: (days: number) => getUpcomingOccasions(days) }));
vi.mock("@/lib/actions/item-occasions", () => ({ getTagsForItems: (ids: string[]) => getTagsForItems(ids) }));
vi.mock("@/lib/auth/require-auth", () => ({ getUserId: async () => MOM }));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("redirect");
  },
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/components/layout/BreadcrumbSetter", () => ({ BreadcrumbSetter: () => null }));

/** What each card was handed, in the order the cards were drawn. */
const cards: { taggedOccasionIds?: string[]; availableOccasions?: UpcomingOccasion[] }[] = [];
vi.mock("@/components/wishlist/WishlistItemCard", () => ({
  WishlistItemCard: (props: { taggedOccasionIds?: string[]; availableOccasions?: UpcomingOccasion[] }) => {
    cards.push(props);
    return null;
  },
}));

const { default: WishlistPage } = await import("./page");

/** The occasions the one card on Mom's list is handed. */
const handed = async () => {
  render(await WishlistPage());
  expect(cards).toHaveLength(1);
  return cards[0].availableOccasions ?? [];
};

beforeEach(() => {
  vi.clearAllMocks();
  cards.length = 0;
  getMyWishlist.mockResolvedValue({
    data: [{ id: ITEM, title: "Garden kneeler", priority: "medium", privacy_settings: { visibleToGroupTypes: ["family"] } }],
  });
  // The tags are read over a year; the 30-day read is for the line about the owner's own day, which these leave out.
  getUpcomingOccasions.mockImplementation(async (days: number) => ({ data: days === 365 ? upcoming : [] }));
  getTagsForItems.mockResolvedValue({ data: { [ITEM]: [IDS.dadBirthday] } });
});

afterEach(cleanup);

describe("the owner's list, what each card is handed", () => {
  it("on Mom's list, hands the card Dad's Birthday, a date for Dad that is not offered to her, with the tag on it", async () => {
    const occasions = await handed();
    expect(cards[0].taggedOccasionIds).toEqual([IDS.dadBirthday]);
    expect(occasions.map((o) => o.occasionId)).toEqual([IDS.xmas, IDS.momBirthday, IDS.dadBirthday]);
  });

  it("hands the card no other person's birthday or anniversary", async () => {
    const occasions = await handed();
    const ownDays = occasions.filter((o) => o.kind !== "group_date");
    expect(ownDays.map((o) => [o.kind, o.celebrantId])).toEqual([["birthday", MOM]]);
    for (const someoneElse of [w.people.sam.id, w.people.priya.id, w.people.alex.id, w.people.jordan.id])
      expect(occasions.some((o) => o.celebrantId === someoneElse || o.partnerId === someoneElse)).toBe(false);
  });
});

describe("the owner's list, what it reads and when", () => {
  it("asks for the 30-day occasions, the year's occasions and the tags together, once the list has answered", async () => {
    // The 30-day read is held back: whatever has been asked for by then was asked without waiting for it.
    let answerSoon!: (value: { data: UpcomingOccasion[] }) => void;
    const soon = new Promise<{ data: UpcomingOccasion[] }>((resolve) => {
      answerSoon = resolve;
    });
    getUpcomingOccasions.mockImplementation((days: number) => (days === 30 ? soon : Promise.resolve({ data: upcoming })));

    const pending = WishlistPage();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(getUpcomingOccasions.mock.calls.map(([days]) => days).sort()).toEqual([30, 365]);
    expect(getTagsForItems.mock.calls).toEqual([[[ITEM]]]);

    answerSoon({ data: [] });
    render(await pending);
    expect(cards).toHaveLength(1);
  });

  it("asks for no occasions and no tags when the list itself could not be read", async () => {
    getMyWishlist.mockResolvedValue({ error: "Failed to load your wishlist." });

    const { container } = render(await WishlistPage());

    expect(container.textContent).toContain("Error loading wishlist: Failed to load your wishlist.");
    expect(getUpcomingOccasions).not.toHaveBeenCalled();
    expect(getTagsForItems).not.toHaveBeenCalled();
  });
});
