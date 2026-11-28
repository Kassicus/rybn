import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { StoredGift } from "@/lib/mobile/gifts";
import { memoryGiftStore, type MemoryGiftStore } from "@/lib/mobile/test-gift-store";
import { oven } from "@/lib/mobile/test-shopping-mocks";
import { IDS } from "@/lib/mobile/test-shopping";

/**
 * Follows the mocking pattern established in ./occasions.test.ts: mock
 * @/lib/auth/require-auth, @/lib/supabase/server and next/cache the same way.
 *
 * claimItem and releaseClaim also keep the caller's gift tracker in step
 * (lib/gift-tracking/claimed-gift.ts). The tracker is reached through
 * createGiftStore, mocked here with the in-memory store the app's own tests
 * use; the filing rules themselves are tested in lib/mobile/reconcile.test.ts.
 *
 * Every function under test calls .rpc() (claimItem, releaseClaim) or
 * .from(...).select() plus .rpc("visible_item_marks") (getActiveClaims),
 * never insert/update/delete, so the chainable table mock only needs
 * select/eq/in/is plus the thenable terminal -- borrowed from
 * item-occasions.test.ts's shape, including fromSpy (not just the chained
 * methods) so a test can assert the database was never reached at all, which
 * getActiveClaims([]) and every "signed out" case require. `rpc` is reset
 * before every test, so each test answers the database functions it reaches.
 */

const getUserId = vi.fn();

vi.mock("@/lib/auth/require-auth", () => ({
  getUserId: () => getUserId(),
}));

const rpc = vi.fn();
const fromSpy = vi.fn();
const selectSpy = vi.fn();
const eqSpy = vi.fn();
const inSpy = vi.fn();
const isSpy = vi.fn();

function createSupabaseMock(script: Record<string, unknown[]>) {
  const queues: Record<string, unknown[]> = {};
  for (const [table, responses] of Object.entries(script)) {
    queues[table] = [...responses];
  }

  return {
    from(table: string) {
      fromSpy(table);
      const next = () => {
        const queue = queues[table];
        if (!queue || queue.length === 0) {
          throw new Error(`No scripted Supabase response left for "${table}"`);
        }
        return queue.shift();
      };

      const chain: Record<string, unknown> = {
        select: (...args: unknown[]) => {
          selectSpy(table, ...args);
          return chain;
        },
        eq: (...args: unknown[]) => {
          eqSpy(table, ...args);
          return chain;
        },
        in: (...args: unknown[]) => {
          inSpy(table, ...args);
          return chain;
        },
        is: (...args: unknown[]) => {
          isSpy(table, ...args);
          return chain;
        },
      };
      chain.then = (resolve: (value: unknown) => unknown) =>
        Promise.resolve(next()).then(resolve);
      return chain;
    },
  };
}

let supabase: ReturnType<typeof createSupabaseMock>;

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    ...supabase,
    rpc: (...args: unknown[]) => rpc(...args),
  }),
}));

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePath(...args),
}));

/** The caller's tracker. Each test that reaches it seeds its own; by default it is empty. */
let giftStore: MemoryGiftStore;
const createGiftStore = vi.fn();
vi.mock("@/lib/mobile/gift-store-live", () => ({
  createGiftStore: (...args: unknown[]) => createGiftStore(...args),
}));

const { claimItem, releaseClaim, getActiveClaims } = await import("./claims");

const ITEM_ID = "11111111-1111-1111-8111-111111111111";
const CELEBRANT_ID = "user_celebrant";
const OCCASION_ID = "22222222-2222-2222-8222-222222222222";

beforeEach(() => {
  vi.clearAllMocks();
  rpc.mockReset();
  getUserId.mockResolvedValue("user_123");
  supabase = createSupabaseMock({});
  giftStore = memoryGiftStore("user_123");
  createGiftStore.mockImplementation(async () => giftStore);
});

/**
 * The caller's claim on Mom's Dutch oven as the tracker reads it once claim_wishlist_item() has made it. With no
 * occasion, so it is held whatever today's date is.
 */
