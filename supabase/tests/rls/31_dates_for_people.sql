-- 20261127000000_dates_for_people.sql: a group's date can say who it is
-- for. occasions.for_chosen_people marks a date that is for chosen people
-- (only a group_date can be), and occasion_people holds those people, one
-- row each, tied by its foreign keys to the date and its group and to the
-- person's membership of that group, so each row goes by cascade with its
-- date or with that membership. set_group_date_people() is the one writer
-- for a signed-in person; add_group_date() and save_group_date() write a
-- date and its people in one call. This file proves:
--
--   1. The column (assertion 1). occasions.for_chosen_people is boolean, not
--      null, default false. occasions_chosen_people_group_date is a validated
--      check constraint that prints as
--        CHECK (((NOT for_chosen_people) OR (kind = 'group_date'::occasion_kind)))
--      once the schema name is taken out, and occasions_id_group_key is
--      UNIQUE (id, group_id), the key the table's foreign key to occasions
--      needs.
--   2. The table (assertions 2-3). Row-level security is on; its primary key
--      is (occasion_id, user_id); it has exactly two foreign keys,
--      occasion_people_date on (occasion_id, group_id) to occasions (id,
--      group_id) and occasion_people_member on (group_id, user_id) to
--      group_members (group_id, user_id), each on delete cascade, and none to
--      user_profiles. authenticated holds SELECT on it and not INSERT,
--      UPDATE, DELETE or TRUNCATE; anon holds none of the five; service_role
--      holds SELECT, INSERT and DELETE and not UPDATE or TRUNCATE. It has
--      exactly one policy: for SELECT, to authenticated, through
--      is_group_member() on the row's group and the caller.
--   3. The functions (assertion 4). set_group_date_people(uuid, text[]) is
--      SECURITY DEFINER with search_path pinned and returns void;
--      add_group_date(uuid, text, date, text[]) and save_group_date(uuid,
--      text, date, boolean, text[]) are not definer and return uuid.
--      authenticated may execute each; anon and service_role may not.
--      set_group_date_people's definition holds no block comment and no
--      handler, takes the caller from requesting_user_id(), and refuses a
--      signed-out call with 28000 directly under its condition, before it
--      locks the date's row and before its first write. Its shape is
--      counted: exactly three writes, in any spelling, which are its update
--      of occasions, its delete from occasion_people and its insert into
--      occasion_people, each once; exactly four raise exception and four
--      then (its four refusals and the if ... then above each); and no
--      schema-qualified name of occasions or occasion_people.
--   4. Who may choose (assertions 5-7). The maker sets two people: the mark
--      is true and exactly those two rows exist, each in the date's group.
--      The owner, an admin of the group, sets one person: exactly that row
--      remains. The refusal of everyone else (42501, that date is not yours
--      to change) is read from the definition (assertion 7): it sits directly
--      under its condition (a row that is not a group_date, or a caller who
--      is neither the date's maker and a member of its group nor an admin of
--      it), after the lock on the date's row and before the first write.
--      Live, assertion 7 shows each person it is about is who it says: a
--      plain member who did not make the date, a person in no group, and the
--      maker once they have left the group, who then changes nothing through
--      save_group_date (it returns null).
--   5. What may be chosen (assertions 8-9). The refusals of an empty list
--      (22023, choose who it is for) and of a list naming someone who is not
--      in the date's group (22023, choose people who are in this group) are
--      read from the definition (assertion 8), each directly under its
--      condition, after the 42501 refusal (so a caller who may not change the
--      date learns nothing about who is in the group) and before the first
--      write. Live: the person in no group has no membership row, and a list
--      naming one person twice writes one row. Null clears (assertion 9):
--      the mark is false and no row remains.
--   6. Adding (assertion 10). Live: a member adds a date for one person (one
--      date, the mark true, one row, the member as created_by) and a date
--      for everyone (the mark false, no row), and the group then holds
--      exactly the three dates of this file. Read: add_group_date inserts the
--      date as the caller with created_by from requesting_user_id(), and the
--      only INSERT policy on occasions requires membership, so the person in
--      no group is refused; it calls set_group_date_people after its insert
--      and holds no handler, so a refusal there undoes the insert and no date
--      is added. Live: the person in no group has no membership row.
--   7. Saving (assertion 11). Live: the maker saves the name and day with
--      p_set_people false (a list given and ignored), and the people stay; a
--      plain member's save returns null and changes nothing. Read:
--      save_group_date updates the date as the caller, returns null when no
--      row changed, then calls set_group_date_people, and holds no handler,
--      so a refusal there undoes the update and the name stays. Live: the
--      person in no group has no membership row.
--   8. Reading (assertion 12). A plain member reads who the date is for; the
--      person in no group reads no row of the table.
--   9. The cascades (assertions 13-14). A chosen person leaves the group: their
--      row is gone, the other's stays, the mark stays true; the last one
--      leaves: no row, the mark still true. A chosen person's profile is
--      deleted: their membership and their row are gone, the other's row and
--      the date stay. The date is deleted: its rows are gone.
--
-- NO REFUSED CALL IS MADE. Each refusal raises, and one uncaught raise ends
-- the whole batch this file is sent as; the runner bans handlers file-wide.
-- So each refusal of set_group_date_people (28000, 42501 and the two 22023)
-- is held by a line-anchored read of its deployed definition: the raise with
-- its message and errcode on a line of its own, directly under every line of
-- the condition that guards it, whole and in order, with no block comment
-- and no handler anywhere in the definition, and in the order that keeps a
-- refusal ahead of every write; and the definition's writes, raises and
-- branches are counted, so none can be added unseen. That a refusal
-- changes nothing (no date added, the name unchanged) follows from
-- add_group_date and save_group_date each writing first and calling
-- set_group_date_people after, in one function with no handler of its own:
-- a raise there undoes their own write. Everything that raises nothing runs
-- live: every success path, the duplicate, the null clear, the returns of
-- null, the reads and the cascades, and a check before each refusal that
-- the person it is about is who it says.
--
-- Convention: see 00_harness_smoke.sql. Fixtures are written as the
-- connecting (RLS-bypassing) role. Each person is signed in as the website
-- signs them in: request.jwt.claims and role are set around each call and
-- each read, and `role` goes back to the captured current_user before every
-- catalog read and every read that verifies a write. The membership
-- deletes, the profile delete and the date delete run as the connecting
-- role.

create temp table _harness_result (token text);

