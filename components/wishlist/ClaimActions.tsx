"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import {
  markAsPurchased,
  markOutOfStock,
  unmarkOutOfStock,
} from "@/lib/actions/wishlist";
import { claimItem, releaseClaim } from "@/lib/actions/claims";
import type { ClaimedGift } from "@/lib/gift-tracking/claimed-gift";
import { Gift, Check, X, ShoppingBag, AlertTriangle } from "lucide-react";

/**
 * What claiming did in the claimer's gift tracker, said once the claim lands.
 *
 * Claiming files the item as a gift for the list's owner (claimItem does it,
 * on the server), so there is nothing to pick here: the note says who the
 * tracker has it under and links to it. `gift` is null when the claim stands
 * but its gift could not be filed, and the note says that instead of nothing.
 *
 * The one thing the person would otherwise be left to notice for themselves:
 * an uploaded wishlist image lives in the OWNER's private storage folder, and
 * there is no durable reference to it a different user's gift row could hold.
 * The signed URL on screen expires within the hour, and the object path is
 * refused on write because it is not the claimer's. So it is not copied, and
 * saying nothing would let the photo vanish silently between two screens.
 */
function GiftTrackerNote({
  gift,
  photoDropped,
  standalone = false,
}: {
  gift: ClaimedGift | null;
  photoDropped?: boolean;
  standalone?: boolean;
}) {
  const frame = standalone ? "pt-3 border-t border-light-border" : "w-full";

  if (gift === null) {
    return (
      <div className={frame}>
        <Text size="sm" variant="secondary">
          Claimed, but it could not be added to your Gift Tracker.
        </Text>
      </div>
    );
  }

  return (
    <div className={frame}>
      <div className="flex items-center gap-1.5 flex-wrap text-sm text-success">
        <Check className="w-4 h-4 shrink-0" />
        <span>
          {gift.recipientName
            ? `Added to your Gift Tracker for ${gift.recipientName}`
            : "Added to your Gift Tracker"}
        </span>
        <Link
          href={`/gift-tracker/${gift.recipientId}/${gift.giftId}`}
          className="underline"
          // The card's row cancels every click inside it; this one is a real link.
          onClick={(e) => e.stopPropagation()}
        >
          View
        </Link>
      </div>
      {photoDropped && (
        <Text size="sm" variant="secondary" className="mt-1">
          Photo not copied. Add your own in the Gift Tracker.
        </Text>
      )}
    </div>
  );
}

interface ClaimActionsProps {
  itemId: string;
  claimedBy: string | null;
  purchased: boolean;
  outOfStockMarkedBy: string | null;
  currentUserId: string;
  /**
   * The occasion this claim ACTION would be scoped to if the viewer claims
   * this item right now -- the wishlist owner's id and the birthday/
   * anniversary currently in view, computed by the page (see
   * app/(dashboard)/wishlist/user/[userId]/page.tsx's `theirOccasion`).
   *
   * BOTH claim surfaces resolve this the same way -- the list card and the
   * item detail page each look for an occasion whose celebrantId is the
   * wishlist owner, inside the same 60-day window. They used to disagree: the
   * detail page passed null unconditionally, so claiming the same item from
   * the card produced a claim that auto-released and claiming it from the
   * detail page produced one that never would. Which button you happened to
   * press decided the semantics.
   *
   * `kind: null` now means what it says -- the owner has no birthday or
   * anniversary inside the window. claimItem() then claims UNSCOPED, which
   * never auto-releases: the honest behaviour when nobody can say what
   * occasion it is for. celebrantId is unused by claimItem() whenever kind is
   * null, but is still required, so callers pass the item's real owner.
   */
  celebrantId: string;
  kind: "birthday" | "anniversary" | null;
  /**
   * Label for the occasion an EXISTING claim (by someone else, or by the
   * current viewer) was made for -- e.g. "Mom's Birthday" -- resolved by the
   * caller via occasionLabel(), independently of `kind`/`celebrantId` above.
   * Null for an unscoped claim, or when no claim is active.
   */
  claimedOccasionLabel?: string | null;
  variant?: "card" | "detail";
  /**
   * True when the item HAS an image but it is an uploaded object rather than a
   * pasted URL: exactly the case where the photo cannot be carried over to the
   * claimer's gift. The page works it out (an image that renders, with no
   * stored value handed to this viewer), because the stored value alone cannot
   * say it: it is null both for "no image" and for "an image we are not
   * allowed to hand you".
   */
  photoIsPrivateUpload?: boolean;
  /**
   * Called after any action that changes claim, purchase or stock state.
   *
   * router.refresh() is enough for a SERVER-rendered caller (the list page
   * re-renders and picks the new state up), but the item detail page is a
   * client component that loads through its own effect -- refresh() does not
   * re-run that effect, and its loadData("refresh") path additionally
   * short-circuits inside SIGNED_IMAGE_REFRESH_MS. So on that page the button
   * appeared to do nothing: the claim landed, the badge did not move.
   *
   * Optional: callers that render on the server need nothing here.
   */
  onChanged?: () => void;
}

