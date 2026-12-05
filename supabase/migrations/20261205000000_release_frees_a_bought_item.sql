-- =============================================================================
-- rybn: releasing a claim on a bought item frees the item
-- =============================================================================
--
-- An item's bought mark (wishlist_items.purchased, purchased_at) belongs to
-- the claim it was bought under: only the holder of a claim may set or clear
-- it (markAsPurchased() in lib/actions/wishlist.ts), and a bought item takes
-- no new claim (claim_wishlist_item()).
--
-- release_wishlist_claim() released the claim and left the mark. The item was
-- then bought with nobody holding it: nobody could claim it, and nobody held
-- the claim that un-marking it asks for. It read "Purchased" to everyone who
-- could see it, for good. The site's Unclaim button reaches this whenever the
-- item is marked purchased; the phone app's door refuses the release first
-- (lib/mobile/claim-live.ts), so it never did.
--
-- This migration does two things.
--
--   1. release_wishlist_claim() takes the bought mark off together with the
--      caller's claim, in the one statement's transaction. The mark goes only
--      when the call released a claim of the caller's: a call by somebody who
--      holds nothing on the item still answers false and changes nothing.
--      With one unreleased claim an item (wishlist_claims_one_active), and a
--      bought item refusing new claims, a bought item's unreleased claim is
--      the one it was bought under, so the mark taken is always the caller's
--      own.
--
--      The item's own policy and the trigger pin_wishlist_item_owner_fields
--      already let a giver write these two columns; the function runs as its
--      owner so that a giver who can no longer see the item (they left the
--      group, or its owner changed who may see it) is not left holding a
--      mark they cannot take back.
--
--   2. The items already left that way are freed, once: bought, with no
--      unreleased claim, and with a claim released at or after the time of
--      purchase. That is this bug's own mark and nothing else's. Left as
--      they are: an item bought by somebody whose account was deleted, which
--      stays bought by delete_account()'s design (its claims go by cascade,
--      so it has no claim released after its purchase), and an item with no
--      time of purchase. How many were freed is raised as a notice.
--
-- Safe to apply before the code that goes with it: every copy of the site and
-- the app calls this function exactly as before, with the same argument and
-- the same answer. An older copy of the site only stops leaving items stuck.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. The release
-- -----------------------------------------------------------------------------
-- Releasing your own claim. Returns false when there was nothing to release,
-- rather than raising -- an unclaim that finds nothing is not an error.
create or replace function public.release_wishlist_claim(p_item_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller text := (select public.requesting_user_id());
  v_count integer;
begin
  if v_caller is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  update wishlist_claims
     set released_at = now()
   where item_id = p_item_id
     and claimed_by = v_caller
     and released_at is null;

  get diagnostics v_count = row_count;

  -- The bought mark goes with the claim it was made under. Only when a claim
  -- of the caller's was released just now: nobody else's call takes it.
  if v_count > 0 then
    update wishlist_items
       set purchased = false,
           purchased_at = null
     where id = p_item_id
       and purchased;
  end if;

  return v_count > 0;
end;
$$;

grant execute on function public.release_wishlist_claim(uuid) to authenticated, service_role;

comment on function public.release_wishlist_claim(uuid) is
  'Releases the caller''s own unreleased claim on the item and, when it released one, takes the item''s bought mark (purchased, purchased_at) off with it, so an item is never left bought with nobody holding it. Answers false, and changes nothing, when the caller holds no claim on the item. Security definer, pinned to requesting_user_id(). As of 20261205000000_release_frees_a_bought_item.sql.';


-- -----------------------------------------------------------------------------
-- 2. The items already left bought by a released claim
-- -----------------------------------------------------------------------------
do $$
declare
  v_freed integer;
begin
  update wishlist_items wi
     set purchased = false,
         purchased_at = null
   where wi.purchased
     and wi.purchased_at is not null
     and not exists (
       select 1 from wishlist_claims c
        where c.item_id = wi.id
          and c.released_at is null
     )
     and exists (
       select 1 from wishlist_claims c
        where c.item_id = wi.id
          and c.released_at >= wi.purchased_at
     );

  get diagnostics v_freed = row_count;
  raise notice 'release_frees_a_bought_item: % item(s) left bought by a released claim can be claimed again', v_freed;
end;
$$;
