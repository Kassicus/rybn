import type { GiftStore } from "@/lib/mobile/gift-store";
import { reconcileGifts } from "@/lib/mobile/reconcile";

/**
 * The same store, counting the writes that changed something: a row made, a row changed, a row removed. An insert
 * that clashed and an update that found no row changed nothing and are not counted.
 */
function countingWrites(store: GiftStore): { store: GiftStore; count: () => number } {
  let writes = 0;
  return {
    count: () => writes,
    store: {
      activeClaims: () => store.activeClaims(),
      gifts: () => store.gifts(),
      recipients: () => store.recipients(),
      recipientNotes: () => store.recipientNotes(),
      async insertRecipient(row) {
        const r = await store.insertRecipient(row);
        if (r.ok) writes++;
        return r;
      },
      async insertGift(row) {
        const r = await store.insertGift(row);
        if (r.ok) writes++;
        return r;
      },
      async updateGift(id, patch, expect) {
        const r = await store.updateGift(id, patch, expect);
        if (r !== null && r.ok) writes++;
        return r;
      },
      async deleteGift(id, expect) {
        await store.deleteGift(id, expect);
        writes++;
      },
    },
  };
}

/**
 * What opening the site's gift tracker does first: the caller's claims are brought into it, as the app brings them
 * before it shows gifts (reconcileGifts). A claim with no gift is filed for the item's owner, whichever of the two it
 * was made in and however long ago; a gift still at the first step moves on to Ordered once its item is marked
 * bought; and a gift's occasion is kept in step with its claim's.
 *
 * Answers whether anything was written, so the page is drawn again only when it has something new to show. One
 * claim's own data being refused skips that claim, as in the app; a fault throws.
 */
export async function bringTrackerUpToDate(store: GiftStore, today: string): Promise<boolean> {
  const counted = countingWrites(store);
  await reconcileGifts(counted.store, today);
  return counted.count() > 0;
}
