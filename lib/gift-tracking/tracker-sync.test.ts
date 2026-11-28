import { describe, it, expect } from "vitest";
import type { ClaimRow, StoredGift } from "@/lib/mobile/gifts";
import { memoryGiftStore } from "@/lib/mobile/test-gift-store";
import { oven } from "@/lib/mobile/test-shopping-mocks";
import { IDS, SAM, TODAY, world } from "@/lib/mobile/test-shopping";
import { bringTrackerUpToDate } from "./tracker-sync";

/**
 * What opening the site's gift tracker does: the caller's claims are brought into it as the app brings them
 * (reconcileGifts, tested in lib/mobile/reconcile.test.ts). These pin that it is that pass, and that the answer says
 * whether anything was written, which is what decides whether the page is drawn again.
 */

const w = world();
const seeded = (extra: { claims?: ClaimRow[]; gifts?: StoredGift[]; failInsertGift?: Error & { code?: string } } = {}) =>
  memoryGiftStore(SAM, {
    failInsertGift: extra.failInsertGift,
    claims: [...w.claims, ...(extra.claims ?? [])],
    gifts: [...w.gifts, ...(extra.gifts ?? [])].map((g) => ({ ...g, user_id: SAM })),
    recipients: w.recipients.map((r) => ({ ...r, user_id: SAM })),
  });
const forItem = (s: ReturnType<typeof seeded>, itemId: string) => s.allGifts().filter((g) => g.wishlist_item_id === itemId);

describe("bringTrackerUpToDate", () => {
  it("files a claim made before, which has no gift yet, for the item's owner, and says something changed", async () => {
    const s = seeded({ claims: [oven()] });

    expect(await bringTrackerUpToDate(s, TODAY)).toBe(true);
    expect(forItem(s, IDS.dutchOven)).toEqual([
      expect.objectContaining({ recipient_id: IDS.recipientMom, name: "Le Creuset Dutch oven", status: "planned", from_list: true }),
    ]);
  });

  it("files every claim that has no gift, not only one", async () => {
    const kettle = "d0a1b2c3-0099-4a00-8000-000000000099";
    const s = seeded({ claims: [oven(), oven({ itemId: kettle }, { id: kettle, title: "Kettle" })] });

    expect(await bringTrackerUpToDate(s, TODAY)).toBe(true);
    expect(forItem(s, IDS.dutchOven)).toHaveLength(1);
    expect(forItem(s, kettle)).toHaveLength(1);
  });

  it("moves a gift still at the first step on to Ordered once its item is marked bought", async () => {
    const scarf = w.claims.find((c) => c.itemId === IDS.scarf)!;
    const s = memoryGiftStore(SAM, {
      claims: w.claims.map((c) => (c === scarf ? { ...c, item: { ...c.item!, purchased: true } } : c)),
      gifts: w.gifts.map((g) => ({ ...g, user_id: SAM })),
      recipients: w.recipients.map((r) => ({ ...r, user_id: SAM })),
    });
    expect(forItem(s, IDS.scarf)[0].status).toBe("planned");

    expect(await bringTrackerUpToDate(s, TODAY)).toBe(true);
    expect(forItem(s, IDS.scarf)[0].status).toBe("ordered");
  });

  it("writes nothing, and says nothing changed, when the tracker already has every claim", async () => {
    const s = seeded();

    expect(await bringTrackerUpToDate(s, TODAY)).toBe(false);
    expect(s.writes).toEqual([]);
  });

  it("says nothing changed the second time, straight after the first", async () => {
    const s = seeded({ claims: [oven()] });

    expect(await bringTrackerUpToDate(s, TODAY)).toBe(true);
    const after = s.allGifts();
    expect(await bringTrackerUpToDate(s, TODAY)).toBe(false);
    expect(s.allGifts()).toEqual(after);
  });

  it("says nothing changed when the only claim to file is refused by its own data", async () => {
    // A value the table refuses (class 22 or 23) skips that one claim, as it does in the app.
    const refused = Object.assign(new Error("insertGift failed: 23514 check"), { code: "23514" });
    const s = seeded({ claims: [oven()], failInsertGift: refused });

    expect(await bringTrackerUpToDate(s, TODAY)).toBe(false);
    expect(forItem(s, IDS.dutchOven)).toEqual([]);
  });

  it("lets a fault reach its caller", async () => {
    const s = seeded({ claims: [oven()], failInsertGift: new Error("insertGift failed: 57014 timeout") });

    await expect(bringTrackerUpToDate(s, TODAY)).rejects.toThrow("57014");
  });
});
