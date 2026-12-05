"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/auth/require-auth";
import { isClaimActive, todayISO } from "@/lib/claims/active";
import {
  dropClaimedGift,
  fileClaimedItem,
  type ClaimedGift,
} from "@/lib/gift-tracking/claimed-gift";
import { createGiftStore } from "@/lib/mobile/gift-store-live";
import { isClaimDataError } from "@/lib/mobile/reconcile";
import { readVisibleMarks } from "@/lib/wishlist/marks";

/**
 * Claim / release / read layer for public.wishlist_claims
 * (20260911100001_wishlist_claims.sql), backed entirely by the SECURITY
 * DEFINER RPCs from 20260911100000_celebrated_occasion_for_claims.sql and
 * 20260911100002_claim_rpcs.sql. `wishlist_items.claimed_by`/`claimed_at`
 * are gone (20260911100003_drop_item_claim_columns.sql); this file is their
 * replacement.
 *
 * Every function here uses the USER-SCOPED client (@/lib/supabase/server),
 * never the admin client: all three RPCs pin themselves to
 * requesting_user_id() and raise `not authenticated` (28000) when that is
 * null, so the admin client -- which carries no Clerk subject -- would make
 * every one of them fail. Shaped on lib/actions/occasions.ts and
 * lib/actions/item-occasions.ts: getUserId() before createClient() so a
 * signed-out caller never even builds a client, a generic caller-facing
 * message with the provider detail logged server-side for anything
 * unexpected, and the empty-list short circuit in getActiveClaims running
 * before either.
 *
 * The one deliberate departure from that shared shape: get_or_create_
 * celebrated_occasion and claim_wishlist_item both raise with errcode 22023
 * and a message already written for an end user (see their own migrations --
 * "that item is not available to claim", "you cannot claim your own item",
 * "that item has already been purchased", "that occasion is not available",
 * "somebody has already claimed that item", "no visible % for that person").
 * Those are passed straight through instead of being replaced by a generic
 * string; only a non-22023 error is swapped for one and logged.
 *
 * A claim and its tracked gift are one thing, here as in the app: claimItem
 * files the claimed item in the caller's gift tracker for the item's owner,
 * and releaseClaim takes it out again while it is still at the first step.
 * Both go through lib/gift-tracking/claimed-gift.ts, which uses the app's own
 * filing (lib/mobile/reconcile.ts), so it makes no difference which of the two
 * a claim was made in. Nobody is asked who the gift is for.
 */

/** What a failure in the tracker is logged as: an id and a code for one claim's own data, the error for a fault. */
function logTrackerFailure(what: string, itemId: string, e: unknown): void {
  if (isClaimDataError(e)) {
    console.error(`${what}: item ${itemId}: ${e.code}`);
    return;
  }
  console.error(`${what}: item ${itemId}:`, e);
}

/**
 * The gift for a claim that was just made, or null when it could not be filed.
 *
 * Never throws. On the site the claim is what the other shoppers see, so it
 * stands whether or not its gift was filed; the app files a claim that has no
 * gift the next time it shows gifts (reconcileGifts).
 */
async function fileGiftForClaim(
  userId: string,
  itemId: string
): Promise<ClaimedGift | null> {
  try {
    const store = await createGiftStore(userId);
    const gift = await fileClaimedItem(store, itemId, todayISO());
    if (gift) {
      revalidatePath("/gift-tracker");
      revalidatePath(`/gift-tracker/${gift.recipientId}`);
    }
    return gift;
  } catch (e) {
    logTrackerFailure("claimItem: the claim stands but its gift was not filed", itemId, e);
    return null;
  }
}

/**
 * After a release: the item's gift leaves the tracker while it is still at
 * the first step. Never throws; a gift left behind can be removed by hand.
 */
async function dropGiftForReleasedClaim(
  userId: string,
  itemId: string
): Promise<void> {
  try {
    const store = await createGiftStore(userId);
    if (await dropClaimedGift(store, itemId)) {
      revalidatePath("/gift-tracker");
    }
  } catch (e) {
    logTrackerFailure("releaseClaim: the claim was released but its gift was not removed", itemId, e);
  }
}

