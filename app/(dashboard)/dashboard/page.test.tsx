// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

/**
 * The dashboard reads six things that do not depend on each other (the
 * profile, the groups, the wishlist, the group gifts, the tracker's figures
 * and the upcoming occasions), then the exchanges of the person's groups, then
 * two things about each of the first three exchanges. Whatever does not wait
 * on another read is asked for together with it. These render the real page
 * with the readers and the database mocked, and stand-ins for the pieces that
 * record what they are handed.
 */

const USER = "user_123";

const getMyProfile = vi.fn();
const getMyGroups = vi.fn();
const getMyWishlist = vi.fn();
const getMyGroupGifts = vi.fn();
const getGiftTrackingStats = vi.fn();
const getUpcomingOccasions = vi.fn();
vi.mock("@/lib/actions/profile", () => ({ getMyProfile: () => getMyProfile() }));
vi.mock("@/lib/actions/groups", () => ({ getMyGroups: () => getMyGroups() }));
vi.mock("@/lib/actions/wishlist", () => ({ getMyWishlist: () => getMyWishlist() }));
vi.mock("@/lib/actions/gifts", () => ({ getMyGroupGifts: () => getMyGroupGifts() }));
vi.mock("@/lib/actions/gift-tracking", () => ({ getGiftTrackingStats: () => getGiftTrackingStats() }));
vi.mock("@/lib/actions/occasions", () => ({ getUpcomingOccasions: (days: number) => getUpcomingOccasions(days) }));
vi.mock("@/lib/auth/require-auth", () => ({ getUserId: async () => USER }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/components/layout/BreadcrumbSetter", () => ({ BreadcrumbSetter: () => null }));

let hero: { userName?: string; stats?: Record<string, number> } | null;
let featured: { exchange?: { id: string }; participantCount?: number; isParticipating?: boolean } | null;
vi.mock("@/components/layout/HeroBanner", () => ({
  HeroBanner: (props: NonNullable<typeof hero>) => {
    hero = props;
    return null;
  },
}));
vi.mock("@/components/occasions/UpcomingOccasions", () => ({ UpcomingOccasions: () => null }));
vi.mock("@/components/gift-exchange/GiftExchangeCard", () => ({
  GiftExchangeCard: (props: NonNullable<typeof featured>) => {
    featured = props;
    return null;
  },
}));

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

type Answer = unknown | Promise<unknown>;
/** What each read of gift_exchange_participants answers: a count (select with head) or the viewer's own row. */
let countAnswer: (exchangeId: string) => Answer;
let ownRowAnswer: (exchangeId: string) => Answer;
let exchangesAnswer: Answer;
/** Every read asked of the database, in order: the table, and for a participants read which of the two it is. */
let asked: string[];

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from(table: string) {
      const filters: Record<string, unknown> = {};
      let counting = false;
      const chain = {
        select(_columns: string, options?: { head?: boolean }) {
          counting = options?.head === true;
          return chain;
        },
        in: () => chain,
        eq(column: string, value: unknown) {
          filters[column] = value;
          return chain;
        },
        order() {
          asked.push(table);
          return Promise.resolve(exchangesAnswer);
        },
        single() {
          asked.push(`${table}:own:${filters.exchange_id}`);
          return Promise.resolve(ownRowAnswer(String(filters.exchange_id)));
        },
        then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
          asked.push(`${table}:${counting ? "count" : "rows"}:${filters.exchange_id}`);
          return Promise.resolve(countAnswer(String(filters.exchange_id))).then(resolve, reject);
        },
      };
      return chain;
    },
  }),
}));

const { default: DashboardPage } = await import("./page");

const EXCHANGE = { id: "x-1", group_id: "g-1", name: "Secret Santa", is_active: true };

beforeEach(() => {
  vi.clearAllMocks();
  hero = null;
  featured = null;
  asked = [];
  getMyProfile.mockResolvedValue({ data: { display_name: "Sam Rivera", username: "sam" } });
  getMyGroups.mockResolvedValue({ data: [{ id: "g-1", name: "Rivera family" }] });
  getMyWishlist.mockResolvedValue({ data: [{ id: "i-1" }, { id: "i-2" }] });
  getMyGroupGifts.mockResolvedValue({ data: [{ id: "gg-1" }] });
  getGiftTrackingStats.mockResolvedValue({ data: { giftCount: 5, byStatus: { given: { count: 2 } } } });
  getUpcomingOccasions.mockResolvedValue({ data: [] });
  exchangesAnswer = { data: [EXCHANGE], error: null };
  countAnswer = () => ({ count: 4, error: null });
  ownRowAnswer = () => ({ data: { id: "p-1" }, error: null });
});

afterEach(cleanup);

describe("the dashboard", () => {
  it("asks for its six readers together, not one after another", async () => {
    const profile = held<{ data: { display_name: string; username: string } }>();
    getMyProfile.mockReturnValue(profile.promise);

    const pending = DashboardPage();
    await settle();

    // The profile has not answered, and every other reader has been asked.
    expect(getMyGroups).toHaveBeenCalledTimes(1);
    expect(getMyWishlist).toHaveBeenCalledTimes(1);
    expect(getMyGroupGifts).toHaveBeenCalledTimes(1);
    expect(getGiftTrackingStats).toHaveBeenCalledTimes(1);
    expect(getUpcomingOccasions.mock.calls).toEqual([[365]]);

    profile.answer({ data: { display_name: "Sam Rivera", username: "sam" } });
    render(await pending);
  });

  it("asks how many are in an exchange and whether the viewer is, together", async () => {
    const count = held<{ count: number; error: null }>();
    countAnswer = () => count.promise;

    const pending = DashboardPage();
    await settle();

    // The count has not answered, and the viewer's own row has been asked for. (Which of the two is asked first is
    // not the page's to say.)
    expect(asked[0]).toBe("gift_exchanges");
    expect(asked.slice(1).sort()).toEqual(["gift_exchange_participants:count:x-1", "gift_exchange_participants:own:x-1"]);

    count.answer({ count: 4, error: null });
    render(await pending);
  });

  it("hands the banner the person's name and counts, and the featured exchange its figures", async () => {
    const { container } = render(await DashboardPage());

    expect(hero).toEqual({ userName: "Sam Rivera", stats: { upcomingEvents: 1, activeGifts: 1, groupCount: 1 } });
    expect(featured).toEqual({ exchange: { ...EXCHANGE, participantCount: 4, isParticipating: true }, participantCount: 4, isParticipating: true });
    const text = container.textContent ?? "";
    expect(text).toContain("1 group");
    expect(text).toContain("2 items");
    expect(text).toContain("1 active gift");
    expect(text).toContain("3 gifts to give");
    expect(text).toContain("1 active exchange");
  });

  it("shows an exchange the viewer has not joined as not joined, with no one counted", async () => {
    countAnswer = () => ({ count: null, error: null });
    ownRowAnswer = () => ({ data: null, error: { code: "PGRST116", message: "no rows" } });

    render(await DashboardPage());

    expect(featured).toMatchObject({ participantCount: 0, isParticipating: false });
  });
});
