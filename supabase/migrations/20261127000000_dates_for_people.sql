-- =============================================================================
-- rybn: a group's date can say who it is for
--       (rybn-mobile docs/2026-11-27-dates-for-people-design.md §7.1, §8.1)
-- =============================================================================
--
-- A date added to a group is for everyone in the group, as every date has
-- been, or for chosen people: one or more members of that date's group.
-- After this file:
--
--   1. occasions.for_chosen_people is boolean, not null, default false. A
--      date is for chosen people only when the mark says so, and the mark
--      stays when every chosen person has gone, so such a date never becomes
--      a date for everyone by itself. Only a group_date can carry it
--      (occasions_chosen_people_group_date). occasions_id_group_key makes
--      (id, group_id) a key of occasions, for the foreign key of 2.
--   2. occasion_people holds one row for each chosen person of a date: the
--      date, its group and the person. Its foreign key to occasions (id,
--      group_id) ties a row to its date and to that date's own group, and
--      its foreign key to group_members (group_id, user_id) ties it to the
--      person's membership of that group. So a row can name only a member of
--      the date's group, and it goes by cascade with its date, and with the
--      membership: when the person leaves the group, when their profile is
--      deleted (which deletes their memberships), or when the group is
--      deleted. What is stored is always the chosen people still in the
--      group. The table has no foreign key to user_profiles: a person
--      reaches it only through their membership.
--   3. Row-level security is on, with one policy: a member of a date's group
--      reads who it is for, and nobody else reads any row. authenticated
--      holds select and nothing else, so a signed-in person's client writes
--      no row; anon holds nothing; service_role holds select, insert and
--      delete.
--   4. set_group_date_people(date, people) is the one writer a signed-in
--      person has. SECURITY DEFINER. It refuses a caller who is not signed
--      in (28000), then reads and locks the date's row, then refuses a row
--      that is not a group_date, or a caller who is neither the date's maker
--      and a member of its group nor an admin of its group (42501, that date
--      is not yours to change): the test the update policy on occasions
--      makes. Given no list (null), it makes the date for everyone: the mark
--      false and no row. Given a list, it refuses an empty one (22023,
--      choose who it is for) and one naming anyone who is not a member of the
--      date's group (22023, choose people who are in this group); then the
--      mark is true and the date's people are exactly the people named, each
--      once. Every refusal comes before its first write.
--   5. add_group_date(group, name, day, people) and save_group_date(date,
--      name, day, set people, people) write a date and its people in one
--      call, so a reader never sees one without the other, and a refusal of
--      the people undoes the date's own write. Both are SECURITY INVOKER:
--      the date is inserted or changed as the caller, so the policies on
--      occasions decide who may, as they do today. add_group_date inserts
--      the date with the mark set when a list is given, then has
--      set_group_date_people write its people. save_group_date changes the
--      name and day; when no row changed (no such date, or not the caller's
--      to change) it returns null and does nothing more; otherwise, when
--      asked to, it has set_group_date_people write the people, and it
--      returns the date's group.
--   6. The three functions are executable by authenticated alone.
--
-- Safe to apply before the code that uses it: the site as it runs never
-- writes the mark or the table, so every date stays for everyone, the mark's
-- default. Every row already there takes that default, which the check
-- accepts, and (id, group_id) is unique on them already, since id alone is
-- the primary key.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. The mark on the date, and the key the table's foreign key needs
-- -----------------------------------------------------------------------------
-- A column with a constant default is added without rewriting the table, and
-- every existing date reads as for everyone.
alter table public.occasions
  add column for_chosen_people boolean not null default false;

alter table public.occasions
  add constraint occasions_chosen_people_group_date
    check (not for_chosen_people or kind = 'group_date');

alter table public.occasions
  add constraint occasions_id_group_key unique (id, group_id);

comment on column public.occasions.for_chosen_people is
  'Whether a group_date is for chosen people (true) or for everyone in its group (false, the default). Who they are is in occasion_people; the mark stays true when every chosen person has gone. Only a group_date can be true (occasions_chosen_people_group_date). Set by add_group_date() when a date is added and by set_group_date_people() after. Added by 20261127000000_dates_for_people.sql.';


