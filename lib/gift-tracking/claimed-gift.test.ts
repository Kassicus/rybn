import { describe, it, expect } from "vitest";
import type { ClaimRow, RecipientRow, StoredGift } from "@/lib/mobile/gifts";
import { memoryGiftStore } from "@/lib/mobile/test-gift-store";
import { oven } from "@/lib/mobile/test-shopping-mocks";
import { IDS, SAM, TODAY, world } from "@/lib/mobile/test-shopping";
import { dropClaimedGift, fileClaimedItem, isGiftStillClaimed } from "./claimed-gift";

/**
 * What the site does with the tracker when an item is claimed or unclaimed. The filing itself is the app's
 * (lib/mobile/reconcile.ts, tested there); these pin which claim is filed, what the site is told, and what an
 * unclaim removes. Sam is the caller; the world is the app's fixture world.
 */

const w = world();
/** An item of Mom's that is in no fixture: a second claim of Sam's with no gift yet. */
const KETTLE = "d0a1b2c3-0099-4a00-8000-000000000099";
const seeded = (extra: { claims?: ClaimRow[]; gifts?: StoredGift[]; recipients?: RecipientRow[]; failInsertGift?: Error } = {}) =>
  memoryGiftStore(SAM, {
    failInsertGift: extra.failInsertGift,
    claims: [...w.claims, ...(extra.claims ?? [])],
    gifts: [...w.gifts, ...(extra.gifts ?? [])].map((g) => ({ ...g, user_id: SAM })),
    recipients: (extra.recipients ?? w.recipients).map((r) => ({ ...r, user_id: SAM })),
  });
const forItem = (s: ReturnType<typeof seeded>, itemId: string) => s.allGifts().filter((g) => g.wishlist_item_id === itemId);
const filedOven = (over: Partial<StoredGift> = {}): StoredGift => ({
  id: "bbbbbbbb-0000-4000-8000-000000000001", recipient_id: IDS.recipientMom, name: "Le Creuset Dutch oven",
  description: "5.5 qt, Flame", photo_url: null, product_link: "https://www.example.com/dutch-oven", price: 419.95,
  status: "planned", wishlist_item_id: IDS.dutchOven, from_list: true, occasion_id: IDS.momBirthday, season_year: 2027,
  notes: null, is_archived: false, created_at: "2026-11-10T09:00:00.000000+00:00", updated_at: "2026-11-10T09:00:00.000000+00:00",
  ...over,
});

describe("fileClaimedItem", () => {
  it("files the claimed item as a gift for the item's owner, and says where it is", async () => {
    const s = seeded({ claims: [oven()] });
    const told = await fileClaimedItem(s, IDS.dutchOven, TODAY);

    const [gift] = forItem(s, IDS.dutchOven);
    expect(gift).toMatchObject({
      recipient_id: IDS.recipientMom, name: "Le Creuset Dutch oven", status: "planned", from_list: true,
      occasion_id: IDS.momBirthday,
    });
    expect(told).toEqual({ giftId: gift.id, recipientId: IDS.recipientMom, recipientName: "Mom" });
  });

  it("makes the owner a recipient when the tracker has none for them, with nobody typed and nothing picked", async () => {
    const s = seeded({ claims: [oven()], recipients: [] });
    const told = await fileClaimedItem(s, IDS.dutchOven, TODAY);

    expect(s.allRecipients()).toEqual([expect.objectContaining({ name: "Mom", person_id: "user_2momABC" })]);
    expect(told).toMatchObject({ recipientId: s.allRecipients()[0].id, recipientName: "Mom" });
    expect(forItem(s, IDS.dutchOven)).toHaveLength(1);
  });

  it("files only the item asked for, leaving the caller's other unfiled claims alone", async () => {
    const other = oven({ itemId: KETTLE }, { id: KETTLE, title: "Kettle" });
    const before = seeded({ claims: [oven(), other] }).allGifts().length;
    const s = seeded({ claims: [oven(), other] });
    await fileClaimedItem(s, IDS.dutchOven, TODAY);

    expect(s.allGifts()).toHaveLength(before + 1);
    expect(s.writes.filter((x) => x.startsWith("insertGift"))).toEqual(["insertGift:Le Creuset Dutch oven"]);
  });

  it("answers the gift already filed for the item, without adding another", async () => {
    const s = seeded({ claims: [oven()], gifts: [filedOven()] });
    const told = await fileClaimedItem(s, IDS.dutchOven, TODAY);

    expect(told).toEqual({ giftId: "bbbbbbbb-0000-4000-8000-000000000001", recipientId: IDS.recipientMom, recipientName: "Mom" });
    expect(s.writes).toEqual([]);
  });

  it("answers null and writes nothing when the caller holds no claim on the item", async () => {
    const s = seeded();
    expect(await fileClaimedItem(s, IDS.dutchOven, TODAY)).toBeNull();
    expect(s.writes).toEqual([]);
  });

  it("answers null and writes nothing for a claim whose occasion has passed", async () => {
    const s = seeded({ claims: [oven({ occasionDate: "2026-11-01" })] });
    expect(await fileClaimedItem(s, IDS.dutchOven, TODAY)).toBeNull();
    expect(s.writes).toEqual([]);
  });

  it("answers null and writes nothing for a claim on an item the caller can no longer see", async () => {
    const s = seeded({ claims: [{ ...oven(), item: null, owner: null }] });
    expect(await fileClaimedItem(s, IDS.dutchOven, TODAY)).toBeNull();
    expect(s.writes).toEqual([]);
  });

  it("lets a failure to file reach its caller", async () => {
    const s = seeded({ claims: [oven()], failInsertGift: new Error("insertGift failed") });
    await expect(fileClaimedItem(s, IDS.dutchOven, TODAY)).rejects.toThrow("insertGift failed");
  });
});