const ovenClaim = () => oven({ occasionId: null, occasionDate: null });
const MOM = { id: "f0e1d2c3-0001-4c00-8000-000000000001", user_id: "user_123", name: "Mom", person_id: "user_2momABC" };
const ovenGift = (over: Partial<StoredGift> = {}): StoredGift & { user_id: string } => ({
  id: "bbbbbbbb-0000-4000-8000-000000000001", user_id: "user_123", recipient_id: MOM.id, name: "Le Creuset Dutch oven",
  description: "5.5 qt, Flame", photo_url: null, product_link: "https://www.example.com/dutch-oven", price: 419.95,
  status: "planned", wishlist_item_id: IDS.dutchOven, from_list: true, occasion_id: null, season_year: 2026,
  notes: null, is_archived: false, created_at: "2026-11-10T09:00:00.000000+00:00", updated_at: "2026-11-10T09:00:00.000000+00:00",
  ...over,
});

const MARK_COLUMNS = ["purchased", "purchased_at", "out_of_stock_marked_by", "out_of_stock_marked_at"];

/** What visible_item_marks() answers: one row for each marked item the caller may see and does not own. */
const marks = (...rows: { item_id: string; purchased: boolean; out_of_stock_marked_by: string | null }[]) => ({
  data: rows,
  error: null,
});

/**
 * claimItem's own logic is entirely "which RPC(s), in what order, with what
 * args, and how is a 22023 vs. any other error handled" -- both RPCs
 * themselves are SECURITY DEFINER and do the real authorization work in the
 * database (Task 1 / Task 3), so nothing here re-tests that.
 */
