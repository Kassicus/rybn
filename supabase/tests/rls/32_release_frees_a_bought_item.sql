-- 20261205000000_release_frees_a_bought_item.sql: release_wishlist_claim()
-- takes the bought mark off an item together with the claim it belonged to,
-- so an item is never left bought with nobody holding it. Left that way it
-- can be neither claimed (claim_wishlist_item() refuses a bought item) nor
-- un-marked (only the holder of a claim may), by anyone. This file proves:
--
--   1. The fixture (assertion 1). owner's A and B are bought and C is not;
--      giver holds the one unreleased claim on each. giver2 shares the
--      family group and holds nothing.
--   2. Releasing a bought item (assertions 2-4). giver releases A: the call
--      answers true, giver's claim on A is released, and A is no longer
--      bought and has no time of purchase.
--   3. Somebody else can then claim it (assertion 5). giver2 claims A
--      through claim_wishlist_item() and holds its one unreleased claim.
--   4. Only the holder's release takes the mark (assertions 6-8). giver2,
--      who holds nothing on B, and owner, whose item B is, each call
--      release on B: each is answered false, B is still bought, and giver's
--      claim on it is still unreleased. Then, with A bought again under
--      giver2's claim, giver, who held A before, calls release on A: false,
--      A is still bought and giver2 still holds it.
--   5. An item that is not bought (assertion 9). giver releases C: true,
--      and C is still not bought.
--
-- NO CALL HERE IS MEANT TO RAISE. release_wishlist_claim() answers false
-- when the caller holds nothing; it raises only for a caller who is not
-- signed in, which no call here is. The one claim_wishlist_item() call is a
-- success path: on a database without the migration it raises 'that item has
-- already been purchased', which fails this file, as assertion 4 does first.
--
-- Convention: see 00_harness_smoke.sql. Fixtures are written as the
-- connecting (RLS-bypassing) role, the claims included: wishlist_claims has
-- no INSERT policy, and these claims are on items that are already bought,
-- which claim_wishlist_item() would refuse. Both functions are called as the
-- signed-in caller, as the website calls them: request.jwt.claims and role
-- are set around each call, and `role` goes back to the captured
-- current_user before every read that checks what a call wrote (wishlist_claims
-- shows the item's owner nothing, by its own policy).

create temp table _harness_result (token text);

do $$
declare
  v_orig_role    text;
  v_checks       int := 0;
  v_owner        text := 'user_rfbi_owner';
  v_giver        text := 'user_rfbi_giver';
  v_giver2       text := 'user_rfbi_giver2';
  v_family_only  jsonb := '{"visibleToGroupTypes": ["family"], "restrictToGroup": null}';
  v_group        uuid;
  v_a            uuid;
  v_b            uuid;
  v_c            uuid;
  v_count        int;
  v_answer       boolean;
  v_answer2      boolean;
  v_claim_id     uuid;
  v_purchased    boolean;
  v_purchased_at timestamptz;
  v_released_at  timestamptz;
begin
  select current_user into v_orig_role;

  ---------------------------------------------------------------------------
  -- Fixtures, all written as the connecting (RLS-bypassing) role.
  ---------------------------------------------------------------------------
  insert into user_profiles (id, username, display_name)
    values (v_owner,  'rfbiowner',  'Rfbi Owner'),
           (v_giver,  'rfbigiver',  'Rfbi Giver'),
           (v_giver2, 'rfbigiver2', 'Rfbi Giver2');

  -- add_group_creator_as_owner() adds owner. giver and giver2 join, so all
  -- three share a family group and both givers can see owner's items.
  insert into groups (name, type, invite_code, created_by)
    values ('Rfbi Family', 'family', 'RFBIFAM1', v_owner)
    returning id into v_group;

  insert into group_members (group_id, user_id, role)
    values (v_group, v_giver, 'member'),
           (v_group, v_giver2, 'member')
    on conflict do nothing;

  insert into wishlist_items (user_id, title, privacy_settings, purchased, purchased_at)
    values (v_owner, 'Rfbi A', v_family_only, true, now())
    returning id into v_a;

  insert into wishlist_items (user_id, title, privacy_settings, purchased, purchased_at)
    values (v_owner, 'Rfbi B', v_family_only, true, now())
    returning id into v_b;

  insert into wishlist_items (user_id, title, privacy_settings, purchased)
    values (v_owner, 'Rfbi C', v_family_only, false)
    returning id into v_c;

  insert into wishlist_claims (item_id, occasion_id, claimed_by)
    values (v_a, null, v_giver),
           (v_b, null, v_giver),
           (v_c, null, v_giver);

  ---------------------------------------------------------------------------
  -- Assertion 1: the fixture is what the rest reads it as. Without it, a
  -- release that found nothing to release would look like one that left the
  -- mark alone.
  ---------------------------------------------------------------------------
  select count(*) into v_count
    from wishlist_items wi
    join wishlist_claims c on c.item_id = wi.id
   where c.claimed_by = v_giver
     and c.released_at is null
     and ((wi.id in (v_a, v_b) and wi.purchased and wi.purchased_at is not null)
          or (wi.id = v_c and not wi.purchased));

  if v_count <> 3 then
    raise exception
      'HARNESS FAIL: % of the three fixture items are held by % in the state expected (A and B bought, C not), expected 3',
      v_count, v_giver;
  end if;
  v_checks := v_checks + 1;

  ---------------------------------------------------------------------------
  -- Assertions 2-4: giver releases A, which is bought.
  ---------------------------------------------------------------------------
  perform set_config('request.jwt.claims',
    '{"sub":"' || v_giver || '","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);

  select public.release_wishlist_claim(v_a) into v_answer;

  perform set_config('role', v_orig_role, true);

  if v_answer is distinct from true then
    raise exception
      'RELEASE FAIL: release_wishlist_claim(A) by its holder % answered %, expected true',
      v_giver, v_answer;
  end if;
  v_checks := v_checks + 1;

  select released_at into v_released_at
    from wishlist_claims where item_id = v_a and claimed_by = v_giver;

  if v_released_at is null then
    raise exception
      'RELEASE FAIL: %''s claim on A is still unreleased after release_wishlist_claim answered true',
      v_giver;
  end if;
  v_checks := v_checks + 1;

  select purchased, purchased_at into v_purchased, v_purchased_at
    from wishlist_items where id = v_a;

  if v_purchased is distinct from false or v_purchased_at is not null then
    raise exception
      'RELEASE FAIL: after its holder released it, A has purchased=% and purchased_at=%, expected false and null. An item left bought with no claim can be neither claimed nor un-marked by anyone.',
      v_purchased, v_purchased_at;
  end if;
  v_checks := v_checks + 1;

  ---------------------------------------------------------------------------
  -- Assertion 5: somebody else can now claim A.
  ---------------------------------------------------------------------------
  perform set_config('request.jwt.claims',
    '{"sub":"' || v_giver2 || '","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);

  select public.claim_wishlist_item(v_a, null) into v_claim_id;

  perform set_config('role', v_orig_role, true);

  select count(*) into v_count
    from wishlist_claims
   where item_id = v_a and released_at is null and claimed_by = v_giver2;

  if v_claim_id is null or v_count <> 1 then
    raise exception
      'RELEASE FAIL: after A was released, claim_wishlist_item(A) by % answered % and A has % unreleased claim(s) of theirs, expected an id and 1',
      v_giver2, v_claim_id, v_count;
  end if;
  v_checks := v_checks + 1;

  ---------------------------------------------------------------------------
  -- Assertions 6-7: a release by somebody who does not hold B takes nothing.
  -- giver2 can see B and holds no claim on it; owner is whose item it is.
  ---------------------------------------------------------------------------
  perform set_config('request.jwt.claims',
    '{"sub":"' || v_giver2 || '","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);

  select public.release_wishlist_claim(v_b) into v_answer;

  perform set_config('request.jwt.claims',
    '{"sub":"' || v_owner || '","role":"authenticated"}', true);

  select public.release_wishlist_claim(v_b) into v_answer2;

  perform set_config('role', v_orig_role, true);

  if v_answer is distinct from false or v_answer2 is distinct from false then
    raise exception
      'RELEASE FAIL: release_wishlist_claim(B) answered % to % and % to %, neither of whom holds it; expected false for both',
      v_answer, v_giver2, v_answer2, v_owner;
  end if;
  v_checks := v_checks + 1;

  select count(*) into v_count
    from wishlist_items wi
    join wishlist_claims c on c.item_id = wi.id
   where wi.id = v_b
     and wi.purchased
     and wi.purchased_at is not null
     and c.claimed_by = v_giver
     and c.released_at is null;

  if v_count <> 1 then
    raise exception
      'RELEASE FAIL: after two releases by people who do not hold it, B is no longer bought and held by % (matched % row(s), expected 1)',
      v_giver, v_count;
  end if;
  v_checks := v_checks + 1;

  ---------------------------------------------------------------------------
  -- Assertion 8: having held an item once is not holding it. giver2, who
  -- holds A now, has bought it (written here as the connecting role); giver,
  -- whose claim on A was released above, calls release on A again.
  ---------------------------------------------------------------------------
  update wishlist_items set purchased = true, purchased_at = now() where id = v_a;

  perform set_config('request.jwt.claims',
    '{"sub":"' || v_giver || '","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);

  select public.release_wishlist_claim(v_a) into v_answer;

  perform set_config('role', v_orig_role, true);

  select count(*) into v_count
    from wishlist_items wi
    join wishlist_claims c on c.item_id = wi.id
   where wi.id = v_a
     and wi.purchased
     and wi.purchased_at is not null
     and c.claimed_by = v_giver2
     and c.released_at is null;

  if v_answer is distinct from false or v_count <> 1 then
    raise exception
      'RELEASE FAIL: release_wishlist_claim(A) by %, who held it before, answered % and left % row(s) of A bought and held by %; expected false and 1',
      v_giver, v_answer, v_count, v_giver2;
  end if;
  v_checks := v_checks + 1;

  ---------------------------------------------------------------------------
  -- Assertion 9: releasing an item that is not bought leaves it not bought.
  ---------------------------------------------------------------------------
  perform set_config('request.jwt.claims',
    '{"sub":"' || v_giver || '","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);

  select public.release_wishlist_claim(v_c) into v_answer;

  perform set_config('role', v_orig_role, true);

  select purchased, purchased_at into v_purchased, v_purchased_at
    from wishlist_items where id = v_c;

  if v_answer is distinct from true or v_purchased is distinct from false or v_purchased_at is not null then
    raise exception
      'RELEASE FAIL: release_wishlist_claim(C) by its holder answered % and left purchased=%, purchased_at=%; expected true, false and null',
      v_answer, v_purchased, v_purchased_at;
  end if;
  v_checks := v_checks + 1;

  if v_checks < 9 then
    raise exception 'HARNESS FAIL: only % assertion(s) ran, expected at least 9', v_checks;
  end if;

  insert into _harness_result (token) values ('OK_32_release_frees_a_bought_item');
end $$;

select token as result from _harness_result;
