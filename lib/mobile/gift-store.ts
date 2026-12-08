import type { GiftStatus } from "@/lib/schemas/gift-tracking";
import type { ClaimRow, RecipientNotes, RecipientRow, StoredGift } from "./gifts";

/** A gift to insert: every column the step sets. season_year is always a number, though a stored one can be null. */
export type NewGift = Omit<StoredGift, "id" | "is_archived" | "created_at" | "updated_at" | "season_year"> & { season_year: number };
/** season_year, when present, is a number, never null. */
export type GiftPatch = Partial<NewGift>;

/** The caller's own gifts, recipients and claims. Every method is scoped to the caller. */
export interface GiftStore {
  /** The caller's claims with released_at null; whether one is still held is decided by the caller. */
  activeClaims(): Promise<ClaimRow[]>;
  /** Every gift of the caller's, archived included, oldest first. */
  gifts(): Promise<StoredGift[]>;
  recipients(): Promise<RecipientRow[]>;
  /** Every recipient row of the caller's, with its notes. */
  recipientNotes(): Promise<RecipientNotes[]>;
  insertRecipient(row: {
    name: string;
    person_id: string | null;
  }): Promise<{ ok: true; row: RecipientRow } | { ok: false; clash: "name" | "person" }>;
  insertGift(row: NewGift): Promise<{ ok: true; row: StoredGift } | { ok: false; clash: "item" }>;
  /**
   * null: no such gift of the caller's, or, with `expect`, its stored status is no longer that one (the write is
   * conditional on it, so a request that lost a race changes nothing).
   */
  updateGift(id: string, patch: GiftPatch, expect?: { status: GiftStatus }): Promise<{ ok: true; row: StoredGift } | { ok: false; clash: "item" } | null>;
  /** With `expect`, deletes only while the stored status is that one (otherwise nothing is deleted). */
  deleteGift(id: string, expect?: { status: GiftStatus }): Promise<void>;
}

/**
 * The same store, with the caller's claims asked for once. A request that shows gifts wants the claims twice: to file
 * them (reconcileGifts), then to say which gifts are still held (loadGiftViews). Each asking is three database calls
 * (the claims, their items' marks, the owners), and nothing between the two changes a claim, so the second is handed
 * the first's answer.
 *
 * Only for a request that writes no claim. One that makes, moves or releases a claim and then shows gifts must use
 * the store as it is, or it would be shown the claims as they were before its own write.
 *
 * Made per request, never kept: the claims are remembered for as long as the returned store is.
 */
export function claimsReadOnce(store: GiftStore): GiftStore {
  let claims: Promise<ClaimRow[]> | undefined;
  return {
    ...store,
    activeClaims: () => (claims ??= store.activeClaims()),
  };
}