export async function claimItem(
  itemId: string,
  celebrantId: string,
  kind: "birthday" | "anniversary" | null
): Promise<
  { data: { claimId: string; gift: ClaimedGift | null } } | { error: string }
> {
  const userId = await getUserId();
  if (!userId) {
    return { error: "Not authenticated" };
  }

  const supabase = await createClient();

  // kind === null means an UNSCOPED claim: skip materialization entirely
  // and hand claim_wishlist_item a null p_occasion_id directly. Only when a
  // kind is given do we need an occasion id to label the claim with, and
  // that occasion is the CELEBRANT's (get_or_create_celebrated_occasion),
  // not the caller's own get_or_create_occasion -- the caller is claiming a
  // gift for somebody else's birthday or anniversary, not tagging their own.
  let occasionId: string | null = null;

  if (kind !== null) {
    const { data, error } = await supabase.rpc(
      "get_or_create_celebrated_occasion",
      { p_celebrant_id: celebrantId, p_kind: kind }
    );

    if (error) {
      if (error.code === "22023") {
        return { error: error.message };
      }
      console.error(
        "claimItem: get_or_create_celebrated_occasion failed",
        error
      );
      return { error: "Failed to claim this item. Please try again." };
    }

    if (!data) {
      console.error(
        "claimItem: get_or_create_celebrated_occasion returned no occasion id"
      );
      return { error: "Failed to claim this item. Please try again." };
    }

    occasionId = data;
  }

  const { data: claimId, error: claimError } = await supabase.rpc(
    "claim_wishlist_item",
    { p_item_id: itemId, p_occasion_id: occasionId }
  );

  if (claimError) {
    if (claimError.code === "22023") {
      return { error: claimError.message };
    }
    console.error("claimItem: claim_wishlist_item failed", claimError);
    return { error: "Failed to claim this item. Please try again." };
  }

  if (!claimId) {
    console.error("claimItem: claim_wishlist_item returned no claim id");
    return { error: "Failed to claim this item. Please try again." };
  }

  // The claim stands. Its gift is filed for the item's owner; `gift` is null
  // when that could not be done, and the claim is kept all the same.
  const gift = await fileGiftForClaim(userId, itemId);

  return { data: { claimId, gift } };
}

/**
 * Releasing the CALLER's own claim. release_wishlist_claim() returns false
 * (not an error) when there was nothing of the caller's left to release --
 * an unclaim that finds nothing is not exceptional, so { ok: false } is the
 * right shape, not { error }.
 *
 * An item marked purchased is freed by the same call: release_wishlist_claim()
 * takes the purchased mark off together with the claim it was made under
 * (20261205000000_release_frees_a_bought_item.sql), so the item is never left
 * purchased with nobody holding it, which nobody could then claim or un-mark.
 * ClaimActions asks before it unclaims a purchased item. The app's own release
 * refuses one instead, before it calls this.
 *
 * Either way the item's gift then leaves the caller's tracker, while it is
 * still at the first step; one that has moved on is kept. The app's own
 * release (lib/mobile/claim-live.ts) calls this and then looks for the gift
 * itself, which by then is gone.
 */
export async function releaseClaim(
  itemId: string
): Promise<{ ok: boolean } | { error: string }> {
  const userId = await getUserId();
  if (!userId) {
    return { error: "Not authenticated" };
  }

  const supabase = await createClient();

  const { data, error } = await supabase.rpc("release_wishlist_claim", {
    p_item_id: itemId,
  });

  if (error) {
    console.error("releaseClaim: release_wishlist_claim failed", error);
    return { error: "Failed to release this claim. Please try again." };
  }

  await dropGiftForReleasedClaim(userId, itemId);

  return { ok: data === true };
}

/**
 * A claim row together with its linked occasion's date, when it has one --
 * the shape the embedded select below returns. The FK (occasion_id) lives on
 * wishlist_claims, so this is a to-one embed: `occasions` is a single object
 * or null, never an array, the same way lib/actions/groups.ts's `gm.groups`
 * and lib/actions/gifts.ts's `m.group_gifts` are.
 */
type ActiveClaimRow = {
  item_id: string;
  claimed_by: string;
  occasion_id: string | null;
  occasions: { occasion_date: string } | null;
};