describe("claimItem", () => {
  it("materializes the celebrant's occasion, then claims, in that order and with the occasion id it returned", async () => {
    // What would make this fail: swapping the call order, passing celebrantId
    // instead of the RPC's returned occasion id into claim_wishlist_item, or
    // dropping either call. What this does NOT catch: whether either RPC's
    // OWN authorization logic is correct -- that lives in the RLS suite
    // (17_claim_lifecycle.sql, 15_celebrated_materialization.sql).
    rpc.mockImplementation((fn: string) => {
      if (fn === "get_or_create_celebrated_occasion") {
        return Promise.resolve({ data: OCCASION_ID, error: null });
      }
      if (fn === "claim_wishlist_item") {
        return Promise.resolve({ data: "claim-1", error: null });
      }
      throw new Error(`unexpected rpc ${fn}`);
    });

    const result = await claimItem(ITEM_ID, CELEBRANT_ID, "birthday");

    expect(result).toEqual({ data: { claimId: "claim-1", gift: null } });
    expect(rpc).toHaveBeenNthCalledWith(
      1,
      "get_or_create_celebrated_occasion",
      { p_celebrant_id: CELEBRANT_ID, p_kind: "birthday" }
    );
    expect(rpc).toHaveBeenNthCalledWith(2, "claim_wishlist_item", {
      p_item_id: ITEM_ID,
      p_occasion_id: OCCASION_ID,
    });
  });

  it("claims unscoped when kind is null, without calling the materialization RPC", async () => {
    // What would make this fail: calling get_or_create_celebrated_occasion
    // at all when kind is null, or passing anything other than null as
    // p_occasion_id. What this does NOT catch: whether claim_wishlist_item
    // itself treats a null occasion correctly -- that is
    // 17_claim_lifecycle.sql's concern.
    rpc.mockResolvedValue({ data: "claim-2", error: null });

    const result = await claimItem(ITEM_ID, CELEBRANT_ID, null);

    expect(result).toEqual({ data: { claimId: "claim-2", gift: null } });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("claim_wishlist_item", {
      p_item_id: ITEM_ID,
      p_occasion_id: null,
    });
  });

  it("returns the claim RPC's own user-facing message on a 22023, not a generic one", async () => {
    // What would make this fail: swapping the passthrough for a generic
    // string, or checking the wrong error code. What this does NOT catch:
    // whether "somebody has already claimed that item" is actually the
    // message claim_wishlist_item raises in production -- that is pinned by
    // 17_claim_lifecycle.sql's anchored source checks against the live
    // function body, not by this test.
    rpc.mockImplementation((fn: string) => {
      if (fn === "get_or_create_celebrated_occasion") {
        return Promise.resolve({ data: OCCASION_ID, error: null });
      }
      if (fn === "claim_wishlist_item") {
        return Promise.resolve({
          data: null,
          error: {
            code: "22023",
            message: "somebody has already claimed that item",
          },
        });
      }
      throw new Error(`unexpected rpc ${fn}`);
    });

    const result = await claimItem(ITEM_ID, CELEBRANT_ID, "birthday");

    expect(result).toEqual({ error: "somebody has already claimed that item" });
  });

  it("returns the materialization RPC's own 22023 message too, not just the claim RPC's", async () => {
    // What would make this fail: only checking claim_wishlist_item's error
    // for a 22023 passthrough and falling through to the generic message for
    // get_or_create_celebrated_occasion's own 22023 ("no visible % for that
    // person"). What this does NOT catch: whether that message is what the
    // function actually raises in production (a source-anchored RLS test's
    // job, not vitest's).
    rpc.mockImplementation((fn: string) => {
      if (fn === "get_or_create_celebrated_occasion") {
        return Promise.resolve({
          data: null,
          error: { code: "22023", message: "no visible birthday for that person" },
        });
      }
      throw new Error(`unexpected rpc ${fn}`);
    });

    const result = await claimItem(ITEM_ID, CELEBRANT_ID, "birthday");

    expect(result).toEqual({ error: "no visible birthday for that person" });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("returns a generic message on a non-22023 error, without leaking provider detail", async () => {
    // What would make this fail: passing a non-22023 error's raw message
    // through to the caller. What this does NOT catch: whether the provider
    // detail actually reached console.error (not asserted here; the point
    // pinned is what the CALLER sees).
    rpc.mockImplementation((fn: string) => {
      if (fn === "get_or_create_celebrated_occasion") {
        return Promise.resolve({ data: OCCASION_ID, error: null });
      }
      return Promise.resolve({
        data: null,
        error: {
          code: "42883",
          message: "function public.claim_wishlist_item(uuid, uuid) does not exist",
        },
      });
    });

    const result = await claimItem(ITEM_ID, CELEBRANT_ID, "birthday");

    expect(result).toEqual({
      error: "Failed to claim this item. Please try again.",
    });
    if ("error" in result) {
      expect(result.error).not.toContain("does not exist");
    }
  });

  describe("the claim's gift in the tracker", () => {
    const claimed = () => rpc.mockResolvedValue({ data: "claim-3", error: null });

    it("files the claimed item for its owner, with nobody picked, and answers where it is", async () => {
      // What would make this fail: claiming without filing, filing under
      // anyone but the item's owner, or leaving the gift out of the answer.
      claimed();
      giftStore = memoryGiftStore("user_123", { claims: [ovenClaim()], recipients: [MOM] });

      const result = await claimItem(IDS.dutchOven, "user_2momABC", null);

      const [gift] = giftStore.allGifts();
      expect(gift).toMatchObject({
        recipient_id: MOM.id, name: "Le Creuset Dutch oven", status: "planned", from_list: true,
        wishlist_item_id: IDS.dutchOven,
      });
      expect(result).toEqual({
        data: { claimId: "claim-3", gift: { giftId: gift.id, recipientId: MOM.id, recipientName: "Mom" } },
      });
      expect(createGiftStore).toHaveBeenCalledWith("user_123");
    });

    it("makes the owner a recipient when the tracker has none for them", async () => {
      claimed();
      giftStore = memoryGiftStore("user_123", { claims: [ovenClaim()] });

      const result = await claimItem(IDS.dutchOven, "user_2momABC", null);

      const [recipient] = giftStore.allRecipients();
      expect(recipient).toMatchObject({ name: "Mom", person_id: "user_2momABC" });
      expect(result).toMatchObject({ data: { gift: { recipientId: recipient.id, recipientName: "Mom" } } });
    });

    it("refreshes the tracker's pages once the gift is filed", async () => {
      claimed();
      giftStore = memoryGiftStore("user_123", { claims: [ovenClaim()], recipients: [MOM] });

      await claimItem(IDS.dutchOven, "user_2momABC", null);

      expect(revalidatePath).toHaveBeenCalledWith("/gift-tracker");
      expect(revalidatePath).toHaveBeenCalledWith(`/gift-tracker/${MOM.id}`);
    });

    it("keeps the claim, and answers no gift, when the gift cannot be filed", async () => {
      // What would make this fail: letting the filing's failure throw out of
      // the action, or answering an error for a claim that stands.
      claimed();
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      giftStore = memoryGiftStore("user_123", {
        claims: [ovenClaim()], recipients: [MOM], failInsertGift: new Error("insertGift failed: 57014 timeout"),
      });

      const result = await claimItem(IDS.dutchOven, "user_2momABC", null);

      expect(result).toEqual({ data: { claimId: "claim-3", gift: null } });
      expect(giftStore.allGifts()).toEqual([]);
      expect(logged).toHaveBeenCalled();
      expect(revalidatePath).not.toHaveBeenCalled();
      logged.mockRestore();
    });

    it("keeps the claim, and answers no gift, when the tracker cannot be reached at all", async () => {
      claimed();
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      createGiftStore.mockRejectedValue(new Error("no client"));

      const result = await claimItem(IDS.dutchOven, "user_2momABC", null);

      expect(result).toEqual({ data: { claimId: "claim-3", gift: null } });
      expect(logged).toHaveBeenCalled();
      logged.mockRestore();
    });

    it("never reaches the tracker for a claim the database refused", async () => {
      rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "somebody has already claimed that item" } });
      giftStore = memoryGiftStore("user_123", { claims: [ovenClaim()], recipients: [MOM] });

      const result = await claimItem(IDS.dutchOven, "user_2momABC", null);

      expect(result).toEqual({ error: "somebody has already claimed that item" });
      expect(createGiftStore).not.toHaveBeenCalled();
      expect(giftStore.allGifts()).toEqual([]);
    });
  });

  it("returns Not authenticated when signed out, without calling any RPC", async () => {
    // What would make this fail: calling either RPC before checking
    // getUserId()'s result. What this does NOT catch: a signed-out call
    // reaching the database through some path other than .rpc() -- there is
    // none in this function, so that gap is closed by inspection, not test.
    getUserId.mockResolvedValue(null);

    const result = await claimItem(ITEM_ID, CELEBRANT_ID, "birthday");

    expect(result).toEqual({ error: "Not authenticated" });
    expect(rpc).not.toHaveBeenCalled();
    expect(createGiftStore).not.toHaveBeenCalled();
  });
});

