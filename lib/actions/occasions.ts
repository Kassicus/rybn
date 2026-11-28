"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/auth/require-auth";
import { GROUP_SENTENCES } from "@/lib/groups/sentences";
import { GROUP_DATE_SENTENCES } from "@/lib/occasions/sentences";
import { GROUP_DATE_RULES, groupDateSchema } from "@/lib/schemas/occasions";
import { personName } from "@/lib/occasions/audience";
import type { OccasionPerson, UpcomingOccasion } from "@/lib/occasions/display";
import { inChunks } from "@/lib/utils/chunks";

/** By the name personName gives, then by id: the order a date's people are listed in. */
function byNameThenId(a: OccasionPerson, b: OccasionPerson): number {
  return personName(a).localeCompare(personName(b), "en") || a.id.localeCompare(b.id, "en");
}

/**
 * Who each of these group dates is for, read on the caller's own client, so
 * row-level security decides what comes back: null for a date for everyone,
 * else its chosen people still in the group, by name then id (empty when
 * every one has gone). A date this read does not return is not in the map. A
 * chosen person whose profile does not come back keeps null names. Throws
 * when either read fails.
 */
async function groupDatePeople(
  supabase: Awaited<ReturnType<typeof createClient>>,
  occasionIds: string[]
): Promise<Map<string, OccasionPerson[] | null>> {
  const found = new Map<string, OccasionPerson[] | null>();
  if (occasionIds.length === 0) return found;

  const dates = await inChunks(occasionIds, async (chunk) => {
    const { data, error } = await supabase
      .from("occasions")
      .select("id, for_chosen_people, occasion_people ( user_id )")
      .in("id", chunk);
    if (error) throw error;
    return data ?? [];
  });

  const chosenIds = dates.flatMap((d) =>
    d.for_chosen_people ? d.occasion_people.map((p) => p.user_id) : []
  );
  const names = new Map<string, { username: string | null; display_name: string | null }>();
  if (chosenIds.length > 0) {
    const profiles = await inChunks(chosenIds, async (chunk) => {
      const { data, error } = await supabase
        .from("user_profiles")
        .select("id, username, display_name")
        .in("id", chunk);
      if (error) throw error;
      return data ?? [];
    });
    for (const p of profiles) names.set(p.id, p);
  }

  for (const d of dates) {
    if (!d.for_chosen_people) {
      found.set(d.id, null);
      continue;
    }
    const people = d.occasion_people.map(({ user_id }): OccasionPerson => {
      const profile = names.get(user_id);
      return {
        id: user_id,
        username: profile?.username ?? null,
        displayName: profile?.display_name ?? null,
      };
    });
    found.set(d.id, people.sort(byNameThenId));
  }
  return found;
}

/**
 * Every occasion the signed-in user may see, soonest first, each group date
 * with who it is for (forPeople).
 *
 * Must run on the USER-SCOPED client. get_upcoming_occasions() takes no viewer
 * parameter and pins itself to requesting_user_id(); the admin client carries
 * no Clerk subject, so the call would return an empty set rather than
 * everything. That is the same contract acceptInvitation() documents.
 *
 * Who each group date is for comes from a read of its own after the RPC (see
 * groupDatePeople). A group date that read does not return has gone since the
 * RPC, and is left out. Either of its reads failing fails the whole call with
 * the RPC's own sentence: a date for chosen people is never shown as a date
 * for everyone.
 *
 * One shared reader for the dashboard, group pages and wishlists, so the
 * "next event" cannot disagree between two screens.
 */
export async function getUpcomingOccasions(
  daysAhead: number = 30
): Promise<
  | { data: UpcomingOccasion[]; error?: never }
  | { error: string; data?: never }
> {
  const userId = await getUserId();
  if (!userId) {
    return { error: "Not authenticated" };
  }

  const supabase = await createClient();

  const { data, error } = await supabase.rpc("get_upcoming_occasions", {
    p_days_ahead: daysAhead,
  });

  if (error) {
    console.error("getUpcomingOccasions: RPC failed", error);
    return { error: "Failed to load upcoming occasions." };
  }

  const rows = (data ?? []) as Array<{
    occasion_id: string | null;
    kind: UpcomingOccasion["kind"];
    name: string | null;
    occasion_date: string;
    celebrant_id: string | null;
    celebrant_username: string | null;
    celebrant_display_name: string | null;
    group_id: string | null;
    group_name: string | null;
    // Set only when the viewer can see BOTH partners' anniversary dates --
    // get_upcoming_occasions collapses a confirmed couple's anniversary to
    // one row, per viewer, and leaves these null otherwise.
    partner_id: string | null;
    partner_username: string | null;
    partner_display_name: string | null;
  }>;

  const groupDateIds = rows.flatMap((r) =>
    r.kind === "group_date" && r.occasion_id !== null ? [r.occasion_id] : []
  );
  let people: Map<string, OccasionPerson[] | null>;
  try {
    people = await groupDatePeople(supabase, groupDateIds);
  } catch (peopleError) {
    console.error("getUpcomingOccasions: reading who the group dates are for failed", peopleError);
    return { error: "Failed to load upcoming occasions." };
  }

  return {
    data: rows.flatMap((r): UpcomingOccasion[] => {
      let forPeople: OccasionPerson[] | null = null;
      if (r.kind === "group_date") {
        const read = r.occasion_id === null ? undefined : people.get(r.occasion_id);
        // Not returned by the read of who it is for: the date has gone.
        if (read === undefined) return [];
        forPeople = read;
      }
      return [{
        occasionId: r.occasion_id,
        kind: r.kind,
        name: r.name,
        occasionDate: r.occasion_date,
        celebrantId: r.celebrant_id,
        celebrantUsername: r.celebrant_username,
        celebrantDisplayName: r.celebrant_display_name,
        groupId: r.group_id,
        groupName: r.group_name,
        partnerId: r.partner_id,
        partnerUsername: r.partner_username,
        partnerDisplayName: r.partner_display_name,
        forPeople,
      }];
    }),
  };
}

