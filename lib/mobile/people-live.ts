import { getUpcomingOccasions } from "@/lib/actions/occasions";
import { getSharedGroups } from "@/lib/actions/profile";
import { createClient } from "@/lib/supabase/server";
import { withSignedWishlistImages } from "@/lib/supabase/signed-image";
import type { UpcomingOccasion } from "@/lib/occasions/display";
import { inChunks } from "@/lib/utils/chunks";
import { startNow } from "@/lib/utils/start-now";
import { shownDetails } from "@/lib/wishlist/details";
import { readVisibleMarks } from "@/lib/wishlist/marks";
import { databaseFailure } from "./action-response";
import { failure } from "./database";
import type { LinkedItem } from "./gifts";
import { occasionsInvolving, type OccasionRow, type PersonRow } from "./occasions";

const PERSON_COLUMNS = "id, username, display_name, avatar_url";
const OCCASION_COLUMNS =
  "id, kind, name, occasion_date, celebrant_id, partner_id, group_id, groups ( name )";

const unique = (ids: string[]) => [...new Set(ids)];

/** Exported from here too, where the mobile readers have always imported it. */
export { inChunks };

/** The caller's own client throughout: row-level security decides what comes back. */
export async function profiles(ids: string[]): Promise<Map<string, PersonRow>> {
  const wanted = unique(ids);
  const found = new Map<string, PersonRow>();
  if (wanted.length === 0) return found;
  const supabase = await createClient();
  const data = await inChunks(wanted, async (chunk) => {
    const { data, error } = await supabase.from("user_profiles").select(PERSON_COLUMNS).in("id", chunk);
    if (error) throw failure("profiles", error);
    return data ?? [];
  });
  for (const p of data) {
    found.set(p.id, { id: p.id, username: p.username, display_name: p.display_name, avatar_url: p.avatar_url });
  }
  return found;
}

export async function groupMembers(groupIds: string[]): Promise<Map<string, PersonRow[]>> {
  const wanted = unique(groupIds);
  const members = new Map<string, PersonRow[]>();
  if (wanted.length === 0) return members;
  const supabase = await createClient();
  const rows = await inChunks(wanted, async (chunk) => {
    const { data, error } = await supabase.from("group_members").select("group_id, user_id").in("group_id", chunk);
    if (error) throw failure("groupMembers", error);
    return data ?? [];
  });
  const people = await profiles(rows.map((r) => r.user_id));
  for (const r of rows) {
    const person = people.get(r.user_id);
    if (!person) continue;
    const list = members.get(r.group_id) ?? [];
    list.push(person);
    members.set(r.group_id, list);
  }
  return members;
}

function countBy(rows: Record<string, string>[], column: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r[column], (counts.get(r[column]) ?? 0) + 1);
  return counts;
}

export async function memberCounts(groupIds: string[]): Promise<Map<string, number>> {
  const wanted = unique(groupIds);
  if (wanted.length === 0) return new Map();
  const supabase = await createClient();
  const rows = await inChunks(wanted, async (chunk) => {
    const { data, error } = await supabase.from("group_members").select("group_id").in("group_id", chunk);
    if (error) throw failure("memberCounts", error);
    return data ?? [];
  });
  return countBy(rows, "group_id");
}

/**
 * Counted by the database, one request per owner: a list of rows would stop at the API's row limit. Only what the
 * caller may see is counted, because row-level security applies to the caller's own client.
 */
export async function visibleItemCounts(ownerIds: string[]): Promise<Map<string, number>> {
  const wanted = unique(ownerIds);
  if (wanted.length === 0) return new Map();
  const supabase = await createClient();
  const counts = await Promise.all(
    wanted.map(async (owner) => {
      const { count, error } = await supabase
        .from("wishlist_items")
        .select("id", { count: "exact", head: true })
        .eq("user_id", owner);
      if (error) throw failure("visibleItemCounts", error);
      return [owner, count ?? 0] as const;
    }),
  );
  return new Map(counts);
}

export async function occasionRows(ids: string[]): Promise<OccasionRow[]> {
  const wanted = unique(ids);
  if (wanted.length === 0) return [];
  const supabase = await createClient();
  const rows = await inChunks(wanted, async (chunk) => {
    const { data, error } = await supabase.from("occasions").select(OCCASION_COLUMNS).in("id", chunk);
    if (error) throw failure("occasionRows", error);
    return (data ?? []) as unknown as OccasionRow[];
  });
  return rows;
}

/**
 * The items these gifts point at, as the caller may see them. An item the owner hid or deleted is simply absent:
 * a gift's stored item id proves nothing about what the caller can still see.
 *
 * Whether each is bought comes from one visible_item_marks() call for the items that came back, which answers
 * nothing about an item the caller owns, so their own item is never bought here.
 */
export async function linkedItems(ids: string[], viewerId: string): Promise<Map<string, LinkedItem>> {
  const wanted = unique(ids);
  const items = new Map<string, LinkedItem>();
  if (wanted.length === 0) return items;
  const supabase = await createClient();
  const rows = await inChunks(wanted, async (chunk) => {
    const { data, error } = await supabase.from("wishlist_items").select("id, user_id, image_url, details").in("id", chunk);
    if (error) throw failure("linkedItems", error);
    return data ?? [];
  });
  // The marks and the signed pictures both need only the rows that came back: asked for together. The marks are
  // answered for first, as when the two were read in a row.
  const marking = readVisibleMarks(supabase, rows.map((r) => r.id));
  const signing = startNow(withSignedWishlistImages(rows, viewerId));
  const read = await marking;
  if ("error" in read) throw failure("linkedItems", read.error);
  const { marks } = read;
  const signed = await signing;
  for (const r of signed) {
    items.set(r.id, {
      id: r.id,
      ownerId: r.user_id,
      purchased: marks.get(r.id)?.purchased === true,
      imageUrl: r.image_url,
      details: shownDetails(r.details),
    });
  }
  return items;
}

/** The caller's upcoming occasions a year ahead, or the Response to send instead. */
export async function upcomingForCaller(): Promise<Response | UpcomingOccasion[]> {
  const result = await getUpcomingOccasions(365);
  const failed = databaseFailure(result, "getUpcomingOccasions");
  if (failed) return failed;
  return result.data ?? [];
}

/** §5.1: the occasions that involve one person, among the caller's upcoming. */
export async function occasionsForPerson(personId: string): Promise<Response | UpcomingOccasion[]> {
  // Which groups the caller shares with the person does not depend on the caller's occasions: asked for together.
  // The occasions are answered for first, as when the two were read in a row.
  const sharing = startNow(getSharedGroups(personId));
  const upcoming = await upcomingForCaller();
  if (upcoming instanceof Response) return upcoming;
  const shared = await sharing;
  const failed = databaseFailure(shared, "getSharedGroups");
  if (failed) return failed;
  const groups = ("data" in shared ? shared.data : undefined) ?? [];
  return occasionsInvolving(personId, upcoming, new Set(groups.map((g: { id: string }) => g.id)));
}