do $$
declare
  v_orig_role       text;
  v_checks          int := 0;
  v_owner           text := 'user_dfp_owner';
  v_maker           text := 'user_dfp_maker';
  v_m1              text := 'user_dfp_m1';
  v_m2              text := 'user_dfp_m2';
  v_out             text := 'user_dfp_out';
  v_group           uuid;
  v_date            uuid;
  v_added           uuid;
  v_added_all       uuid;
  v_ret             uuid;
  v_count           int;
  v_count2          int;
  v_count3          int;
  v_count4          int;
  v_count5          int;
  v_count6          int;
  v_count7          int;
  v_count8          int;
  v_typ             text;
  v_notnull         boolean;
  v_default         text;
  v_validated       boolean;
  v_rls             boolean;
  v_bool            boolean;
  v_mark            boolean;
  v_mark2           boolean;
  v_text            text;
  v_text2           text;
  v_text3           text;
  v_name            text;
  v_day             date;
  v_qual            text;
  v_bools           boolean[];
  v_authed          boolean[];
  v_others          boolean[];
  v_rettypes        text[];
  v_authed_privs    boolean[];
  v_anon_privs      boolean[];
  v_service_privs   boolean[];
  v_set_def         text;
  v_add_def         text;
  v_save_def        text;
  v_pos_28000       int;
  v_pos_lock        int;
  v_pos_42501       int;
  v_pos_empty       int;
  v_pos_member      int;
  v_pos_write       int;
  v_pos_insert      int;
  v_pos_call        int;
  v_pos_update      int;
  v_pos_none        int;
  v_set_writes      int;
  v_set_raises      int;
  v_set_thens       int;
  v_set_qualified   int;
  -- A block-comment opener, built so this file holds none itself.
  v_block_open      text := '/' || '*';