describe("releaseClaim", () => {
  it("returns { ok: false } rather than an error when the RPC releases nothing", async () => {
    // What would make this fail: treating a false return as an error, or
    // returning { ok: true } regardless of the RPC's result. What this does
    // NOT catch: whether release_wishlist_claim's row_count logic is itself
    // correct -- 17_claim_lifecycle.sql assertions 5/6 cover that.
    rpc.mockResolvedValue({ data: false, error: null });

    const result = await releaseClaim(ITEM_ID);

    expect(result).toEqual({ ok: false });
  });

  it("returns { ok: true } when the RPC releases a row", async () => {
    rpc.mockResolvedValue({ data: true, error: null });

    const result = await releaseClaim(ITEM_ID);

    expect(result).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("release_wishlist_claim", {
      p_item_id: ITEM_ID,
    });
  });

  it("returns a generic message on an RPC error, without leaking provider detail", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "28000", message: "not authenticated" },
    });

    const result = await releaseClaim(ITEM_ID);

    expect(result).toEqual({
      error: "Failed to release this claim. Please try again.",
    });
  });

  describe("the released claim's gift in the tracker", () => {
    it("removes the item's gift while it is still at the first step", async () => {
      // What would make this fail: releasing without touching the tracker,
      // so an item nobody holds any more stays in it as a planned gift.
      rpc.mockResolvedValue({ data: true, error: null });
      giftStore = memoryGiftStore("user_123", { gifts: [ovenGift()], recipients: [MOM] });

      const result = await releaseClaim(IDS.dutchOven);

      expect(result).toEqual({ ok: true });
      expect(giftStore.allGifts()).toEqual([]);
      expect(revalidatePath).toHaveBeenCalledWith("/gift-tracker");
    });

    it("keeps a gift that has moved on from the first step", async () => {
      rpc.mockResolvedValue({ data: true, error: null });
      giftStore = memoryGiftStore("user_123", { gifts: [ovenGift({ status: "ordered" })], recipients: [MOM] });

      const result = await releaseClaim(IDS.dutchOven);

      expect(result).toEqual({ ok: true });
      expect(giftStore.allGifts()).toHaveLength(1);
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it("leaves the caller's other gifts alone", async () => {
      rpc.mockResolvedValue({ data: true, error: null });
      const other = ovenGift({ id: "bbbbbbbb-0000-4000-8000-000000000002", name: "Kettle", wishlist_item_id: IDS.scarf });
      giftStore = memoryGiftStore("user_123", { gifts: [ovenGift(), other], recipients: [MOM] });

      await releaseClaim(IDS.dutchOven);

      expect(giftStore.allGifts().map((g) => g.id)).toEqual(["bbbbbbbb-0000-4000-8000-000000000002"]);
    });

    it("still answers the release when the gift cannot be removed", async () => {
      // What would make this fail: letting the tracker's failure turn a
      // release that happened into an error.
      rpc.mockResolvedValue({ data: true, error: null });
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      createGiftStore.mockRejectedValue(new Error("no client"));

      const result = await releaseClaim(IDS.dutchOven);

      expect(result).toEqual({ ok: true });
      expect(logged).toHaveBeenCalled();
      logged.mockRestore();
    });

    it("never reaches the tracker when the release itself failed", async () => {
      rpc.mockResolvedValue({ data: null, error: { code: "28000", message: "not authenticated" } });
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      giftStore = memoryGiftStore("user_123", { gifts: [ovenGift()], recipients: [MOM] });

      await releaseClaim(IDS.dutchOven);

      expect(createGiftStore).not.toHaveBeenCalled();
      expect(giftStore.allGifts()).toHaveLength(1);
      logged.mockRestore();
    });
  });

  it("returns Not authenticated when signed out, without calling the RPC", async () => {
    getUserId.mockResolvedValue(null);

    const result = await releaseClaim(ITEM_ID);

    expect(result).toEqual({ error: "Not authenticated" });
    expect(rpc).not.toHaveBeenCalled();
    expect(createGiftStore).not.toHaveBeenCalled();
  });
});