/**
 * The sentence for a refusal about who a date is for, or null when the error
 * is about something else. 22023 is the database functions' own refusals;
 * 23503 on occasion_people_member is a chosen person leaving the group in the
 * instant between a function's check and its write.
 */
function peopleRefusal(error: { code?: string; message?: string }): string | null {
  const message = error.message ?? "";
  if (error.code === "22023") {
    if (message.includes("choose who it is for")) return GROUP_DATE_RULES.chooseWho;
    if (message.includes("choose people who are in this group")) return GROUP_DATE_RULES.notInGroup;
  }
  if (error.code === "23503" && message.includes("occasion_people_member")) {
    return GROUP_DATE_RULES.notInGroup;
  }
  return null;
}

// Both writers call a database function on the user-scoped client, so the
// policies on occasions decide who may add or change a date, and the function
// writes the date and who it is for in one transaction. created_by is set by
// the function from the caller's own identity, never from the request.
export async function createGroupDate(input: {
  groupId: string;
  name: string;
  occasionDate: string;
  forIds?: string[] | null;
}): Promise<{ data: { id: string }; error?: never } | { error: string; data?: never }> {
  const userId = await getUserId();
  if (!userId) return { error: "Not authenticated" };

  const parsed = groupDateSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid occasion" };
  }

  const supabase = await createClient();

  const { data, error } = await supabase.rpc("add_group_date", {
    p_group_id: parsed.data.groupId,
    p_name: parsed.data.name,
    p_occasion_date: parsed.data.occasionDate,
    // Left out and null are both a date for everyone.
    p_user_ids: parsed.data.forIds ?? null,
  });

  if (error) {
    // 42501 is RLS refusing the insert -- the caller is not a member of that
    // group. Reported as a membership problem, not a generic failure.
    if (error.code === "42501") {
      return { error: GROUP_SENTENCES.notAMember };
    }
    const refusal = peopleRefusal(error);
    if (refusal) return { error: refusal };
    console.error("createGroupDate: add_group_date failed", error);
    return { error: "Failed to create the occasion. Please try again." };
  }

  if (!data) {
    console.error("createGroupDate: no id returned after the insert");
    return { error: "Failed to create the occasion. Please try again." };
  }

  revalidatePath("/dashboard");
  revalidatePath(`/groups/${parsed.data.groupId}`);

  return { data: { id: data } };
}

/**
 * A zero-row result means the occasion does not exist OR the caller may not
 * touch it, and both return the SAME message on purpose. Telling them apart
 * would make this action an oracle for which occasion ids exist -- the same
 * reasoning acceptInvitation() documents for invitation tokens.
 */
export async function updateGroupDate(
  id: string,
  input: { name: string; occasionDate: string; forIds?: string[] | null }
): Promise<{ data: { id: string }; error?: never } | { error: string; data?: never }> {
  const userId = await getUserId();
  if (!userId) return { error: "Not authenticated" };

  // groupId is not being changed, so it is not part of this input. Reuse the
  // schema's field rules by parsing the fields that are.
  const parsed = groupDateSchema
    .pick({ name: true, occasionDate: true, forIds: true })
    .safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid occasion" };
  }

  const supabase = await createClient();

  // forIds left out leaves who the date is for as it was (so an app that does
  // not know about it cannot wipe it by renaming); null makes it for everyone.
  const { data, error } = await supabase.rpc("save_group_date", {
    p_occasion_id: id,
    p_name: parsed.data.name,
    p_occasion_date: parsed.data.occasionDate,
    p_set_people: parsed.data.forIds !== undefined,
    p_user_ids: parsed.data.forIds ?? null,
  });

  if (error) {
    if (error.code === "42501") {
      return { error: GROUP_DATE_SENTENCES.notYoursToEdit };
    }
    const refusal = peopleRefusal(error);
    if (refusal) return { error: refusal };
    console.error("updateGroupDate: save_group_date failed", error);
    return { error: "Failed to update the occasion. Please try again." };
  }

  // The function answers the date's group id, or null when no row changed.
  if (!data) {
    return { error: GROUP_DATE_SENTENCES.notYoursToEdit };
  }

  revalidatePath("/dashboard");
  revalidatePath(`/groups/${data}`);

  return { data: { id } };
}

export async function deleteGroupDate(
  id: string
): Promise<{ ok: true; error?: never } | { error: string; ok?: never }> {
  const userId = await getUserId();
  if (!userId) return { error: "Not authenticated" };

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("occasions")
    .delete()
    .eq("id", id)
    .eq("kind", "group_date")
    .select("id, group_id")
    .maybeSingle();

  if (error) {
    console.error("deleteGroupDate: delete failed", error);
    return { error: "Failed to delete the occasion. Please try again." };
  }

  if (!data) {
    return { error: GROUP_DATE_SENTENCES.notYoursToDelete };
  }

  revalidatePath("/dashboard");
  if (data.group_id) revalidatePath(`/groups/${data.group_id}`);

  return { ok: true };
}

// The .eq("kind", "group_date") on the delete above is belt-and-braces: the
// Task 1 policies already restrict it to group dates, but a celebrated
// occasion must never be reachable through a writer meant for group dates.
// The database functions add_group_date and save_group_date work on group
// dates only.