describe("dropClaimedGift", () => {
  it("removes the item's gift while it is still at the first step", async () => {
    const s = seeded({ gifts: [filedOven()] });
    expect(await dropClaimedGift(s, IDS.dutchOven)).toBe(true);
    expect(forItem(s, IDS.dutchOven)).toEqual([]);
  });

  it.each(["ordered", "arrived", "wrapped", "given"] as const)("keeps a gift that has moved on to %s", async (status) => {
    const s = seeded({ gifts: [filedOven({ status })] });
    expect(await dropClaimedGift(s, IDS.dutchOven)).toBe(false);
    expect(forItem(s, IDS.dutchOven)).toHaveLength(1);
    expect(s.writes).toEqual([]);
  });

  it("removes nothing when the item has no gift, and leaves every other gift", async () => {
    const s = seeded();
    const before = s.allGifts().length;
    expect(await dropClaimedGift(s, IDS.dutchOven)).toBe(false);
    expect(s.allGifts()).toHaveLength(before);
    expect(s.writes).toEqual([]);
  });

  it("never removes a hand-added gift of the same name", async () => {
    const s = seeded({ gifts: [filedOven({ wishlist_item_id: null, from_list: false })] });
    expect(await dropClaimedGift(s, IDS.dutchOven)).toBe(false);
    expect(s.allGifts().some((g) => g.id === "bbbbbbbb-0000-4000-8000-000000000001")).toBe(true);
  });
});

describe("isGiftStillClaimed", () => {
  const GIFT = "bbbbbbbb-0000-4000-8000-000000000001";

  it("is true for a gift whose item the caller holds a claim on and can see", async () => {
    const s = seeded({ claims: [oven()], gifts: [filedOven()] });
    expect(await isGiftStillClaimed(s, GIFT, TODAY)).toBe(true);
  });

  it.each(["planned", "ordered", "arrived", "wrapped", "given"] as const)("is true at %s too, while the claim is held", async (status) => {
    const s = seeded({ claims: [oven()], gifts: [filedOven({ status })] });
    expect(await isGiftStillClaimed(s, GIFT, TODAY)).toBe(true);
  });

  it("is false once the claim has been given up", async () => {
    const s = seeded({ gifts: [filedOven()] });
    expect(await isGiftStillClaimed(s, GIFT, TODAY)).toBe(false);
  });

  it("is false for a claim whose occasion has passed", async () => {
    const s = seeded({ claims: [oven({ occasionDate: "2026-11-01" })], gifts: [filedOven()] });
    expect(await isGiftStillClaimed(s, GIFT, TODAY)).toBe(false);
  });

  it("is false when the caller can no longer see the item, which has nowhere to be unclaimed from", async () => {
    const s = seeded({ claims: [{ ...oven(), item: null, owner: null }], gifts: [filedOven()] });
    expect(await isGiftStillClaimed(s, GIFT, TODAY)).toBe(false);
  });

  it("is false for a hand-added gift, whatever it is called", async () => {
    const s = seeded({ claims: [oven()], gifts: [filedOven({ wishlist_item_id: null, from_list: false })] });
    expect(await isGiftStillClaimed(s, GIFT, TODAY)).toBe(false);
  });

  it("is false for a gift that is not the caller's, or is not there", async () => {
    const s = seeded({ claims: [oven()] });
    expect(await isGiftStillClaimed(s, GIFT, TODAY)).toBe(false);
  });

  it("writes nothing", async () => {
    const s = seeded({ claims: [oven()], gifts: [filedOven()] });
    await isGiftStillClaimed(s, GIFT, TODAY);
    expect(s.writes).toEqual([]);
  });
});