begin
  select current_user into v_orig_role;

  ---------------------------------------------------------------------------
  -- Fixtures, all written as the connecting (RLS-bypassing) role.
  ---------------------------------------------------------------------------
  insert into user_profiles (id, username, display_name)
    values (v_owner, 'dfpowner', 'Dfp Owner'),
           (v_maker, 'dfpmaker', 'Dfp Maker'),
           (v_m1,    'dfpm1',    'Dfp M1'),
           (v_m2,    'dfpm2',    'Dfp M2'),
           (v_out,   'dfpout',   'Dfp Out');

  -- owner makes Dfp Family, so add_group_creator_as_owner() makes owner its
  -- owner; maker, m1 and m2 join it as members. out is in no group.
  insert into groups (name, type, invite_code, created_by)
    values ('Dfp Family', 'family', 'DFPFAM01', v_owner)
    returning id into v_group;

  insert into group_members (group_id, user_id, role)
    values (v_group, v_maker, 'member'),
           (v_group, v_m1,    'member'),
           (v_group, v_m2,    'member');

  -- The date: made by maker, for everyone (the mark's default).
  insert into occasions (group_id, kind, name, occasion_date, created_by)
    values (v_group, 'group_date', 'Dfp Birthday', date '2027-02-20', v_maker)
    returning id into v_date;

  -- The three definitions the anchored reads below look at.
  v_set_def := pg_get_functiondef('public.set_group_date_people(uuid, text[])'::regprocedure);
  v_add_def := pg_get_functiondef('public.add_group_date(uuid, text, date, text[])'::regprocedure);
  v_save_def := pg_get_functiondef('public.save_group_date(uuid, text, date, boolean, text[])'::regprocedure);

  -- Where each refusal and the first write of set_group_date_people sit.
  -- The first write is the earliest of its update, its delete and its
  -- insert; assertion 4 holds that these three are its only writes.
  v_pos_28000 := position('raise exception ''not authenticated'' using errcode = ''28000'';' in v_set_def);
  v_pos_lock := position('for no key update;' in v_set_def);
  v_pos_42501 := position('raise exception ''that date is not yours to change'' using errcode = ''42501'';' in v_set_def);
  v_pos_empty := position('raise exception ''choose who it is for'' using errcode = ''22023'';' in v_set_def);
  v_pos_member := position('raise exception ''choose people who are in this group'' using errcode = ''22023'';' in v_set_def);
  v_pos_write := least(position('update occasions' in v_set_def),
                       position('delete from occasion_people' in v_set_def),
                       position('insert into occasion_people' in v_set_def));

  -- The shape of set_group_date_people, counted over its whole deployed
  -- definition in any case. Writes: each update, delete from and insert
  -- into, wherever it sits on its line and however its table is spelled;
  -- an update counts only with a name after it, so the row lock's
  -- `for no key update;` is not one. Then: each if, elsif or case branch
  -- needs one. Qualified names: occasions or occasion_people written with
  -- their schema, quoted or not. Assertion 4 holds the four numbers.
  select count(*) into v_set_writes
    from regexp_matches(v_set_def, '\m(update\s+[^\s;]|delete\s+from\M|insert\s+into\M)', 'gi');
  select count(*) into v_set_raises
    from regexp_matches(v_set_def, '\mraise\s+exception\M', 'gi');
  select count(*) into v_set_thens
    from regexp_matches(v_set_def, '\mthen\M', 'gi');
  select count(*) into v_set_qualified
    from regexp_matches(v_set_def, '\mpublic"?\s*\.\s*"?(occasions|occasion_people)\M', 'gi');

  ---------------------------------------------------------------------------
  -- Assertion 1: occasions.for_chosen_people is boolean, not null, default
  -- false. occasions_chosen_people_group_date is a validated check
  -- constraint on occasions that prints, with the schema name taken out, as
  -- CHECK (((NOT for_chosen_people) OR (kind = 'group_date'::occasion_kind))).
  -- occasions_id_group_key is UNIQUE (id, group_id).
  ---------------------------------------------------------------------------
  select a.atttypid::regtype::text, a.attnotnull, pg_get_expr(d.adbin, d.adrelid)
    into v_typ, v_notnull, v_default
    from pg_attribute a
    left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
   where a.attrelid = 'public.occasions'::regclass
     and a.attname = 'for_chosen_people'
     and not a.attisdropped;

  select replace(pg_get_constraintdef(c.oid), 'public.', ''), c.convalidated
    into v_text, v_validated
    from pg_constraint c
   where c.conrelid = 'public.occasions'::regclass
     and c.conname = 'occasions_chosen_people_group_date'
     and c.contype = 'c';

  select pg_get_constraintdef(c.oid)
    into v_text2
    from pg_constraint c
   where c.conrelid = 'public.occasions'::regclass
     and c.conname = 'occasions_id_group_key'
     and c.contype = 'u';

  if v_typ is distinct from 'boolean' or v_notnull is distinct from true
     or v_default is distinct from 'false'
     or v_text is distinct from 'CHECK (((NOT for_chosen_people) OR (kind = ''group_date''::occasion_kind)))'
     or v_validated is distinct from true
     or v_text2 is distinct from 'UNIQUE (id, group_id)' then
    raise exception
      'COLUMN FAIL: occasions.for_chosen_people has type %, attnotnull % and default %; occasions_chosen_people_group_date reads % and is validated: %; occasions_id_group_key reads %; expected boolean, true and false; CHECK (((NOT for_chosen_people) OR (kind = ''group_date''::occasion_kind))) and true; UNIQUE (id, group_id)',
      coalesce(v_typ, '<no such column>'), v_notnull, coalesce(v_default, '<no default>'),
      coalesce(v_text, '<no such constraint>'), v_validated,
      coalesce(v_text2, '<no such constraint>');
  end if;
  v_checks := v_checks + 1;

  ---------------------------------------------------------------------------
  -- Assertion 2: occasion_people has row-level security on; its primary key
  -- is (occasion_id, user_id); and it has exactly two foreign keys, each on
  -- delete cascade (confdeltype 'c'): occasion_people_date, its columns
  -- (occasion_id, group_id) to occasions (id, group_id), and
  -- occasion_people_member, its columns (group_id, user_id) to group_members
  -- (group_id, user_id). None references user_profiles. Columns are read in
  -- key order.
  ---------------------------------------------------------------------------
  select c.relrowsecurity into v_rls
    from pg_class c
   where c.oid = 'public.occasion_people'::regclass;

  select string_agg(a.attname::text, ',' order by k.n)
    into v_text
    from pg_constraint c
   cross join lateral unnest(c.conkey) with ordinality as k(attnum, n)
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
   where c.conrelid = 'public.occasion_people'::regclass
     and c.contype = 'p';

  select count(*),
         count(*) filter (where c.conname = 'occasion_people_date'
                            and c.confrelid = 'public.occasions'::regclass
                            and f.cols = 'occasion_id,group_id'
                            and f.refcols = 'id,group_id'
                            and c.confdeltype = 'c'),
         count(*) filter (where c.conname = 'occasion_people_member'
                            and c.confrelid = 'public.group_members'::regclass
                            and f.cols = 'group_id,user_id'
                            and f.refcols = 'group_id,user_id'
                            and c.confdeltype = 'c'),
         count(*) filter (where c.confrelid = 'public.user_profiles'::regclass)
    into v_count, v_count2, v_count3, v_count4
    from pg_constraint c
   cross join lateral (
     select (select string_agg(a.attname::text, ',' order by k.n)
               from unnest(c.conkey) with ordinality as k(attnum, n)
               join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum) as cols,
            (select string_agg(a.attname::text, ',' order by k.n)
               from unnest(c.confkey) with ordinality as k(attnum, n)
               join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.attnum) as refcols
   ) f
   where c.conrelid = 'public.occasion_people'::regclass
     and c.contype = 'f';

  if v_rls is distinct from true
     or v_text is distinct from 'occasion_id,user_id'
     or v_count <> 2 or v_count2 <> 1 or v_count3 <> 1 or v_count4 <> 0 then
    raise exception
      'SCHEMA FAIL: occasion_people has relrowsecurity % and primary key (%); it has % foreign key(s), % of them occasion_people_date (occasion_id, group_id) to occasions (id, group_id) on delete cascade, % of them occasion_people_member (group_id, user_id) to group_members (group_id, user_id) on delete cascade, and % to user_profiles; expected true, (occasion_id,user_id), 2, 1, 1 and 0',
      v_rls, v_text, v_count, v_count2, v_count3, v_count4;
  end if;
  v_checks := v_checks + 1;

  ---------------------------------------------------------------------------
  -- Assertion 3: on occasion_people, authenticated holds SELECT and not
  -- INSERT, UPDATE, DELETE or TRUNCATE; anon holds none of the five; and
  -- service_role holds SELECT, INSERT and DELETE and not UPDATE or
  -- TRUNCATE. The table has exactly one policy: for SELECT, to
  -- authenticated, through is_group_member() on the row's group_id and
  -- requesting_user_id().
  ---------------------------------------------------------------------------
  select array[has_table_privilege('authenticated', 'public.occasion_people', 'SELECT'),
               has_table_privilege('authenticated', 'public.occasion_people', 'INSERT'),
               has_table_privilege('authenticated', 'public.occasion_people', 'UPDATE'),
               has_table_privilege('authenticated', 'public.occasion_people', 'DELETE'),
               has_table_privilege('authenticated', 'public.occasion_people', 'TRUNCATE')],
         array[has_table_privilege('anon', 'public.occasion_people', 'SELECT'),
               has_table_privilege('anon', 'public.occasion_people', 'INSERT'),
               has_table_privilege('anon', 'public.occasion_people', 'UPDATE'),
               has_table_privilege('anon', 'public.occasion_people', 'DELETE'),
               has_table_privilege('anon', 'public.occasion_people', 'TRUNCATE')],
         array[has_table_privilege('service_role', 'public.occasion_people', 'SELECT'),
               has_table_privilege('service_role', 'public.occasion_people', 'INSERT'),
               has_table_privilege('service_role', 'public.occasion_people', 'DELETE'),
               has_table_privilege('service_role', 'public.occasion_people', 'UPDATE'),
               has_table_privilege('service_role', 'public.occasion_people', 'TRUNCATE')]
    into v_authed_privs, v_anon_privs, v_service_privs;

  select count(*),
         count(*) filter (where cmd = 'SELECT' and roles::text = '{authenticated}'),
         max(replace(qual, 'public.', ''))
    into v_count, v_count2, v_qual
    from pg_policies
   where schemaname = 'public'
     and tablename = 'occasion_people';

  if v_authed_privs is distinct from array[true, false, false, false, false]
     or v_anon_privs is distinct from array[false, false, false, false, false]
     or v_service_privs is distinct from array[true, true, true, false, false]
     or v_count <> 1 or v_count2 <> 1
     or v_qual is null
     or position('is_group_member(group_id, ' in v_qual) = 0
     or position('requesting_user_id()' in v_qual) = 0 then
    raise exception
      'GRANT FAIL: on occasion_people authenticated holds SELECT, INSERT, UPDATE, DELETE, TRUNCATE: %; anon: %; service_role holds SELECT, INSERT, DELETE, UPDATE, TRUNCATE: %; the table has % polic(y/ies), % of them for SELECT to {authenticated}, with qual %; expected {t,f,f,f,f}, {f,f,f,f,f}, {t,t,t,f,f}, 1 and 1, through is_group_member(group_id, ...) and requesting_user_id()',
      v_authed_privs, v_anon_privs, v_service_privs, v_count, v_count2, v_qual;
  end if;
  v_checks := v_checks + 1;

  ---------------------------------------------------------------------------
  -- Assertion 4: set_group_date_people is SECURITY DEFINER with
  -- search_path=public and returns void; add_group_date and save_group_date
  -- are not definer and return uuid. authenticated may execute all three;
  -- anon and service_role none. set_group_date_people's definition holds no
  -- block comment and no handler (no `exception` but in a raise), takes the
  -- caller from requesting_user_id(), and raises 28000 on the line directly
  -- under `if v_caller is null then`, before the lock on the date's row and
  -- before its first write. Its shape, counted: exactly three writes, exactly
  -- four raise exception (its four refusals), exactly four then (the if ...
  -- then above each refusal), and no schema-qualified name of occasions or
  -- occasion_people. Each of the three writes the reads below locate (update
  -- occasions, delete from occasion_people, insert into occasion_people) is
  -- present, so they are its only writes, each once, and no write or branch
  -- can be added to it without changing a count.
  ---------------------------------------------------------------------------
  select array[s.prosecdef,
               coalesce('search_path=public' = any(s.proconfig), false),
               a.prosecdef,
               v.prosecdef],
         array[has_function_privilege('authenticated', s.oid, 'execute'),
               has_function_privilege('authenticated', a.oid, 'execute'),
               has_function_privilege('authenticated', v.oid, 'execute')],
         array[has_function_privilege('anon', s.oid, 'execute'),
               has_function_privilege('anon', a.oid, 'execute'),
               has_function_privilege('anon', v.oid, 'execute'),
               has_function_privilege('service_role', s.oid, 'execute'),
               has_function_privilege('service_role', a.oid, 'execute'),
               has_function_privilege('service_role', v.oid, 'execute')],
         array[s.prorettype::regtype::text,
               a.prorettype::regtype::text,
               v.prorettype::regtype::text]
    into v_bools, v_authed, v_others, v_rettypes
    from pg_proc s, pg_proc a, pg_proc v
   where s.oid = 'public.set_group_date_people(uuid, text[])'::regprocedure
     and a.oid = 'public.add_group_date(uuid, text, date, text[])'::regprocedure
     and v.oid = 'public.save_group_date(uuid, text, date, boolean, text[])'::regprocedure;

  if v_bools is distinct from array[true, true, false, false]
     or v_authed is distinct from array[true, true, true]
     or v_others is distinct from array[false, false, false, false, false, false]
     or v_rettypes is distinct from array['void', 'uuid', 'uuid'] then
    raise exception
      'FUNCTION FAIL: set_group_date_people prosecdef, its search_path=public, add_group_date prosecdef and save_group_date prosecdef are %; execute held by authenticated on the three: %; by anon on the three, then by service_role on the three: %; return types %; expected {t,t,f,f}, {t,t,t}, {f,f,f,f,f,f} and {void,uuid,uuid}',
      v_bools, v_authed, v_others, v_rettypes;
  end if;

  if position(v_block_open in v_set_def) <> 0
     or position('exception' in replace(v_set_def, 'raise exception', '')) <> 0
     or not v_set_def ~ '(?n)^\s*v_caller text := \(select public\.requesting_user_id\(\)\);$'
     or not v_set_def ~ '(?n)^\s*if v_caller is null then\n\s*raise exception ''not authenticated'' using errcode = ''28000'';$'
     or v_pos_28000 = 0 or v_pos_lock = 0 or v_pos_write = 0
     or v_pos_28000 > v_pos_lock or v_pos_28000 > v_pos_write then
    raise exception
      'GUARD FAIL: set_group_date_people no longer takes the caller from requesting_user_id() and refuses a signed-out call with 28000 directly under its condition, not line-commented, before the lock and its first write, with no block comment or handler (block comment at character %, handler at %, refusal at %, lock at %, first write at %; expected 0, 0, then all three present, the refusal first)',
      position(v_block_open in v_set_def),
      position('exception' in replace(v_set_def, 'raise exception', '')),
      v_pos_28000, v_pos_lock, v_pos_write;
  end if;

  if v_set_writes <> 3 or v_set_raises <> 4 or v_set_thens <> 4
     or v_set_qualified <> 0 then
    raise exception
      'GUARD FAIL: set_group_date_people''s definition holds % write(s), % raise exception(s), % then(s) and % schema-qualified name(s) of occasions or occasion_people; expected 3 (its update, delete and insert), 4 (its four refusals), 4 (the if ... then above each refusal) and 0',
      v_set_writes, v_set_raises, v_set_thens, v_set_qualified;
  end if;
  v_checks := v_checks + 1;

  ---------------------------------------------------------------------------
  -- Assertion 5: maker, signed in, sets the date for m1 and m2. Before, the
  -- mark is false and the date has no row; after, the mark is true and
  -- exactly those two rows exist, each in the date's group.
  ---------------------------------------------------------------------------
  select o.for_chosen_people into v_mark
    from occasions o
   where o.id = v_date;

  select count(*) into v_count
    from occasion_people p
   where p.occasion_id = v_date;

  perform set_config('request.jwt.claims',
    '{"sub":"user_dfp_maker","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);

  perform public.set_group_date_people(v_date, array[v_m1, v_m2]);

  perform set_config('role', v_orig_role, true);

  select o.for_chosen_people into v_mark2
    from occasions o
   where o.id = v_date;

  select string_agg(p.user_id, ',' order by p.user_id),
         count(*) filter (where p.group_id = v_group)
    into v_text, v_count2
    from occasion_people p
   where p.occasion_id = v_date;

  if v_mark is distinct from false or v_count <> 0
     or v_mark2 is distinct from true
     or v_text is distinct from 'user_dfp_m1,user_dfp_m2' or v_count2 <> 2 then
    raise exception
      'WRITE FAIL: before maker''s call the mark was % with % row(s); after it the mark is % and the date is for % (% row(s) in the date''s group); expected false and 0, then true, user_dfp_m1,user_dfp_m2 and 2',
      v_mark, v_count, v_mark2, v_text, v_count2;
  end if;
  v_checks := v_checks + 1;

  ---------------------------------------------------------------------------
  -- Assertion 6: owner, the group's owner and so an admin of it to
  -- is_group_admin(), and not the date's maker, sets the date for m2 alone:
  -- exactly that row remains, and the mark stays true.
  ---------------------------------------------------------------------------
  select gm.role::text into v_text2
    from group_members gm
   where gm.group_id = v_group
     and gm.user_id = v_owner;

  perform set_config('request.jwt.claims',
    '{"sub":"user_dfp_owner","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);

  perform public.set_group_date_people(v_date, array[v_m2]);

  perform set_config('role', v_orig_role, true);

  select o.for_chosen_people into v_mark
    from occasions o
   where o.id = v_date;

  select string_agg(p.user_id, ',' order by p.user_id) into v_text
    from occasion_people p
   where p.occasion_id = v_date;

  if v_text2 is distinct from 'owner'
     or v_mark is distinct from true
     or v_text is distinct from 'user_dfp_m2' then
    raise exception
      'WRITE FAIL: owner (role %) set the date for m2; the mark is % and the date is for %; expected owner, true and user_dfp_m2',
      v_text2, v_mark, v_text;
  end if;
  v_checks := v_checks + 1;

  ---------------------------------------------------------------------------
  -- Assertion 7: everyone else is refused. Read: the 42501 refusal (that
  -- date is not yours to change) is on its own line directly under its
  -- condition, every line of it whole and in order: the row is not a
  -- group_date, or the caller is neither (the date's maker and a member of
  -- its group) nor an admin of its group. The date's row is read and locked
  -- for no key update first, and the refusal comes before the first write;
  -- the definition holds no block comment and no handler.
  --
  -- Live, the people the refusal is about: m1 is a plain member and did not
  -- make the date; out has no membership row at all; and once maker's
  -- membership is deleted, is_group_member() answers false for maker, and
  -- maker's save_group_date with new people returns null and changes
  -- nothing (the date's name, day, mark and people are as they were).
  -- maker then joins the group again, for the assertions after this one.
  ---------------------------------------------------------------------------
  if position(v_block_open in v_set_def) <> 0
     or position('exception' in replace(v_set_def, 'raise exception', '')) <> 0
     or not v_set_def ~ '(?n)^\s*select kind, group_id, created_by\n\s*into v_kind, v_group, v_maker\n\s*from occasions\n\s*where id = p_occasion_id\n\s*for no key update;$'
     or not v_set_def ~ '(?n)^\s*if v_kind is distinct from ''group_date''\n\s*or not \(\(v_maker is not distinct from v_caller and public\.is_group_member\(v_group, v_caller\)\)\n\s*or public\.is_group_admin\(v_group, v_caller\)\) then\n\s*raise exception ''that date is not yours to change'' using errcode = ''42501'';$'
     or v_pos_lock = 0 or v_pos_42501 = 0 or v_pos_write = 0
     or v_pos_lock > v_pos_42501 or v_pos_42501 > v_pos_write then
    raise exception
      'GUARD FAIL: set_group_date_people no longer locks the date''s row and then refuses (42501) a row that is not a group_date or a caller who is neither its maker and a member nor an admin of its group, directly under that condition, each line whole and on its own, not line-commented, before its first write, with no block comment or handler (lock at character %, refusal at %, first write at %; expected all three present, in that order)',
      v_pos_lock, v_pos_42501, v_pos_write;
  end if;

  select gm.role::text into v_text
    from group_members gm
   where gm.group_id = v_group
     and gm.user_id = v_m1;

  select o.created_by into v_text2
    from occasions o
   where o.id = v_date;

  select count(*) into v_count
    from group_members gm
   where gm.user_id = v_out;

  delete from group_members
   where group_id = v_group
     and user_id = v_maker;
  get diagnostics v_count2 = row_count;

  perform set_config('request.jwt.claims',
    '{"sub":"user_dfp_maker","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);

  select public.is_group_member(v_group, v_maker) into v_bool;

  select public.save_group_date(v_date, 'Dfp Taken', date '2027-03-03', true, array[v_m1])
    into v_ret;

  perform set_config('role', v_orig_role, true);

  select o.name, o.occasion_date, o.for_chosen_people
    into v_name, v_day, v_mark
    from occasions o
   where o.id = v_date;

  select string_agg(p.user_id, ',' order by p.user_id) into v_text3
    from occasion_people p
   where p.occasion_id = v_date;

  if v_text is distinct from 'member' or v_text2 is distinct from v_maker
     or v_count <> 0 or v_count2 <> 1 or v_bool is distinct from false
     or v_ret is not null
     or v_name is distinct from 'Dfp Birthday' or v_day is distinct from date '2027-02-20'
     or v_mark is distinct from true or v_text3 is distinct from 'user_dfp_m2' then
    raise exception
      'GUARD FAIL: m1 is % in the group and the date was made by %; out has % membership row(s); maker''s membership delete removed % row(s), after which is_group_member answers % for maker, and maker''s save returned % and left the date named % on % with the mark % for %; expected member, user_dfp_maker, 0, 1, false, null, Dfp Birthday, 2027-02-20, true and user_dfp_m2',
      v_text, v_text2, v_count, v_count2, v_bool, v_ret, v_name, v_day, v_mark, v_text3;
  end if;

  insert into group_members (group_id, user_id, role)
    values (v_group, v_maker, 'member');
  v_checks := v_checks + 1;

  ---------------------------------------------------------------------------
  -- Assertion 8: what may be chosen. Read: the refusal of an empty list
  -- (22023, choose who it is for) and of a list naming someone with no
  -- membership row in the date's group (22023, choose people who are in
  -- this group) are each on their own line directly under their condition,
  -- every line of it whole and in order; both come after the 42501 refusal
  -- and before the first write; the definition holds no block comment and
  -- no handler. Live: out, the person the second refusal is about, has no
  -- membership row in the group; and maker's list naming m1 twice leaves
  -- exactly one row, for m1, with the mark true.
  ---------------------------------------------------------------------------
  if position(v_block_open in v_set_def) <> 0
     or position('exception' in replace(v_set_def, 'raise exception', '')) <> 0
     or not v_set_def ~ '(?n)^\s*if p_user_ids is not null and cardinality\(p_user_ids\) = 0 then\n\s*raise exception ''choose who it is for'' using errcode = ''22023'';$'
     or not v_set_def ~ '(?n)^\s*if p_user_ids is not null\n\s*and exists \(select 1\n\s*from unnest\(p_user_ids\) as u\(user_id\)\n\s*where not exists \(select 1\n\s*from group_members gm\n\s*where gm\.group_id = v_group\n\s*and gm\.user_id = u\.user_id\)\) then\n\s*raise exception ''choose people who are in this group'' using errcode = ''22023'';$'
     or v_pos_empty = 0 or v_pos_member = 0 or v_pos_write = 0
     or v_pos_empty < v_pos_42501 or v_pos_member < v_pos_42501
     or v_pos_empty > v_pos_write or v_pos_member > v_pos_write then
    raise exception
      'GUARD FAIL: set_group_date_people no longer refuses (22023) an empty list and a list naming someone not in the date''s group, each directly under its condition, each line whole and on its own, not line-commented, after the 42501 refusal and before its first write, with no block comment or handler (empty-list refusal at character %, not-in-group refusal at %, 42501 refusal at %, first write at %)',
      v_pos_empty, v_pos_member, v_pos_42501, v_pos_write;
  end if;

  select count(*) into v_count
    from group_members gm
   where gm.group_id = v_group
     and gm.user_id = v_out;

  perform set_config('request.jwt.claims',
    '{"sub":"user_dfp_maker","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);

  perform public.set_group_date_people(v_date, array[v_m1, v_m1]);

  perform set_config('role', v_orig_role, true);

  select o.for_chosen_people into v_mark
    from occasions o
   where o.id = v_date;

  select string_agg(p.user_id, ',' order by p.user_id), count(*)
    into v_text, v_count2
    from occasion_people p
   where p.occasion_id = v_date;

  if v_count <> 0
     or v_mark is distinct from true
     or v_text is distinct from 'user_dfp_m1' or v_count2 <> 1 then
    raise exception
      'WRITE FAIL: out has % membership row(s) in the group; after maker named m1 twice the mark is % and the date is for % in % row(s); expected 0, then true, user_dfp_m1 and 1',
      v_count, v_mark, v_text, v_count2;
  end if;
  v_checks := v_checks + 1;

  ---------------------------------------------------------------------------
  -- Assertion 9: null clears. The date has one row before; after maker's
  -- call with null, the mark is false and no row remains.
  ---------------------------------------------------------------------------
  select count(*) into v_count
    from occasion_people p
   where p.occasion_id = v_date;

  perform set_config('request.jwt.claims',
    '{"sub":"user_dfp_maker","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);

  perform public.set_group_date_people(v_date, null);

  perform set_config('role', v_orig_role, true);

  select o.for_chosen_people into v_mark
    from occasions o
   where o.id = v_date;

  select count(*) into v_count2
    from occasion_people p
   where p.occasion_id = v_date;

  if v_count <> 1 or v_mark is distinct from false or v_count2 <> 0 then
    raise exception
      'WRITE FAIL: the date had % row(s) before maker''s call with null; after it the mark is % with % row(s); expected 1, then false and 0',
      v_count, v_mark, v_count2;
  end if;
  v_checks := v_checks + 1;

  ---------------------------------------------------------------------------
  -- Assertion 10: adding. Live: m1, signed in, adds Dfp Graduation for m2
  -- and Dfp Picnic for everyone. The first is one row in occasions, a
  -- group_date of the group made by m1, with the mark true and exactly one
  -- person, m2; the second has the mark false, no person, and m1 as maker;
  -- the group then holds exactly three dates.
  --
  -- Read: add_group_date inserts the date as the caller (it is not definer,
  -- assertion 4), with created_by from requesting_user_id() and the mark
  -- from whether a list was given, and the only INSERT policy on occasions
  -- requires membership and created_by, so the insert of a person in no
  -- group is refused. It calls set_group_date_people only after its insert,
  -- and holds no handler and no block comment, so a refusal of the people
  -- (assertion 8) undoes its insert and no date is added. Live: out, the
  -- person both refusals are about, has no membership row at all.
  ---------------------------------------------------------------------------
  v_pos_insert := position('insert into occasions' in v_add_def);
  v_pos_call := position('perform public.set_group_date_people' in v_add_def);

  select count(*) filter (where cmd in ('INSERT', 'ALL')),
         max(replace(with_check, 'public.', ''))
           filter (where policyname = 'Group members can create group dates' and cmd = 'INSERT')
    into v_count, v_qual
    from pg_policies
   where schemaname = 'public'
     and tablename = 'occasions';

  if position(v_block_open in v_add_def) <> 0
     or position('exception' in v_add_def) <> 0
     or not v_add_def ~ '(?n)^\s*insert into occasions \(group_id, kind, name, occasion_date, created_by, for_chosen_people\)\n\s*values \(p_group_id, ''group_date'', p_name, p_occasion_date,\n\s*\(select public\.requesting_user_id\(\)\), p_user_ids is not null\)\n\s*returning id into v_id;$'
     or not v_add_def ~ '(?n)^\s*if p_user_ids is not null then\n\s*perform public\.set_group_date_people\(v_id, p_user_ids\);$'
     or v_pos_insert = 0 or v_pos_call = 0 or v_pos_insert > v_pos_call
     or v_count <> 1 or v_qual is null
     or position('is_group_member(group_id, ' in v_qual) = 0
     or position('(created_by = ' in v_qual) = 0 then
    raise exception
      'GUARD FAIL: add_group_date no longer inserts the date as the caller, with created_by from requesting_user_id(), and then calls set_group_date_people, with no block comment or handler (block comment at character %, `exception` at %, insert at %, call at %), or occasions has % INSERT or ALL polic(y/ies) and Group members can create group dates checks %; expected 0, 0, the insert before the call, and 1 policy through is_group_member(group_id, ...) and created_by',
      position(v_block_open in v_add_def), position('exception' in v_add_def),
      v_pos_insert, v_pos_call, v_count, v_qual;
  end if;

  perform set_config('request.jwt.claims',
    '{"sub":"user_dfp_m1","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);

  select public.add_group_date(v_group, 'Dfp Graduation', date '2027-06-01', array[v_m2])
    into v_added;

  select public.add_group_date(v_group, 'Dfp Picnic', date '2027-07-04', null)
    into v_added_all;

  perform set_config('role', v_orig_role, true);

  select count(*),
         count(*) filter (where o.kind = 'group_date'
                            and o.group_id = v_group
                            and o.name = 'Dfp Graduation'
                            and o.occasion_date = date '2027-06-01'
                            and o.created_by = v_m1
                            and o.for_chosen_people)
    into v_count, v_count2
    from occasions o
   where o.id = v_added;

  select string_agg(p.user_id, ',' order by p.user_id) into v_text
    from occasion_people p
   where p.occasion_id = v_added;

  select count(*),
         count(*) filter (where o.created_by = v_m1
                            and not o.for_chosen_people)
    into v_count3, v_count4
    from occasions o
   where o.id = v_added_all;

  select count(*) into v_count5
    from occasion_people p
   where p.occasion_id = v_added_all;

  select count(*) filter (where o.name = 'Dfp Graduation'),
         count(*)
    into v_count6, v_count7
    from occasions o
   where o.group_id = v_group;

  select count(*) into v_count8
    from group_members gm
   where gm.user_id = v_out;

  if v_count <> 1 or v_count2 <> 1 or v_text is distinct from 'user_dfp_m2'
     or v_count3 <> 1 or v_count4 <> 1 or v_count5 <> 0
     or v_count6 <> 1 or v_count7 <> 3
     or v_count8 <> 0 then
    raise exception
      'WRITE FAIL: Dfp Graduation is % row(s), % of them a group_date of the group on 2027-06-01 made by m1 with the mark true, for %; Dfp Picnic is % row(s), % of them made by m1 with the mark false, with % person row(s); the group holds % date(s) named Dfp Graduation and % in all; out has % membership row(s); expected 1, 1, user_dfp_m2; 1, 1, 0; 1 and 3; 0',
      v_count, v_count2, v_text, v_count3, v_count4, v_count5,
      v_count6, v_count7, v_count8;
  end if;
  v_checks := v_checks + 1;

  ---------------------------------------------------------------------------
  -- Assertion 11: saving. Live: maker sets the date for m1, then saves its
  -- name and day with p_set_people false and a list naming m2: the call
  -- returns the date's group, the name and day change, and the date is
  -- still for m1 alone with the mark true. m2, a plain member who did not
  -- make the date, saves a new name and day and new people: the call returns
  -- null and the date's name, day, mark and people are as they were.
  --
  -- Read: save_group_date updates the name and day of the group_date as the
  -- caller (it is not definer, assertion 4), returns null when no row
  -- changed, and only then calls set_group_date_people when p_set_people is
  -- true; it holds no handler and no block comment, so a refusal of the
  -- people (assertion 8) undoes its update and the name stays. Live: out,
  -- the person that refusal is about, has no membership row at all.
  ---------------------------------------------------------------------------
  v_pos_update := position('update occasions' in v_save_def);
  v_pos_none := position('if not found then' in v_save_def);
  v_pos_call := position('perform public.set_group_date_people' in v_save_def);

  if position(v_block_open in v_save_def) <> 0
     or position('exception' in v_save_def) <> 0
     or not v_save_def ~ '(?n)^\s*update occasions\n\s*set name = p_name,\n\s*occasion_date = p_occasion_date\n\s*where id = p_occasion_id\n\s*and kind = ''group_date''\n\s*returning group_id into v_group;$'
     or not v_save_def ~ '(?n)^\s*if not found then\n\s*return null;$'
     or not v_save_def ~ '(?n)^\s*if p_set_people then\n\s*perform public\.set_group_date_people\(p_occasion_id, p_user_ids\);$'
     or v_pos_update = 0 or v_pos_none = 0 or v_pos_call = 0
     or v_pos_update > v_pos_none or v_pos_none > v_pos_call then
    raise exception
      'GUARD FAIL: save_group_date no longer updates the name and day as the caller, returns null when no row changed, and then calls set_group_date_people when p_set_people is true, each line whole and on its own, with no block comment or handler (block comment at character %, `exception` at %, update at %, null return at %, call at %; expected 0, 0, then all three present, in that order)',
      position(v_block_open in v_save_def), position('exception' in v_save_def),
      v_pos_update, v_pos_none, v_pos_call;
  end if;

  select count(*) into v_count
    from group_members gm
   where gm.user_id = v_out;

  select gm.role::text into v_text2
    from group_members gm
   where gm.group_id = v_group
     and gm.user_id = v_m2;

  perform set_config('request.jwt.claims',
    '{"sub":"user_dfp_maker","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);

  perform public.set_group_date_people(v_date, array[v_m1]);

  select public.save_group_date(v_date, 'Dfp Birthday Party', date '2027-02-21', false, array[v_m2])
    into v_ret;

  perform set_config('role', v_orig_role, true);

  select o.name, o.occasion_date, o.for_chosen_people
    into v_name, v_day, v_mark
    from occasions o
   where o.id = v_date;

  select string_agg(p.user_id, ',' order by p.user_id) into v_text
    from occasion_people p
   where p.occasion_id = v_date;

  if v_count <> 0 or v_ret is distinct from v_group
     or v_name is distinct from 'Dfp Birthday Party' or v_day is distinct from date '2027-02-21'
     or v_mark is distinct from true or v_text is distinct from 'user_dfp_m1' then
    raise exception
      'WRITE FAIL: out has % membership row(s); maker''s save with p_set_people false returned % (the group is %) and left the date named % on % with the mark % for %; expected 0, the group, Dfp Birthday Party, 2027-02-21, true and user_dfp_m1',
      v_count, v_ret, v_group, v_name, v_day, v_mark, v_text;
  end if;

  perform set_config('request.jwt.claims',
    '{"sub":"user_dfp_m2","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);

  select public.save_group_date(v_date, 'Dfp Changed', date '2027-03-01', true, array[v_m2])
    into v_ret;

  perform set_config('role', v_orig_role, true);

  select o.name, o.occasion_date, o.for_chosen_people, o.created_by
    into v_name, v_day, v_mark, v_text3
    from occasions o
   where o.id = v_date;

  select string_agg(p.user_id, ',' order by p.user_id) into v_text
    from occasion_people p
   where p.occasion_id = v_date;

  if v_text2 is distinct from 'member' or v_text3 is distinct from v_maker
     or v_ret is not null
     or v_name is distinct from 'Dfp Birthday Party' or v_day is distinct from date '2027-02-21'
     or v_mark is distinct from true or v_text is distinct from 'user_dfp_m1' then
    raise exception
      'GUARD FAIL: m2 is % in the group and the date was made by %; m2''s save returned % and left the date named % on % with the mark % for %; expected member, user_dfp_maker, null, Dfp Birthday Party, 2027-02-21, true and user_dfp_m1',
      v_text2, v_text3, v_ret, v_name, v_day, v_mark, v_text;
  end if;
  v_checks := v_checks + 1;

  ---------------------------------------------------------------------------
  -- Assertion 12: reading. The date is for m1, and Dfp Graduation for m2, as
  -- the connecting role reads them. m2, a member who is not chosen for the
  -- date, reads that it is for m1. out, in no group, reads no row of the
  -- table at all.
  ---------------------------------------------------------------------------
  select count(*) into v_count
    from occasion_people p
   where p.occasion_id in (v_date, v_added);

  perform set_config('request.jwt.claims',
    '{"sub":"user_dfp_m2","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);

  select string_agg(p.user_id, ',' order by p.user_id) into v_text
    from occasion_people p
   where p.occasion_id = v_date;

  perform set_config('request.jwt.claims',
    '{"sub":"user_dfp_out","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);

  select count(*) into v_count2
    from occasion_people p;

  perform set_config('role', v_orig_role, true);

  if v_count <> 2 or v_text is distinct from 'user_dfp_m1' or v_count2 <> 0 then
    raise exception
      'RLS FAIL: the connecting role reads % row(s) of the date and Dfp Graduation; m2 reads the date as for %; out reads % row(s) of occasion_people; expected 2, user_dfp_m1 and 0',
      v_count, v_text, v_count2;
  end if;
  v_checks := v_checks + 1;

  ---------------------------------------------------------------------------
  -- Assertion 13: a chosen person who leaves the group is no longer listed,
  -- and the date stays for chosen people. owner sets the date for m1 and
  -- m2. m1's membership is deleted: m1's row is gone, m2's stays, the mark
  -- is true. m2's membership is deleted, the last one: no row, the mark
  -- still true.
  ---------------------------------------------------------------------------
  perform set_config('request.jwt.claims',
    '{"sub":"user_dfp_owner","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);

  perform public.set_group_date_people(v_date, array[v_m1, v_m2]);

  perform set_config('role', v_orig_role, true);

  select string_agg(p.user_id, ',' order by p.user_id) into v_text
    from occasion_people p
   where p.occasion_id = v_date;

  delete from group_members
   where group_id = v_group
     and user_id = v_m1;
  get diagnostics v_count = row_count;

  select string_agg(p.user_id, ',' order by p.user_id) into v_text2
    from occasion_people p
   where p.occasion_id = v_date;

  select o.for_chosen_people into v_mark
    from occasions o
   where o.id = v_date;

  delete from group_members
   where group_id = v_group
     and user_id = v_m2;
  get diagnostics v_count2 = row_count;

  select count(*) into v_count3
    from occasion_people p
   where p.occasion_id = v_date;

  select o.for_chosen_people into v_mark2
    from occasions o
   where o.id = v_date;

  if v_text is distinct from 'user_dfp_m1,user_dfp_m2'
     or v_count <> 1 or v_text2 is distinct from 'user_dfp_m2' or v_mark is distinct from true
     or v_count2 <> 1 or v_count3 <> 0 or v_mark2 is distinct from true then
    raise exception
      'CASCADE FAIL: the date was for % before m1 left; m1''s membership delete removed % row(s), after which the date is for % with the mark %; m2''s removed % row(s), after which the date has % row(s) with the mark %; expected user_dfp_m1,user_dfp_m2, 1, user_dfp_m2 and true, 1, 0 and true',
      v_text, v_count, v_text2, v_mark, v_count2, v_count3, v_mark2;
  end if;
  v_checks := v_checks + 1;

  ---------------------------------------------------------------------------
  -- Assertion 14: a person's deletion removes them from the date, and a
  -- date's deletion removes its people. owner sets Dfp Picnic for maker and
  -- owner. maker's profile is deleted: maker's membership and maker's row
  -- are gone, owner's row and the date stay, the mark is true. Dfp Picnic is
  -- deleted: no row of it is left.
  ---------------------------------------------------------------------------
  perform set_config('request.jwt.claims',
    '{"sub":"user_dfp_owner","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);

  perform public.set_group_date_people(v_added_all, array[v_maker, v_owner]);

  perform set_config('role', v_orig_role, true);

  select string_agg(p.user_id, ',' order by p.user_id) into v_text
    from occasion_people p
   where p.occasion_id = v_added_all;

  delete from user_profiles where id = v_maker;
  get diagnostics v_count = row_count;

  select count(*) into v_count2
    from group_members gm
   where gm.user_id = v_maker;

  select string_agg(p.user_id, ',' order by p.user_id) into v_text2
    from occasion_people p
   where p.occasion_id = v_added_all;

  select count(*), bool_and(o.for_chosen_people)
    into v_count3, v_mark
    from occasions o
   where o.id = v_added_all;

  delete from occasions where id = v_added_all;
  get diagnostics v_count4 = row_count;

  select count(*) into v_count5
    from occasion_people p
   where p.occasion_id = v_added_all;

  if v_text is distinct from 'user_dfp_maker,user_dfp_owner'
     or v_count <> 1 or v_count2 <> 0
     or v_text2 is distinct from 'user_dfp_owner'
     or v_count3 <> 1 or v_mark is distinct from true
     or v_count4 <> 1 or v_count5 <> 0 then
    raise exception
      'CASCADE FAIL: Dfp Picnic was for % before maker''s profile was deleted; the delete removed % profile(s), maker has % membership row(s) left, and Dfp Picnic is for % in % row(s) with the mark %; its delete removed % date(s), leaving % of its row(s); expected user_dfp_maker,user_dfp_owner, 1, 0, user_dfp_owner, 1, true, 1 and 0',
      v_text, v_count, v_count2, v_text2, v_count3, v_mark, v_count4, v_count5;
  end if;
  v_checks := v_checks + 1;

  if v_checks < 14 then
    raise exception 'HARNESS FAIL: only % assertion(s) ran, expected at least 14', v_checks;
  end if;

  insert into _harness_result (token) values ('OK_31_dates_for_people');
end $$;

select token as result from _harness_result;