/**
 * Every ACTIVE claim among the given items, keyed by item id. An item with
 * no active claim is simply absent from the result, not present with a null
 * value -- same convention getTagsForItems() uses for tags.
 *
 * ACTIVE, per _planning/2026-09-10-gift-giving-occasions-design.md:260-267
 * and 20260911100002_claim_rpcs.sql's own header, is `released_at is null
 * AND (occasion_id is null OR occasion.occasion_date >= current_date)` --
 * not `released_at is null` alone. The unique index and claim_wishlist_item()
 * only ever self-heal a lapsed claim on the NEXT claim attempt for that item
 * (20260911100002_claim_rpcs.sql:95-104); nothing else releases it. Without
 * applying the date half here too, an item claimed for an occasion that has
 * already passed would keep rendering as "claimed" to every other giver --
 * looking taken while actually available -- until somebody happens to try
 * claiming it again. "Reads use that definition directly" is the design
 * doc's own words for exactly this.
 *
 * The date half is applied here, in TypeScript, against occasion_date
 * embedded from `occasions` via the wishlist_claims_occasion_id_fkey
 * relationship -- not as a second `.eq`/`.gte` filter, which cannot express
 * an OR across a claim's own null occasion_id and a joined table's column in
 * one query without a raw filter string. The `released_at is null` half
 * stays a real query filter, same as before.
 *
 * Whether each claimed item is bought, which the predicate also needs, is read
 * with one visible_item_marks() call for the items whose claims came back; no
 * call is made when none did. A failure there is logged and answered as a
 * failed select is.
 *
 * The empty-list short circuit runs BEFORE getUserId() or createClient() are
 * even called, matching getTagsForItems() (lib/actions/item-occasions.ts):
 * Task 6 calls this once per wishlist render, so an empty item list (a page
 * with nothing on it yet) must not cost a database round trip.
 *
 * Read access is gated by wishlist_claims' own SELECT policy -- visible to
 * anyone who can see the ITEM, except the item's own owner -- so this can
 * safely be called for another person's items and simply returns nothing
 * for the caller's own.
 */
export async function getActiveClaims(
  itemIds: string[]
): Promise<
  | { data: Record<string, { claimedBy: string; occasionId: string | null }> }
  | { error: string }
> {
  if (itemIds.length === 0) {
    return { data: {} };
  }

  const userId = await getUserId();
  if (!userId) {
    return { error: "Not authenticated" };
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("wishlist_claims")
    .select("item_id, claimed_by, occasion_id, occasions ( occasion_date )")
    .in("item_id", itemIds)
    .is("released_at", null);

  if (error) {
    console.error("getActiveClaims: select failed", error);
    return { error: "Failed to load claims. Please try again." };
  }

  const rows = (data ?? []) as unknown as ActiveClaimRow[];
  if (rows.length === 0) {
    return { data: {} };
  }

  const read = await readVisibleMarks(
    supabase,
    rows.map((row) => row.item_id),
  );
  if ("error" in read) {
    console.error("getActiveClaims: visible_item_marks failed", read.error);
    return { error: "Failed to load claims. Please try again." };
  }

  // Read once for the whole batch, not per row: a result spanning midnight
  // would otherwise apply two different "todays" within one response.
  const today = todayISO();

  const result: Record<string, { claimedBy: string; occasionId: string | null }> =
    {};
  for (const row of rows) {
    // Optional chaining, not `row.occasions !== null`: a real PostgREST
    // response with no matching occasion embeds `occasions` as `null`, but a
    // hand-built test fixture that simply omits the key would leave it
    // `undefined` -- and `undefined !== null` is `true` in JS, which would
    // have made the very next line throw on `row.occasions.occasion_date`.
    // `?.` collapses both "no embed" shapes to the same `null` fallback.
    const occasionDate = row.occasions?.occasion_date ?? null;

    // Whether a claim is active is decided by lib/claims/active.ts, the one
    // definition every TypeScript caller shares, markAsPurchased()'s check
    // included.
    const active = isClaimActive(
      {
        occasionId: row.occasion_id,
        occasionDate,
        itemPurchased: read.marks.get(row.item_id)?.purchased ?? false,
      },
      today,
    );

    if (!active) continue;

    result[row.item_id] = {
      claimedBy: row.claimed_by,
      occasionId: row.occasion_id,
    };
  }

  return { data: result };
}