describe("getActiveClaims", () => {
  // Unless a test says otherwise, no claimed item is bought or marked out of
  // stock: visible_item_marks() answers no row.
  beforeEach(() => {
    rpc.mockResolvedValue(marks());
  });

  it("returns {} for an empty list WITHOUT touching the database", async () => {
    // What would make this fail: removing the early return, or replacing it
    // with one that still calls getUserId()/createClient()/.from() first.
    // What this does NOT catch: a mock that always resolves harmlessly would
    // let a version that DOES query survive a weaker assertion -- which is
    // exactly why fromSpy and getUserId are asserted un-called here, not just
    // the returned value. (The brief calls this out explicitly: asserting
    // only `result).toEqual({ data: {} })` would still pass a version that
    // queries and happens to get zero rows back.)
    const result = await getActiveClaims([]);

    expect(result).toEqual({ data: {} });
    expect(getUserId).not.toHaveBeenCalled();
    expect(fromSpy).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("reads the claims by their own columns and occasion date, and the claimed items' marks with one visible_item_marks() call", async () => {
    supabase = createSupabaseMock({
      wishlist_claims: [
        {
          data: [
            { item_id: "item-1", claimed_by: "user_a", occasion_id: null, occasions: null },
            { item_id: "item-2", claimed_by: "user_b", occasion_id: null, occasions: null },
          ],
          error: null,
        },
      ],
    });

    await getActiveClaims(["item-1", "item-2", "item-3"]);

    expect(selectSpy.mock.calls).toEqual([
      ["wishlist_claims", "item_id, claimed_by, occasion_id, occasions ( occasion_date )"],
    ]);
    expect(rpc.mock.calls).toEqual([["visible_item_marks", { p_item_ids: ["item-1", "item-2"] }]]);
  });

  it("never asks for a mark column, every column or a bare select, embedded or not", async () => {
    supabase = createSupabaseMock({
      wishlist_claims: [
        {
          data: [{ item_id: "item-1", claimed_by: "user_a", occasion_id: null, occasions: null }],
          error: null,
        },
      ],
    });

    await getActiveClaims(["item-1"]);

    expect(selectSpy).toHaveBeenCalled();
    for (const [table, columns] of selectSpy.mock.calls) {
      expect(typeof columns, `a select on ${table} names its columns`).toBe("string");
      // Split on ":" too, so a column under an alias (p:purchased) or with a
      // cast (purchased::text) is seen by its name.
      const named = String(columns)
        .split(/[\s,():]+/)
        .filter(Boolean);
      expect(named.length).toBeGreaterThan(0);
      expect(named.filter((column) => column === "*" || MARK_COLUMNS.includes(column))).toEqual([]);
    }
  });

  it("asks nothing about marks when no claim comes back", async () => {
    supabase = createSupabaseMock({
      wishlist_claims: [{ data: [], error: null }],
    });

    expect(await getActiveClaims(["item-1"])).toEqual({ data: {} });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("logs an error reading the marks and answers a generic message, without leaking provider detail", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = { code: "57014", message: "canceling statement due to statement timeout" };
    rpc.mockResolvedValue({ data: null, error: failure });
    supabase = createSupabaseMock({
      wishlist_claims: [
        {
          data: [{ item_id: "item-1", claimed_by: "user_a", occasion_id: null, occasions: null }],
          error: null,
        },
      ],
    });

    try {
      const result = await getActiveClaims(["item-1"]);

      expect(result).toEqual({
        error: "Failed to load claims. Please try again.",
      });
      expect(logged).toHaveBeenCalledWith("getActiveClaims: visible_item_marks failed", {
        message: failure.message,
        code: failure.code,
      });
    } finally {
      logged.mockRestore();
    }
  });

  it("maps active claims by item id", async () => {
    // What would make this fail: swapping claimed_by/occasion_id in the
    // mapping, or keying by something other than item_id. What this does
    // NOT catch: whether the SELECT policy on wishlist_claims genuinely
    // hides the item owner's own claims -- that is 16_claim_visibility.sql's
    // job; this only pins the row-to-record mapping. Occasion dates are both
    // deliberately far in the future so this test cannot be confused with
    // the predicate tests below -- it exists purely to pin the mapping.
    supabase = createSupabaseMock({
      wishlist_claims: [
        {
          data: [
            {
              item_id: "item-1",
              claimed_by: "user_a",
              occasion_id: OCCASION_ID,
              occasions: { occasion_date: "2999-01-01" },
            },
            {
              item_id: "item-2",
              claimed_by: "user_b",
              occasion_id: null,
              occasions: null,
            },
          ],
          error: null,
        },
      ],
    });

    const result = await getActiveClaims(["item-1", "item-2"]);

    expect(result).toEqual({
      data: {
        "item-1": { claimedBy: "user_a", occasionId: OCCASION_ID },
        "item-2": { claimedBy: "user_b", occasionId: null },
      },
    });
    expect(isSpy).toHaveBeenCalledWith("wishlist_claims", "released_at", null);
  });

  it("returns an empty map when no item in the list has an active claim", async () => {
    supabase = createSupabaseMock({
      wishlist_claims: [{ data: [], error: null }],
    });

    const result = await getActiveClaims(["item-1"]);

    expect(result).toEqual({ data: {} });
  });

  /**
   * The active-claim predicate: released_at is null (already covered by the
   * tests above, which never exercise this describe block's clock) AND
   * (occasion_id is null OR occasion.occasion_date >= current_date) --
   * _planning/2026-09-10-gift-giving-occasions-design.md:260-267,
   * 20260911100002_claim_rpcs.sql:5-6. The clock is pinned with fake timers
   * rather than computed relative to the real Date.now(), so this suite
   * passes identically regardless of which day it is actually run -- Task 1
   * of this phase lost a full round to a calendar-dependent fixture, and a
   * test that only fails during part of the year is worse than no test.
   */
  describe("the active-claim predicate", () => {
    const TODAY = "2026-06-15";

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("omits a claim whose linked occasion has already passed", async () => {
      // What would make this fail: filtering only on released_at is null and
      // ignoring the embedded occasion date entirely -- exactly the gap this
      // predicate exists to close. Left unfixed, an item claimed for an
      // occasion that has passed would keep rendering as claimed to every
      // other giver -- looking taken while claim_wishlist_item would
      // actually release and re-award it on the very next attempt -- until
      // somebody happens to make that attempt. What this does NOT catch:
      // whether a REAL PostgREST response embeds a to-one `occasions`
      // relationship as a bare object (matching this mock and matching how
      // lib/actions/groups.ts's `gm.groups` already behaves in this
      // codebase) rather than an array -- that is a live-wiring risk no
      // mock-based test can see.
      supabase = createSupabaseMock({
        wishlist_claims: [
          {
            data: [
              {
                item_id: "item-1",
                claimed_by: "user_a",
                occasion_id: OCCASION_ID,
                occasions: { occasion_date: "2026-06-01" },
              },
            ],
            error: null,
          },
        ],
      });

      const result = await getActiveClaims(["item-1"]);

      expect(result).toEqual({ data: {} });
    });

    it("keeps a lapsed claim whose item was already PURCHASED", async () => {
      // The normal end state of every fulfilled gift: claim it, buy it, then
      // the occasion passes. claim_wishlist_item() refuses a new claim on a
      // purchased item (20260911100002_claim_rpcs.sql:50-52) BEFORE it ever
      // reaches the lapsed-release, so such a claim is never released -- it
      // is the standing record of who bought it. A read path that lapses it
      // anyway disagrees with the RPC about the same row.
      //
      // What would make this fail: applying the date comparison without
      // checking `purchased` first -- which is exactly what shipped. The
      // visible damage is not subtle: every viewer sees a "Purchased" badge
      // AND an "I'll get this" button that can only ever error, and the
      // person who actually bought it loses their own Undo/Unclaim controls,
      // because those derive from this result.
      //
      // The bought mark comes from visible_item_marks(). What this does NOT
      // catch: whether visible_item_marks() answers the item for this caller
      // -- it does for an item they can see and do not own, which every item
      // on a list they have just read is; 26_own_contact_and_item_marks.sql
      // covers the function itself.
      rpc.mockResolvedValue(marks({ item_id: "item-1", purchased: true, out_of_stock_marked_by: null }));
      supabase = createSupabaseMock({
        wishlist_claims: [
          {
            data: [
              {
                item_id: "item-1",
                claimed_by: "user_a",
                occasion_id: OCCASION_ID,
                occasions: { occasion_date: "2026-06-01" },
              },
            ],
            error: null,
          },
        ],
      });

      const result = await getActiveClaims(["item-1"]);

      expect(result).toEqual({
        data: { "item-1": { claimedBy: "user_a", occasionId: OCCASION_ID } },
      });
    });

    it("includes a claim whose linked occasion is today or in the future", async () => {
      // What would make this fail: an off-by-one in the comparison (e.g.
      // strict `>` instead of `>=`, which would wrongly exclude an occasion
      // dated exactly today -- the boundary this test pins with item-1).
      // What this does NOT catch: whether ISO 8601 (YYYY-MM-DD) string
      // comparison agrees with Postgres's own date comparison for every
      // value it could hand back -- both sides here are plain ISO strings,
      // which sort identically to a numeric date comparison, so a
      // differently-formatted date would not be caught by this test.
      supabase = createSupabaseMock({
        wishlist_claims: [
          {
            data: [
              {
                item_id: "item-1",
                claimed_by: "user_a",
                occasion_id: OCCASION_ID,
                occasions: { occasion_date: TODAY },
              },
              {
                item_id: "item-2",
                claimed_by: "user_b",
                occasion_id: OCCASION_ID,
                occasions: { occasion_date: "2026-06-20" },
              },
            ],
            error: null,
          },
        ],
      });

      const result = await getActiveClaims(["item-1", "item-2"]);

      expect(result).toEqual({
        data: {
          "item-1": { claimedBy: "user_a", occasionId: OCCASION_ID },
          "item-2": { claimedBy: "user_b", occasionId: OCCASION_ID },
        },
      });
    });

    it("includes an unscoped claim (occasion_id null), because it never lapses", async () => {
      // What would make this fail: applying the date check even when
      // occasion_id is null -- there is no date to check an unscoped claim
      // against ("An unscoped claim never auto-releases," design doc
      // :280-282). What this does NOT catch: whether an unscoped claim is
      // correctly constructed in the first place -- claimItem's own "claims
      // unscoped when kind is null" test above covers what gets sent to the
      // RPC; this only covers reading one back.
      supabase = createSupabaseMock({
        wishlist_claims: [
          {
            data: [
              {
                item_id: "item-1",
                claimed_by: "user_a",
                occasion_id: null,
                occasions: null,
              },
            ],
            error: null,
          },
        ],
      });

      const result = await getActiveClaims(["item-1"]);

      expect(result).toEqual({
        data: { "item-1": { claimedBy: "user_a", occasionId: null } },
      });
    });
  });

  it("returns a generic message on a select error, without leaking provider detail", async () => {
    supabase = createSupabaseMock({
      wishlist_claims: [
        { data: null, error: { code: "42501", message: "permission denied" } },
      ],
    });

    const result = await getActiveClaims(["item-1"]);

    expect(result).toEqual({
      error: "Failed to load claims. Please try again.",
    });
  });

  it("returns Not authenticated when signed out, without touching the database", async () => {
    getUserId.mockResolvedValue(null);

    const result = await getActiveClaims(["item-1"]);

    expect(result).toEqual({ error: "Not authenticated" });
    expect(fromSpy).not.toHaveBeenCalled();
  });
});