export function ClaimActions({
  itemId,
  claimedBy,
  purchased,
  outOfStockMarkedBy,
  currentUserId,
  celebrantId,
  kind,
  claimedOccasionLabel = null,
  variant = "card",
  photoIsPrivateUpload = false,
  onChanged,
}: ClaimActionsProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [isStockLoading, setIsStockLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // What the claim made here did in the gift tracker; null until one is made
  // here, and again once it is given up. `gift` is null inside it when the
  // claim stands but its gift could not be filed.
  const [tracked, setTracked] = useState<{ gift: ClaimedGift | null } | null>(
    null
  );

  const isClaimedByMe = claimedBy === currentUserId;
  const isClaimedByOther = claimedBy && !isClaimedByMe;
  const isOutOfStock = !!outOfStockMarkedBy;

  const handleClaim = async () => {
    setIsLoading(true);
    setError(null);
    // The RPC's own error message is surfaced verbatim -- it is already
    // written for the person reading it ("somebody has already claimed
    // that item", "that item has already been purchased").
    const result = await claimItem(itemId, celebrantId, kind);
    if ("error" in result) {
      setError(result.error);
    } else {
      // claimItem filed the gift for the list's owner; say where it went.
      setTracked({ gift: result.data.gift });
    }
    setIsLoading(false);
    router.refresh();
    onChanged?.();
  };

  const handleUnclaim = async () => {
    // Unclaiming a purchased item frees it: the release takes the purchased
    // mark off with the claim (release_wishlist_claim), so somebody else can
    // claim it. That gives up the record that it was bought, which is what
    // stops a second person buying the same thing -- so this one is asked.
    if (
      purchased &&
      !window.confirm(
        "This is marked purchased. Unclaim it anyway? It will no longer be marked purchased, and someone else can claim it."
      )
    ) {
      return;
    }
    setIsLoading(true);
    setError(null);
    const result = await releaseClaim(itemId);
    // { ok: false } (nothing of the caller's left to release) is not
    // exceptional -- see releaseClaim's own doc comment -- so only
    // `error` surfaces here.
    if ("error" in result) {
      setError(result.error);
    } else {
      // releaseClaim took the gift out of the tracker with the claim.
      setTracked(null);
    }
    setIsLoading(false);
    router.refresh();
    onChanged?.();
  };

  const handleMarkPurchased = async () => {
    setIsLoading(true);
    setError(null);
    const result = await markAsPurchased(itemId, !purchased);
    if (result.error) {
      setError(result.error);
    }
    setIsLoading(false);
    router.refresh();
    onChanged?.();
  };

  const handleToggleOutOfStock = async () => {
    setIsStockLoading(true);
    setError(null);
    const result = isOutOfStock
      ? await unmarkOutOfStock(itemId)
      : await markOutOfStock(itemId);
    if (result.error) {
      setError(result.error);
    }
    setIsStockLoading(false);
    router.refresh();
    onChanged?.();
  };

  // Compact variant for card view
  if (variant === "card") {
    return (
      <div
        className="flex items-center gap-2 flex-wrap"
        onClick={(e) => e.preventDefault()}
      >
        {error && (
          <Text size="sm" className="text-error w-full">
            {error}
          </Text>
        )}

        {!claimedBy && (
          <>
            <Button
              variant="secondary"
              size="small"
              onClick={handleClaim}
              loading={isLoading}
            >
              <Gift className="w-4 h-4" />
              I&apos;ll get this
            </Button>
            <Button
              variant={isOutOfStock ? "tertiary" : "secondary"}
              size="small"
              onClick={handleToggleOutOfStock}
              loading={isStockLoading}
            >
              <AlertTriangle className="w-4 h-4" />
              {isOutOfStock ? "Back in Stock" : "Out of Stock"}
            </Button>
          </>
        )}

        {isClaimedByMe && !purchased && (
          <div className="flex flex-col gap-2 w-full">
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                variant="success"
                size="small"
                onClick={handleMarkPurchased}
                loading={isLoading}
              >
                <ShoppingBag className="w-4 h-4" />
                Mark Purchased
              </Button>
              <Button
                variant="tertiary"
                size="small"
                onClick={handleUnclaim}
                loading={isLoading}
              >
                <X className="w-4 h-4" />
                Unclaim
              </Button>
              {tracked && (
                <GiftTrackerNote
                  gift={tracked.gift}
                  photoDropped={photoIsPrivateUpload}
                />
              )}
            </div>
          </div>
        )}

        {isClaimedByMe && purchased && (
          <div className="flex flex-col gap-2 w-full">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-sm text-success">
                <Check className="w-4 h-4" />
                <span>You purchased this</span>
              </div>
              <Button
                variant="tertiary"
                size="small"
                onClick={handleMarkPurchased}
                loading={isLoading}
              >
                Undo
              </Button>
              <Button
                variant="tertiary"
                size="small"
                onClick={handleUnclaim}
                loading={isLoading}
              >
                <X className="w-4 h-4" />
                Unclaim
              </Button>
              {tracked && (
                <GiftTrackerNote
                  gift={tracked.gift}
                  photoDropped={photoIsPrivateUpload}
                />
              )}
            </div>
          </div>
        )}

        {isClaimedByOther && (
          <div className="flex items-center gap-1.5 text-sm text-light-text-secondary">
            <Gift className="w-4 h-4" />
            <span>
              {purchased
                ? "Purchased"
                : claimedOccasionLabel
                ? `Claimed for ${claimedOccasionLabel}`
                : "Claimed"}
            </span>
          </div>
        )}
      </div>
    );
  }

  // Full variant for detail page
  return (
    <div className="p-4 rounded-lg border border-light-border space-y-3">
      <div className="flex items-center gap-2">
        <Gift className="w-5 h-5" />
        <Text className="font-medium">Gift Status</Text>
      </div>

      {error && (
        <Text size="sm" className="text-error">
          {error}
        </Text>
      )}

      {!claimedBy && (
        <div className="space-y-2">
          <Text variant="secondary" size="sm">
            This item hasn&apos;t been claimed yet. Claim it to let others know
            you&apos;re getting it!
          </Text>
          <div className="flex gap-2 flex-wrap">
            <Button variant="primary" onClick={handleClaim} loading={isLoading}>
              <Gift className="w-4 h-4" />
              I&apos;ll Get This Gift
            </Button>
            <Button
              variant={isOutOfStock ? "tertiary" : "secondary"}
              onClick={handleToggleOutOfStock}
              loading={isStockLoading}
            >
              <AlertTriangle className="w-4 h-4" />
              {isOutOfStock ? "Mark Back in Stock" : "Mark Out of Stock"}
            </Button>
          </div>
        </div>
      )}

      {isClaimedByMe && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-success" />
            <Text size="sm">
              {purchased
                ? "You purchased this item"
                : "You claimed this item"}
            </Text>
          </div>

          <div className="flex gap-2 flex-wrap">
            {!purchased ? (
              <Button
                variant="success"
                onClick={handleMarkPurchased}
                loading={isLoading}
              >
                <ShoppingBag className="w-4 h-4" />
                Mark as Purchased
              </Button>
            ) : (
              <Button
                variant="secondary"
                onClick={handleMarkPurchased}
                loading={isLoading}
              >
                Mark as Not Purchased
              </Button>
            )}

            <Button
              variant="tertiary"
              onClick={handleUnclaim}
              loading={isLoading}
            >
              Unclaim
            </Button>
          </div>

          {tracked && (
            <GiftTrackerNote
              gift={tracked.gift}
              photoDropped={photoIsPrivateUpload}
              standalone
            />
          )}
        </div>
      )}

      {isClaimedByOther && (
        <div className="flex items-center gap-3">
          <Gift className="w-5 h-5 text-light-text-secondary" />
          <div>
            <Text size="sm" className="font-medium">
              {claimedOccasionLabel
                ? `Claimed for ${claimedOccasionLabel}`
                : "Claimed"}
            </Text>
            <Text variant="secondary" size="sm">
              {purchased
                ? "has been purchased"
                : "someone else is getting this gift"}
            </Text>
          </div>
        </div>
      )}
    </div>
  );
}
