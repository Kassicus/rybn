import { describe, it, expect, vi, beforeEach } from "vitest";
import { memoryGiftStore, type MemoryGiftStore } from "@/lib/mobile/test-gift-store";
import { oven } from "@/lib/mobile/test-shopping-mocks";
import { IDS } from "@/lib/mobile/test-shopping";

/**
 * The action the site's gift tracker calls once when it opens. Mocked as ./claims.test.ts mocks: the signed-in user,
 * next/cache, and the tracker itself (createGiftStore) with the in-memory store the app's tests use.
 */

const getUserId = vi.fn();
vi.mock("@/lib/auth/require-auth", () => ({ getUserId: () => getUserId() }));

const refresh = vi.fn();
vi.mock("next/cache", () => ({ refresh: (...args: unknown[]) => refresh(...args) }));

let giftStore: MemoryGiftStore;
const createGiftStore = vi.fn();
vi.mock("@/lib/mobile/gift-store-live", () => ({
  createGiftStore: (...args: unknown[]) => createGiftStore(...args),
}));

const { syncGiftTracker } = await import("./tracker-sync");

/** A claim with no occasion, so it is held whatever today's date is. */
const ovenClaim = () => oven({ occasionId: null, occasionDate: null });

beforeEach(() => {
  vi.clearAllMocks();
  getUserId.mockResolvedValue("user_123");
  giftStore = memoryGiftStore("user_123");
  createGiftStore.mockImplementation(async () => giftStore);
});

describe("syncGiftTracker", () => {
  it("files the caller's claims that have no gift, and has the page drawn again", async () => {
    giftStore = memoryGiftStore("user_123", { claims: [ovenClaim()] });

    const result = await syncGiftTracker();

    expect(result).toEqual({ changed: true });
    expect(giftStore.allGifts()).toEqual([
      expect.objectContaining({ name: "Le Creuset Dutch oven", wishlist_item_id: IDS.dutchOven, from_list: true }),
    ]);
    expect(giftStore.allRecipients()).toEqual([expect.objectContaining({ name: "Mom", person_id: "user_2momABC" })]);
    expect(createGiftStore).toHaveBeenCalledWith("user_123");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("leaves the page as it is when there was nothing to bring in", async () => {
    // What would make this fail: refreshing on every open, which redraws the page for nothing each time.
    const result = await syncGiftTracker();

    expect(result).toEqual({ changed: false });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("answers a plain sentence, without throwing or redrawing, when the tracker cannot be read", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    createGiftStore.mockRejectedValue(new Error("activeClaims failed: 57014 canceling statement due to statement timeout"));

    const result = await syncGiftTracker();

    expect(result).toEqual({ error: "Failed to update your Gift Tracker. Please try again." });
    expect(logged).toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    logged.mockRestore();
  });

  it("returns Not authenticated when signed out, without reaching the tracker", async () => {
    getUserId.mockResolvedValue(null);

    const result = await syncGiftTracker();

    expect(result).toEqual({ error: "Not authenticated" });
    expect(createGiftStore).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
