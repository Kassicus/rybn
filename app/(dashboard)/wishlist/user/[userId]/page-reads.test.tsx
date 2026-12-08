// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

/**
 * Another person's list is read in three steps, each asked for together:
 * who they are and which groups the viewer shares with them (the two gates);
 * then the viewer's occasions and the person's items; then the items' claims
 * and tags. Nothing of the list is asked for until both gates have answered.
 * These render the real page with the readers and the database mocked, and a
 * stand-in for the list that records what it is handed.
 */

const VIEWER = "user_2viewer";
const OWNER = "user_2owner";
const ITEM = "d0a1b2c3-0007-4a00-8000-000000000007";

const getSharedGroups = vi.fn();
const getUpcomingOccasions = vi.fn();
const getUserWishlist = vi.fn();
const getActiveClaims = vi.fn();
const getTagsForItems = vi.fn();
vi.mock("@/lib/actions/profile", () => ({ getSharedGroups: (id: string) => getSharedGroups(id) }));
vi.mock("@/lib/actions/occasions", () => ({ getUpcomingOccasions: (days: number) => getUpcomingOccasions(days) }));
vi.mock("@/lib/actions/wishlist", () => ({ getUserWishlist: (id: string) => getUserWishlist(id) }));
vi.mock("@/lib/actions/claims", () => ({ getActiveClaims: (ids: string[]) => getActiveClaims(ids) }));
vi.mock("@/lib/actions/item-occasions", () => ({ getTagsForItems: (ids: string[]) => getTagsForItems(ids) }));
vi.mock("@/lib/auth/require-auth", () => ({ getUserId: async () => VIEWER }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  notFound: () => {
    throw new Error("notFound");
  },
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/components/layout/BreadcrumbSetter", () => ({ BreadcrumbSetter: () => null }));
vi.mock("@/components/occasions/RelativeWhen", () => ({ RelativeWhen: () => null }));

/** What the list was handed. */
let list: { items?: { id: string }[]; claims?: Record<string, unknown> } | null;
vi.mock("@/components/wishlist/SortableWishlistItems", () => ({
  SortableWishlistItems: (props: NonNullable<typeof list>) => {
    list = props;
    return null;
  },
}));

/** What the read of the person's own row answers, and how many times it was asked. */
let ownerAnswer: unknown | Promise<unknown>;
let ownerReads: number;
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from() {
      const chain = {
        select: () => chain,
        eq: () => chain,
        single() {
          ownerReads++;
          return Promise.resolve(ownerAnswer);
        },
      };
      return chain;
    },
  }),
}));

const { default: UserWishlistPage } = await import("./page");

const OWNER_ROW = { id: OWNER, username: "maria", display_name: "Mom", avatar_url: null };
const SHARED = { data: [{ id: "g-1", name: "Rivera family", type: "family" }] };

/** A promise that stays unanswered until `answer` is called. */
function held<T>() {
  let answer!: (value: T) => void;
  const promise = new Promise<T>((resolve) => {
    answer = resolve;
  });
  return { promise, answer };
}

/** Lets everything that can start without another answer, start. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const page = () => UserWishlistPage({ params: Promise.resolve({ userId: OWNER }) });

beforeEach(() => {
  vi.clearAllMocks();
  list = null;
  ownerReads = 0;
  ownerAnswer = { data: OWNER_ROW, error: null };
  getSharedGroups.mockResolvedValue(SHARED);
  getUpcomingOccasions.mockResolvedValue({ data: [] });
  getUserWishlist.mockResolvedValue({ data: [{ id: ITEM, title: "Garden kneeler" }], currentUserId: VIEWER });
  getActiveClaims.mockResolvedValue({ data: { [ITEM]: { claimedBy: VIEWER, occasionId: null } } });
  getTagsForItems.mockResolvedValue({ data: {} });
});

afterEach(cleanup);

describe("another person's list, what it reads and when", () => {
  it("asks who the person is and which groups are shared together, and nothing of the list before both answer", async () => {
    const owner = held<{ data: typeof OWNER_ROW; error: null }>();
    ownerAnswer = owner.promise;

    const pending = page();
    await settle();

    // The person's row has not answered, and the shared groups have been asked for; the list has not.
    expect(ownerReads).toBe(1);
    expect(getSharedGroups.mock.calls).toEqual([[OWNER]]);
    expect(getUpcomingOccasions).not.toHaveBeenCalled();
    expect(getUserWishlist).not.toHaveBeenCalled();

    owner.answer({ data: OWNER_ROW, error: null });
    render(await pending);
  });

  it("asks for the viewer's occasions and the person's items together", async () => {
    const occasions = held<{ data: never[] }>();
    getUpcomingOccasions.mockReturnValue(occasions.promise);

    const pending = page();
    await settle();

    // The occasions have not answered, and the items have been asked for.
    expect(getUpcomingOccasions.mock.calls).toEqual([[60]]);
    expect(getUserWishlist.mock.calls).toEqual([[OWNER]]);

    occasions.answer({ data: [] });
    render(await pending);
  });

  it("asks for the items' claims and tags together", async () => {
    const claims = held<{ data: Record<string, { claimedBy: string; occasionId: null }> }>();
    getActiveClaims.mockReturnValue(claims.promise);

    const pending = page();
    await settle();

    // The claims have not answered, and the tags have been asked for.
    expect(getActiveClaims.mock.calls).toEqual([[[ITEM]]]);
    expect(getTagsForItems.mock.calls).toEqual([[[ITEM]]]);

    claims.answer({ data: {} });
    render(await pending);
  });

  it("hands the list the person's items and who holds each", async () => {
    render(await page());

    expect(list?.items).toEqual([{ id: ITEM, title: "Garden kneeler" }]);
    expect(list?.claims).toEqual({ [ITEM]: { claimedBy: VIEWER, occasionLabel: null } });
  });

  it("is not found for someone who is not there, and reads nothing of a list", async () => {
    ownerAnswer = { data: null, error: { code: "PGRST116", message: "no rows" } };

    await expect(page()).rejects.toThrow("notFound");
    expect(getUserWishlist).not.toHaveBeenCalled();
    expect(getActiveClaims).not.toHaveBeenCalled();
  });

  it("says no groups are shared, and reads nothing of the list, for someone the viewer shares no group with", async () => {
    getSharedGroups.mockResolvedValue({ data: [] });

    const { container } = render(await page());

    expect(container.textContent).toContain("No Shared Groups");
    expect(getUpcomingOccasions).not.toHaveBeenCalled();
    expect(getUserWishlist).not.toHaveBeenCalled();
    expect(getActiveClaims).not.toHaveBeenCalled();
    expect(getTagsForItems).not.toHaveBeenCalled();
  });
});
