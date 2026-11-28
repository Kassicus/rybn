import type { GiftStore } from "@/lib/mobile/gift-store";
import { heldItemIds, type ClaimRow, type ClaimedItem } from "@/lib/mobile/gifts";
import { fileClaim } from "@/lib/mobile/reconcile";

/** Where a claim's gift is in the caller's tracker: what the site says after a claim. */
export interface ClaimedGift {
  giftId: string;
  recipientId: string;
  /** The name the tracker has the item's owner under. Null when the recipient's row could not be read back. */
  recipientName: string | null;
}

/**
 * The caller's held claim on one item, filed as a tracked gift for the item's owner. The filing is the app's own
 * (fileClaim), so a claim made on the site and one made in the app give the same gift: under the owner's recipient,
 * made if the tracker has none for them; under the claim's occasion; or the gift already filed for the item.
 *
 * Null, with nothing written, when the caller holds no claim on the item or can no longer see it. A failure to file
 * throws: whoever calls decides what a claim without its gift means.
 */
export async function fileClaimedItem(store: GiftStore, itemId: string, today: string): Promise<ClaimedGift | null> {
  const claim = (await store.activeClaims()).find((c) => c.itemId === itemId);
  if (!claim || claim.item === null || !heldItemIds([claim], today).has(itemId)) return null;
  const gift = await fileClaim(store, claim as ClaimRow & { item: ClaimedItem });
  const recipient = (await store.recipients()).find((r) => r.id === gift.recipient_id);
  return { giftId: gift.id, recipientId: gift.recipient_id, recipientName: recipient?.name ?? null };
}

/**
 * Whether one of the caller's gifts is still claimed: it is for an item they hold a claim on and can still see.
 *
 * The site does not delete such a gift by hand. Opening the tracker files every such claim (bringTrackerUpToDate), so
 * a deleted one would only come back; unclaiming the item is how it leaves. A gift whose item the caller can no longer
 * see is not filed again and has nowhere on the site to be unclaimed from, so it is not counted and may be deleted.
 */
export async function isGiftStillClaimed(store: GiftStore, giftId: string, today: string): Promise<boolean> {
  const gift = (await store.gifts()).find((g) => g.id === giftId);
  if (!gift || gift.wishlist_item_id === null) return false;
  const itemId = gift.wishlist_item_id;
  const claim = (await store.activeClaims()).find((c) => c.itemId === itemId);
  return claim !== undefined && claim.item !== null && heldItemIds([claim], today).has(itemId);
}

/**
 * After the caller gave up their claim on an item: its gift leaves the tracker too, while it is still at the first
 * step. A gift that has moved on (ordered or later) is kept, as the app keeps it: it is being followed, and can be
 * removed by hand. Answers whether a gift was removed.
 */
export async function dropClaimedGift(store: GiftStore, itemId: string): Promise<boolean> {
  const gift = (await store.gifts()).find((g) => g.wishlist_item_id === itemId);
  if (!gift || gift.status !== "planned") return false;
  // Only while it is still at the first step at the moment of the delete itself: a step may land alongside.
  await store.deleteGift(gift.id, { status: "planned" });
  return true;
}
