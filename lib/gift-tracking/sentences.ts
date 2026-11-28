/**
 * The fixed sentences the gift tracker's actions answer (lib/actions/gift-tracking.ts), in one module that is not
 * "use server", so the actions and the app's routes (lib/mobile) read the same words.
 */
export const RECIPIENT_SENTENCES = { nameTaken: "You already have a recipient with this name" } as const;

/**
 * stillClaimed: the site's refusal to delete a gift whose item the person still has claimed. Unclaiming the item on
 * the wishlist takes a gift at the first step out of the tracker with it; one that has moved on stays, and can then be
 * deleted.
 */
export const GIFT_SENTENCES = {
  stillClaimed: "You still have this item claimed. Unclaim it on their wishlist first.",
} as const;
