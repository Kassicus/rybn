import { describe, it, expect, vi, beforeEach } from "vitest";
import type { StoredGift } from "@/lib/mobile/gifts";
import { memoryGiftStore, type MemoryGiftStore } from "@/lib/mobile/test-gift-store";
import { oven } from "@/lib/mobile/test-shopping-mocks";
import { IDS } from "@/lib/mobile/test-shopping";

/**
 * deleteGift's one rule of its own: a gift for an item the caller still has claimed is not deleted from the tracker.
 * Opening the tracker files every such claim again (lib/gift-tracking/tracker-sync.ts), so a deleted one would only
 * come back; unclaiming the item is how it leaves.
 *
 * Mocked as ./claims.test.ts mocks: the signed-in user, next/cache, the caller's Supabase client (only the delete
 * this action issues), and the tracker's reads (createGiftStore) with the in-memory store the app's tests use.
 */

const getUserId = vi.fn();
vi.mock("@/lib/auth/require-auth", () => ({ getUserId: () => getUserId() }));

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));

// Signing a gift's photo reaches storage; deleteGift never signs one.
vi.mock("@/lib/supabase/signed-image", () => ({
  withSignedGiftPhoto: async (g: unknown) => g,
  withSignedGiftPhotos: async (g: unknown) => g,
}));

const deleted = vi.fn();
let deleteAnswer: { error: { message: string } | null };
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from(table: string) {
      const filters: unknown[][] = [];
      const chain = {
        delete: () => chain,
        eq: (...args: unknown[]) => {
          filters.push(args);
          return chain;
        },
        then: (resolve: (value: unknown) => unknown) => {
          deleted(table, filters);
          return Promise.resolve(deleteAnswer).then(resolve);
        },
      };
      return chain;
    },
  }),
}));

let giftStore: MemoryGiftStore;
const createGiftStore = vi.fn();
vi.mock("@/lib/mobile/gift-store-live", () => ({
  createGiftStore: (...args: unknown[]) => createGiftStore(...args),
}));

const { deleteGift } = await import("./gift-tracking");
const { GIFT_SENTENCES } = await import("@/lib/gift-tracking/sentences");

const GIFT_ID = "bbbbbbbb-0000-4000-8000-000000000001";
/** With no occasion, so the claim is held whatever today's date is. */
const ovenClaim = () => oven({ occasionId: null, occasionDate: null });
const ovenGift = (over: Partial<StoredGift> = {}): StoredGift & { user_id: string } => ({
  id: GIFT_ID, user_id: "user_123", recipient_id: "f0e1d2c3-0001-4c00-8000-000000000001", name: "Le Creuset Dutch oven",
  description: "5.5 qt, Flame", photo_url: null, product_link: "https://www.example.com/dutch-oven", price: 419.95,
  status: "planned", wishlist_item_id: IDS.dutchOven, from_list: true, occasion_id: null, season_year: 2026,
  notes: null, is_archived: false, created_at: "2026-11-10T09:00:00.000000+00:00", updated_at: "2026-11-10T09:00:00.000000+00:00",
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  getUserId.mockResolvedValue("user_123");
  deleteAnswer = { error: null };
  giftStore = memoryGiftStore("user_123");
  createGiftStore.mockImplementation(async () => giftStore);
});

const theDelete = () => ["tracked_gifts", [["id", GIFT_ID], ["user_id", "user_123"]]];

describe("deleteGift", () => {
  it("refuses a gift whose item the caller still has claimed, and says to unclaim it", async () => {
    // What would make this fail: deleting it, after which opening the tracker files the claim again.
    giftStore = memoryGiftStore("user_123", { claims: [ovenClaim()], gifts: [ovenGift()] });

    const result = await deleteGift(GIFT_ID);

    expect(result).toEqual({ error: "You still have this item claimed. Unclaim it on their wishlist first." });
    expect(result).toEqual({ error: GIFT_SENTENCES.stillClaimed });
    expect(deleted).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses it at any step, not only the first", async () => {
    giftStore = memoryGiftStore("user_123", { claims: [ovenClaim()], gifts: [ovenGift({ status: "wrapped" })] });

    expect(await deleteGift(GIFT_ID)).toEqual({ error: GIFT_SENTENCES.stillClaimed });
    expect(deleted).not.toHaveBeenCalled();
  });

  it("deletes a hand-added gift", async () => {
    giftStore = memoryGiftStore("user_123", {
      claims: [ovenClaim()], gifts: [ovenGift({ wishlist_item_id: null, from_list: false })],
    });

    const result = await deleteGift(GIFT_ID);

    expect(result).toEqual({ success: true });
    expect(deleted).toHaveBeenCalledTimes(1);
    expect(deleted).toHaveBeenCalledWith(...theDelete());
    expect(revalidatePath).toHaveBeenCalledWith("/gift-tracker");
  });

  it("deletes a gift from a list once its claim has been given up", async () => {
    giftStore = memoryGiftStore("user_123", { gifts: [ovenGift({ status: "ordered" })] });

    expect(await deleteGift(GIFT_ID)).toEqual({ success: true });
    expect(deleted).toHaveBeenCalledWith(...theDelete());
  });

  it("deletes a gift whose item the caller can no longer see", async () => {
    giftStore = memoryGiftStore("user_123", { claims: [{ ...ovenClaim(), item: null, owner: null }], gifts: [ovenGift()] });

    expect(await deleteGift(GIFT_ID)).toEqual({ success: true });
    expect(deleted).toHaveBeenCalledWith(...theDelete());
  });

  it("deletes nothing, and answers a plain sentence, when it cannot tell whether the item is still claimed", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    createGiftStore.mockRejectedValue(new Error("gifts failed: 57014 canceling statement due to statement timeout"));

    const result = await deleteGift(GIFT_ID);

    expect(result).toEqual({ error: "Failed to delete this gift. Please try again." });
    expect(deleted).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });

  it("answers the database's own failure of the delete as before", async () => {
    giftStore = memoryGiftStore("user_123", { gifts: [ovenGift({ wishlist_item_id: null, from_list: false })] });
    deleteAnswer = { error: { message: "delete refused" } };

    expect(await deleteGift(GIFT_ID)).toEqual({ error: "delete refused" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("returns Not authenticated when signed out, without reaching the tracker", async () => {
    getUserId.mockResolvedValue(null);

    expect(await deleteGift(GIFT_ID)).toEqual({ error: "Not authenticated" });
    expect(createGiftStore).not.toHaveBeenCalled();
    expect(deleted).not.toHaveBeenCalled();
  });
});