-- -----------------------------------------------------------------------------
-- 2. The table of who each date is for
-- -----------------------------------------------------------------------------
-- The primary key leads with the date, which serves the cascade from a
-- deleted date; the index on (group_id, user_id) serves the cascade from a
-- deleted membership. Row-level security is on with one policy, for select.
-- A new table is open to authenticated and service_role by default, so every
-- privilege is revoked, then select is granted to authenticated and select,
-- insert and delete to service_role.
create table public.occasion_people (
  occasion_id uuid not null,
  group_id uuid not null,
  user_id text not null,
  created_at timestamptz not null default now(),
  primary key (occasion_id, user_id),
  constraint occasion_people_date foreign key (occasion_id, group_id)
    references public.occasions (id, group_id) on delete cascade,
  constraint occasion_people_member foreign key (group_id, user_id)
    references public.group_members (group_id, user_id) on delete cascade
);

create index idx_occasion_people_member on public.occasion_people (group_id, user_id);

alter table public.occasion_people enable row level security;

create policy "Members can see who their groups' dates are for"
  on public.occasion_people for select to authenticated
  using (public.is_group_member(group_id, (select public.requesting_user_id())));

revoke all on public.occasion_people from anon, authenticated, service_role;
grant select on public.occasion_people to authenticated;
grant select, insert, delete on public.occasion_people to service_role;

comment on table public.occasion_people is
  'Who a group_date marked for_chosen_people is for: one row for each chosen person still in the date''s group, a date, its group and a person. occasion_people_date ties a row to its date and that date''s group (occasions (id, group_id)); occasion_people_member ties it to the person''s membership of that group (group_members (group_id, user_id)); each is on delete cascade, so a row goes when the date is deleted, when the person leaves the group or their profile is deleted, or when the group is deleted. A member of the group reads its dates'' rows; nobody else reads any. authenticated holds select only, and set_group_date_people() writes the rows; service_role holds select, insert and delete. Added by 20261127000000_dates_for_people.sql.';


-- -----------------------------------------------------------------------------
-- 3. Choosing who a date is for
-- -----------------------------------------------------------------------------
-- In this order, every refusal before the first write:
--
--   a. A caller who is not signed in is refused (28000).
--   b. The date's row is read and locked until the transaction ends, for no
--      key update: the lock an update of the mark takes, so two choices for
--      one date are made one after the other, while a claim or a tag filed
--      under the date, whose foreign key check takes a key-share lock, does
--      not wait.
--   c. A row that is not a group_date (none at all included), or a caller who
--      is neither its maker and a member of its group nor an admin of its
--      group, is refused (42501), with one message for all of these, so this
--      says nothing about which dates exist. is_group_member() and
--      is_group_admin() answer for the caller, who is the person asked
--      about.
--   d. Given a list: an empty one is refused (22023), and so is one naming
--      anyone without a membership row in the date's group, a null included
--      (22023). Both come after c, so a caller who may not change the date
--      learns nothing about who is in its group.
--   e. The mark is set: true given a list, false given null.
--   f. The rows of people not named are deleted (all of them, given null).
--   g. A row is written for each person named, once each; a row already
--      there stays as it is. The foreign key to group_members checks each
--      membership again as the row is written, so a person who left the
--      group a moment before is refused by it.
create or replace function public.set_group_date_people(p_occasion_id uuid, p_user_ids text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller text := (select public.requesting_user_id());
  v_kind   public.occasion_kind;
  v_group  uuid;
  v_maker  text;
begin
  if v_caller is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select kind, group_id, created_by
    into v_kind, v_group, v_maker
    from occasions
   where id = p_occasion_id
     for no key update;

  if v_kind is distinct from 'group_date'
     or not ((v_maker is not distinct from v_caller and public.is_group_member(v_group, v_caller))
             or public.is_group_admin(v_group, v_caller)) then
    raise exception 'that date is not yours to change' using errcode = '42501';
  end if;

  if p_user_ids is not null and cardinality(p_user_ids) = 0 then
    raise exception 'choose who it is for' using errcode = '22023';
  end if;

  if p_user_ids is not null
     and exists (select 1
                   from unnest(p_user_ids) as u(user_id)
                  where not exists (select 1
                                      from group_members gm
                                     where gm.group_id = v_group
                                       and gm.user_id = u.user_id)) then
    raise exception 'choose people who are in this group' using errcode = '22023';
  end if;

  update occasions
     set for_chosen_people = (p_user_ids is not null)
   where id = p_occasion_id;

  delete from occasion_people
   where occasion_id = p_occasion_id
     and (p_user_ids is null or user_id <> all (p_user_ids));

  insert into occasion_people (occasion_id, group_id, user_id)
  select distinct p_occasion_id, v_group, u.user_id
    from unnest(p_user_ids) as u(user_id)
  on conflict (occasion_id, user_id) do nothing;
end;
$$;

comment on function public.set_group_date_people(uuid, text[]) is
  'Sets who a group_date is for. Null makes it for everyone: for_chosen_people false and no occasion_people row. A list makes it for exactly those people, each once: for_chosen_people true. Locks the date''s row (for no key update). Refuses 28000 when signed out; 42501 (that date is not yours to change) for a row that is not a group_date, or a caller who is neither its maker and a member of its group nor an admin of its group, the test the update policy on occasions makes; 22023 (choose who it is for) for an empty list; 22023 (choose people who are in this group) for a list naming anyone who is not a member of the date''s group. Every refusal comes before its first write. Security definer. Executable by authenticated alone. Added by 20261127000000_dates_for_people.sql.';


-- -----------------------------------------------------------------------------
-- 4. Adding a date, and saving one, with its people in the same call
-- -----------------------------------------------------------------------------
-- Both write the date first, as the caller, and then have
-- set_group_date_people() write its people, in one function and so in one
-- transaction: a refusal of the people undoes the date's own write.
--
-- add_group_date inserts the date with created_by from requesting_user_id(),
-- so the insert policy on occasions decides whether the caller may, and with
-- the mark already set when a list is given, so the date is never seen for
-- everyone on its way to being for chosen people. Given no list, nobody is
-- written and the date is for everyone. It returns the new date's id.
--
-- save_group_date changes the name and day of the group_date with that id,
-- so the update policy on occasions decides. When no row changed (no such
-- date, or the caller may not change it) it returns null and does nothing
-- more. Otherwise, when p_set_people is true, set_group_date_people() writes
-- p_user_ids (null for everyone); when it is not, who the date is for stays
-- as it was. It returns the date's group.
create or replace function public.add_group_date(
  p_group_id uuid,
  p_name text,
  p_occasion_date date,
  p_user_ids text[]
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid;
begin
  insert into occasions (group_id, kind, name, occasion_date, created_by, for_chosen_people)
  values (p_group_id, 'group_date', p_name, p_occasion_date,
          (select public.requesting_user_id()), p_user_ids is not null)
  returning id into v_id;

  if p_user_ids is not null then
    perform public.set_group_date_people(v_id, p_user_ids);
  end if;

  return v_id;
end;
$$;

comment on function public.add_group_date(uuid, text, date, text[]) is
  'Adds a group_date to p_group_id as the caller (created_by is requesting_user_id(), so the insert policy on occasions decides), with for_chosen_people set when p_user_ids is given, then has set_group_date_people() write those people, in one call: a refusal of the people undoes the insert. Null p_user_ids: a date for everyone. Returns the new date''s id. Security invoker. Executable by authenticated alone. Added by 20261127000000_dates_for_people.sql.';

create or replace function public.save_group_date(
  p_occasion_id uuid,
  p_name text,
  p_occasion_date date,
  p_set_people boolean,
  p_user_ids text[]
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_group uuid;
begin
  update occasions
     set name = p_name,
         occasion_date = p_occasion_date
   where id = p_occasion_id
     and kind = 'group_date'
  returning group_id into v_group;

  if not found then
    return null;
  end if;

  if p_set_people then
    perform public.set_group_date_people(p_occasion_id, p_user_ids);
  end if;

  return v_group;
end;
$$;

comment on function public.save_group_date(uuid, text, date, boolean, text[]) is
  'Changes the name and day of the group_date p_occasion_id as the caller (the update policy on occasions decides). No row changed: returns null and does nothing more. Otherwise, when p_set_people is true, has set_group_date_people() write p_user_ids (null for everyone) in the same call, so a refusal of the people undoes the change of name and day; when it is not, who the date is for stays as it was. Returns the date''s group. Security invoker. Executable by authenticated alone. Added by 20261127000000_dates_for_people.sql.';


-- -----------------------------------------------------------------------------
-- 5. Who may execute the three
-- -----------------------------------------------------------------------------
-- A new function is executable by authenticated and service_role by default,
-- and may be by public; each is revoked from all but authenticated.
revoke execute on function public.set_group_date_people(uuid, text[]) from public, anon, service_role;
revoke execute on function public.add_group_date(uuid, text, date, text[]) from public, anon, service_role;
revoke execute on function public.save_group_date(uuid, text, date, boolean, text[]) from public, anon, service_role;

grant execute on function public.set_group_date_people(uuid, text[]) to authenticated;
grant execute on function public.add_group_date(uuid, text, date, text[]) to authenticated;
grant execute on function public.save_group_date(uuid, text, date, boolean, text[]) to authenticated;
