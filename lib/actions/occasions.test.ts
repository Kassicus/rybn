import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * get_upcoming_occasions() does the real work of getUpcomingOccasions()
 * (privacy, derivation, the union) inside the database, so one thing this
 * action can get wrong on its own is the 12-column snake_case -> camelCase
 * row mapping (9 original plus the 3 partner_* columns added when a couple's
 * anniversary can be shown as one row). That is exactly the kind of bug that
 * type-checks cleanly -- swapping celebrant_username and
 * celebrant_display_name, say, both `string | null`, or silently dropping
 * partner_id into a hardcoded null -- and would ship silently without a test
 * pinning the mapping column by column. The other is its own second read of
 * who each group date is for, which has its own describe block below.
 *
 * Follows the mocking pattern established in ./invitations.test.ts: mock
 * @/lib/supabase/server and @/lib/auth/require-auth the same way. Task 5's
 * three writers below DO revalidate, unlike getUpcomingOccasions, so
 * next/cache is now mocked too -- omitted when this file only had a reader.
 *
 * getUpcomingOccasions calls supabase.rpc(), and then, when a group date is
 * among its rows, .from(...).select().in() on occasions and user_profiles.
 * The writers below call .from(...).insert() / .update() / .delete(), so the
 * shared supabase mock also grows the chainable table mock from
 * ./invitations.test.ts, with insert/update/delete spied so a test can
 * assert on the exact payload sent to Postgres (e.g. that created_by is the
 * caller's id, not something defaulted), and select/in spied so a test can
 * assert on what each read asks for.
 */

const getUserId = vi.fn();

vi.mock("@/lib/auth/require-auth", () => ({
  getUserId: () => getUserId(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const rpc = vi.fn();
const insertSpy = vi.fn();
const updateSpy = vi.fn();
const deleteSpy = vi.fn();
const eqSpy = vi.fn();
const selectSpy = vi.fn();
const inSpy = vi.fn();

/**
 * Same shape as invitations.test.ts's createSupabaseMock: every chain method
 * returns the chain, and the chain is thenable so `await from().select().eq()`
 * resolves without a terminal call while `.maybeSingle()` is its own promise.
 * Responses are queued per table and consumed in call order.
 *
 * insert/update/delete are additionally spied (not just chain-returning) so a
 * test can assert on exactly what was sent, e.g. that createGroupDate's
 * insert payload includes `created_by: userId`.
 */
function createSupabaseMock(script: Record<string, unknown[]>) {
  const queues: Record<string, unknown[]> = {};
  for (const [table, responses] of Object.entries(script)) {
    queues[table] = [...responses];
  }

  return {
    from(table: string) {
      const next = () => {
        const queue = queues[table];
        if (!queue || queue.length === 0) {
          throw new Error(`No scripted Supabase response left for "${table}"`);
        }
        return queue.shift();
      };

      const chain: Record<string, unknown> = {
        select: (...args: unknown[]) => {
          selectSpy(table, ...args);
          return chain;
        },
        eq: (...args: unknown[]) => {
          eqSpy(table, ...args);
          return chain;
        },
        in: (...args: unknown[]) => {
          inSpy(table, ...args);
          return chain;
        },
        insert: (payload: unknown) => {
          insertSpy(table, payload);
          return chain;
        },
        update: (payload: unknown) => {
          updateSpy(table, payload);
          return chain;
        },
        delete: () => {
          deleteSpy(table);
          return chain;
        },
      };
      chain.maybeSingle = async () => next();
      chain.single = async () => next();
      chain.then = (resolve: (value: unknown) => unknown) =>
        Promise.resolve(next()).then(resolve);
      return chain;
    },
  };
}

let supabase: ReturnType<typeof createSupabaseMock>;

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    ...supabase,
    rpc: (...args: unknown[]) => rpc(...args),
  }),
}));

const { revalidatePath } = await import("next/cache");
const { getUpcomingOccasions, createGroupDate, updateGroupDate, deleteGroupDate } =
  await import("./occasions");
const { shoppingPeople } = await import("@/lib/mobile/occasions");
const { shoppingOccasion } = await import("@/lib/mobile/shopping");

const GROUP_ID = "11111111-1111-1111-8111-111111111111";

beforeEach(() => {
  vi.clearAllMocks();
  getUserId.mockResolvedValue("user_123");
  // Reassigned per-test where a test needs specific scripted responses; a
  // getUpcomingOccasions test whose rows hold no group date never touches
  // .from(), so an empty script is fine as the default.
  supabase = createSupabaseMock({});
});

describe("getUpcomingOccasions", () => {
  it("maps every one of the 12 RPC columns to the right camelCase field", async () => {
    // Every column gets a distinct, identifiable value -- not all-nulls --
    // so a transposition between two same-typed columns (e.g. the two
    // celebrant name columns, or occasion_id/group_id, both uuid-shaped)
    // fails loudly instead of type-checking its way into production.
    //
    // The three partner_* columns are exercised the same way and are the
    // one thing this test exists to pin down beyond the original 9: a
    // mapper that drops them (returns partnerId: null regardless of the RPC
    // row) would still type-check -- null is a valid UpcomingOccasion value
    // -- and would render a viewer entitled to see both partners as if they
    // could see only one, with no error anywhere. Distinct, non-null values
    // here mean this test FAILS on that exact silent failure, not just on a
    // gross wiring break.
    rpc.mockResolvedValue({
      data: [
        {
          occasion_id: "occasion-id-1",
          kind: "anniversary",
          name: "name-value",
          occasion_date: "2026-10-05",
          celebrant_id: "celebrant-id-1",
          celebrant_username: "celebrant-username-1",
          celebrant_display_name: "celebrant-display-name-1",
          group_id: "group-id-1",
          group_name: "group-name-1",
          partner_id: "partner-id-1",
          partner_username: "partner-username-1",
          partner_display_name: "partner-display-name-1",
        },
      ],
      error: null,
    });

    const result = await getUpcomingOccasions();

    expect(result.error).toBeUndefined();
    expect(result.data).toEqual([
      {
        occasionId: "occasion-id-1",
        kind: "anniversary",
        name: "name-value",
        occasionDate: "2026-10-05",
        celebrantId: "celebrant-id-1",
        celebrantUsername: "celebrant-username-1",
        celebrantDisplayName: "celebrant-display-name-1",
        groupId: "group-id-1",
        groupName: "group-name-1",
        partnerId: "partner-id-1",
        partnerUsername: "partner-username-1",
        partnerDisplayName: "partner-display-name-1",
        forPeople: null,
      },
    ]);
  });

  it("passes daysAhead through as p_days_ahead, defaulting to 30", async () => {
    rpc.mockResolvedValue({ data: [], error: null });

    await getUpcomingOccasions();
    expect(rpc).toHaveBeenCalledWith("get_upcoming_occasions", {
      p_days_ahead: 30,
    });

    await getUpcomingOccasions(90);
    expect(rpc).toHaveBeenCalledWith("get_upcoming_occasions", {
      p_days_ahead: 90,
    });
  });

  it("maps a derived birthday row, where occasion_id and the group columns are NULL", async () => {
    rpc.mockResolvedValue({
      data: [
        {
          occasion_id: null,
          kind: "birthday",
          name: null,
          occasion_date: "2026-11-20",
          celebrant_id: "celebrant-id-2",
          celebrant_username: "celebrant-username-2",
          celebrant_display_name: "celebrant-display-name-2",
          group_id: null,
          group_name: null,
          partner_id: null,
          partner_username: null,
          partner_display_name: null,
        },
      ],
      error: null,
    });

    const result = await getUpcomingOccasions();

    expect(result.data).toEqual([
      {
        occasionId: null,
        kind: "birthday",
        name: null,
        occasionDate: "2026-11-20",
        celebrantId: "celebrant-id-2",
        celebrantUsername: "celebrant-username-2",
        celebrantDisplayName: "celebrant-display-name-2",
        groupId: null,
        groupName: null,
        partnerId: null,
        partnerUsername: null,
        partnerDisplayName: null,
        forPeople: null,
      },
    ]);
  });

  it("maps a group-date row, where celebrant_id and both celebrant name columns are NULL", async () => {
    supabase = createSupabaseMock({
      occasions: [{ data: [{ id: "occasion-id-3", for_chosen_people: false, occasion_people: [] }], error: null }],
    });
    rpc.mockResolvedValue({
      data: [
        {
          occasion_id: "occasion-id-3",
          kind: "group_date",
          name: "Holiday Party",
          occasion_date: "2026-12-19",
          celebrant_id: null,
          celebrant_username: null,
          celebrant_display_name: null,
          group_id: "group-id-3",
          group_name: "group-name-3",
          partner_id: null,
          partner_username: null,
          partner_display_name: null,
        },
      ],
      error: null,
    });

    const result = await getUpcomingOccasions();

    expect(result.data).toEqual([
      {
        occasionId: "occasion-id-3",
        kind: "group_date",
        name: "Holiday Party",
        occasionDate: "2026-12-19",
        celebrantId: null,
        celebrantUsername: null,
        celebrantDisplayName: null,
        groupId: "group-id-3",
        groupName: "group-name-3",
        partnerId: null,
        partnerUsername: null,
        partnerDisplayName: null,
        forPeople: null,
      },
    ]);
  });

  it("returns an empty array when the RPC resolves data: null", async () => {
    rpc.mockResolvedValue({ data: null, error: null });

    const result = await getUpcomingOccasions();

    expect(result.error).toBeUndefined();
    expect(result.data).toEqual([]);
  });

  it("returns a generic message on RPC error, without leaking the provider's own text", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "42883", message: "function public.get_upcoming_occasions(integer) does not exist" },
    });

    const result = await getUpcomingOccasions();

    expect(result.data).toBeUndefined();
    expect(result.error).toBe("Failed to load upcoming occasions.");
    expect(result.error).not.toContain("does not exist");
    expect(result.error).not.toContain("42883");
  });

  it("returns Not authenticated when signed out, without calling the RPC", async () => {
    getUserId.mockResolvedValue(null);

    const result = await getUpcomingOccasions();

    expect(result).toEqual({ error: "Not authenticated" });
    expect(rpc).not.toHaveBeenCalled();
  });
});

/**
 * After its own read, getUpcomingOccasions reads who each group date among the rows is for (the date's mark and its
 * people), and the names of those people. A date for chosen people must never reach a page as a date for everyone, so
 * either read failing fails the whole call.
 */
describe("getUpcomingOccasions: who each group date is for", () => {
  /** A row as get_upcoming_occasions returns it: a group's date with this id, or a birthday or anniversary. */
  function rpcRow(id: string, kind: "group_date" | "birthday" | "anniversary" = "group_date") {
    const groupDate = kind === "group_date";
    return {
      occasion_id: groupDate ? id : null,
      kind,
      name: groupDate ? `Date ${id}` : null,
      occasion_date: "2026-12-25",
      celebrant_id: groupDate ? null : `celebrant-${id}`,
      celebrant_username: groupDate ? null : `username-${id}`,
      celebrant_display_name: null,
      group_id: groupDate ? GROUP_ID : null,
      group_name: groupDate ? "Rivera Family" : null,
      partner_id: null,
      partner_username: null,
      partner_display_name: null,
    };
  }

  const PEOPLE_COLUMNS = "id, for_chosen_people, occasion_people ( user_id )";
  const NAME_COLUMNS = "id, username, display_name";
  const timedOut = { code: "57014", message: "canceling statement due to statement timeout" };

  it("no group date among the rows makes no second read, and every forPeople is null", async () => {
    rpc.mockResolvedValue({ data: [rpcRow("b", "birthday"), rpcRow("a", "anniversary")], error: null });

    const result = await getUpcomingOccasions();

    expect(result.data?.map((o) => o.forPeople)).toEqual([null, null]);
    expect(selectSpy).not.toHaveBeenCalled();
  });

  it("reads the group dates' marks once, by id; a date whose mark is false has null, and no names are read", async () => {
    supabase = createSupabaseMock({
      occasions: [{ data: [{ id: "o1", for_chosen_people: false, occasion_people: [] }], error: null }],
    });
    rpc.mockResolvedValue({ data: [rpcRow("o1"), rpcRow("b", "birthday")], error: null });

    const result = await getUpcomingOccasions();

    expect(result.data?.map((o) => [o.kind, o.forPeople])).toEqual([["group_date", null], ["birthday", null]]);
    expect(selectSpy.mock.calls).toEqual([["occasions", PEOPLE_COLUMNS]]);
    expect(inSpy.mock.calls).toEqual([["occasions", "id", ["o1"]]]);
  });

  it("a date for two people has them by name then id", async () => {
    // Mom's id and username both sort before Dad's, so only the name puts Dad first. The two Sams share a name, and
    // the later id has the earlier username, so only the id puts user_a first. Both dates list them out of order.
    supabase = createSupabaseMock({
      occasions: [{
        data: [
          { id: "o1", for_chosen_people: true, occasion_people: [{ user_id: "user_1mom" }, { user_id: "user_9dad" }] },
          { id: "o2", for_chosen_people: true, occasion_people: [{ user_id: "user_b" }, { user_id: "user_a" }] },
        ],
        error: null,
      }],
      user_profiles: [{
        data: [
          { id: "user_1mom", username: "alpha", display_name: "Mom" },
          { id: "user_9dad", username: "zed", display_name: "Dad" },
          { id: "user_a", username: "sam-z", display_name: "Sam" },
          { id: "user_b", username: "sam-a", display_name: "Sam" },
        ],
        error: null,
      }],
    });
    rpc.mockResolvedValue({ data: [rpcRow("o1"), rpcRow("o2")], error: null });

    const result = await getUpcomingOccasions();

    expect(result.data?.map((o) => o.forPeople)).toEqual([
      [{ id: "user_9dad", username: "zed", displayName: "Dad" }, { id: "user_1mom", username: "alpha", displayName: "Mom" }],
      [{ id: "user_a", username: "sam-z", displayName: "Sam" }, { id: "user_b", username: "sam-a", displayName: "Sam" }],
    ]);
    expect(selectSpy).toHaveBeenCalledWith("user_profiles", NAME_COLUMNS);
    const namesAsked = inSpy.mock.calls.filter(([table]) => table === "user_profiles");
    expect(namesAsked).toHaveLength(1);
    expect([...(namesAsked[0][2] as string[])].sort()).toEqual(["user_1mom", "user_9dad", "user_a", "user_b"]);
  });

  it("lists a date's people in the order the phone's answer lists whom to shop for (byPersonName)", async () => {
    // Names where two orderings could part: a blank display name (the username counts), no names (Someone), the same
    // name in two cases, an accent, and two people of one name (the id decides). The read returns them scrambled.
    const rows = [
      { id: "user_c", username: "zoe", display_name: "  " },
      { id: "user_f", username: "sam-a", display_name: "Sam" },
      { id: "user_b", username: null, display_name: null },
      { id: "user_d", username: "y", display_name: "Alex" },
      { id: "user_g", username: "g", display_name: `${String.fromCharCode(0xc9)}lodie` },
      { id: "user_e", username: "sam-z", display_name: "Sam" },
      { id: "user_a", username: "x", display_name: "alex" },
    ];
    supabase = createSupabaseMock({
      occasions: [{
        data: [{ id: "o1", for_chosen_people: true, occasion_people: rows.map((r) => ({ user_id: r.id })) }],
        error: null,
      }],
      user_profiles: [{ data: rows, error: null }],
    });
    rpc.mockResolvedValue({ data: [rpcRow("o1")], error: null });

    const [date] = (await getUpcomingOccasions()).data!;
    const members = new Map([[GROUP_ID, rows.map((r) => ({ ...r, avatar_url: null }))]]);
    const entry = shoppingOccasion(date, shoppingPeople(date, "user_caller", members, new Map()), [], "user_caller");

    expect(entry.for?.people).toEqual(entry.people.map((e) => e.person.id));
    expect(entry.for?.people).toEqual(["user_a", "user_d", "user_g", "user_e", "user_f", "user_b", "user_c"]);
  });

  it("a chosen person whose profile does not come back keeps null names", async () => {
    supabase = createSupabaseMock({
      occasions: [{
        data: [{ id: "o1", for_chosen_people: true, occasion_people: [{ user_id: "user_gone" }, { user_id: "user_9dad" }] }],
        error: null,
      }],
      user_profiles: [{ data: [{ id: "user_9dad", username: "zed", display_name: "Dad" }], error: null }],
    });
    rpc.mockResolvedValue({ data: [rpcRow("o1")], error: null });

    const result = await getUpcomingOccasions();

    expect(result.data?.map((o) => o.forPeople)).toEqual([[
      { id: "user_9dad", username: "zed", displayName: "Dad" },
      { id: "user_gone", username: null, displayName: null },
    ]]);
  });

  it("a date whose mark is true with no rows has [], and no names are read", async () => {
    supabase = createSupabaseMock({
      occasions: [{ data: [{ id: "o1", for_chosen_people: true, occasion_people: [] }], error: null }],
    });
    rpc.mockResolvedValue({ data: [rpcRow("o1")], error: null });

    const result = await getUpcomingOccasions();

    expect(result.data?.map((o) => o.forPeople)).toEqual([[]]);
    expect(selectSpy.mock.calls).toEqual([["occasions", PEOPLE_COLUMNS]]);
  });

  it("the second read failing answers its sentence and no data, never a date for everyone", async () => {
    supabase = createSupabaseMock({ occasions: [{ data: null, error: timedOut }] });
    rpc.mockResolvedValue({ data: [rpcRow("o1"), rpcRow("b", "birthday")], error: null });

    const result = await getUpcomingOccasions();

    expect(result).toEqual({ error: "Failed to load upcoming occasions." });
    expect(result.data).toBeUndefined();
  });

  it("the names read failing answers the same sentence and no data", async () => {
    supabase = createSupabaseMock({
      occasions: [{ data: [{ id: "o1", for_chosen_people: true, occasion_people: [{ user_id: "user_9dad" }] }], error: null }],
      user_profiles: [{ data: null, error: timedOut }],
    });
    rpc.mockResolvedValue({ data: [rpcRow("o1"), rpcRow("b", "birthday")], error: null });

    const result = await getUpcomingOccasions();

    expect(result).toEqual({ error: "Failed to load upcoming occasions." });
    expect(result.data).toBeUndefined();
  });

  it("asks for the dates in chunks of at most 100 ids, and one chunk failing fails the whole call", async () => {
    const ids = Array.from({ length: 150 }, (_, i) => `o${i}`);
    const forEveryone = (chunk: string[]) => chunk.map((id) => ({ id, for_chosen_people: false, occasion_people: [] }));
    rpc.mockResolvedValue({ data: ids.map((id) => rpcRow(id)), error: null });

    supabase = createSupabaseMock({
      occasions: [
        { data: forEveryone(ids.slice(0, 100)), error: null },
        { data: forEveryone(ids.slice(100)), error: null },
      ],
    });
    const whole = await getUpcomingOccasions();
    expect(whole.data).toHaveLength(150);
    expect(inSpy.mock.calls.map(([, , chunk]) => (chunk as string[]).length)).toEqual([100, 50]);

    supabase = createSupabaseMock({
      occasions: [{ data: forEveryone(ids.slice(0, 100)), error: null }, { data: null, error: timedOut }],
    });
    expect(await getUpcomingOccasions()).toEqual({ error: "Failed to load upcoming occasions." });
  });

  it("a group date missing from the second read is left out", async () => {
    supabase = createSupabaseMock({
      occasions: [{ data: [{ id: "o2", for_chosen_people: false, occasion_people: [] }], error: null }],
    });
    rpc.mockResolvedValue({ data: [rpcRow("o1"), rpcRow("b", "birthday"), rpcRow("o2")], error: null });

    const result = await getUpcomingOccasions();

    expect(result.data?.map((o) => o.occasionId ?? o.kind)).toEqual(["birthday", "o2"]);
  });
});

/**
 * createGroupDate, updateGroupDate and deleteGroupDate are the three writers
 * Task 5 adds. createGroupDate and updateGroupDate call the database
 * functions add_group_date and save_group_date (on the caller's own client, so
 * the policies on occasions decide); deleteGroupDate hits the table directly.
 * What these tests pin is the action's own logic: the schema gate ahead of
 * every database call, what each function is called with (above all that a
 * save which says nothing of who the date is for asks to leave its people
 * alone), the translation of the database's refusals into sentences, and the
 * not-found-or-not-yours message each of updateGroupDate and deleteGroupDate
 * returns on a zero-row result -- worded differently per action ("...to edit"
 * vs "...to delete"), but each one never distinguishes a missing occasion
 * from one that is not the caller's (that would make the action an oracle for
 * which occasion ids exist -- the same reasoning acceptInvitation()
 * documents), and that every writer revalidates both the dashboard and the
 * group page.
 */
describe("createGroupDate", () => {
  const ok = () => rpc.mockResolvedValue({ data: "occasion-1", error: null });

  it("calls add_group_date with the group, the tidied name, the day and no people when who it is for is left out, and answers the new id", async () => {
    ok();

    const result = await createGroupDate({ groupId: GROUP_ID, name: "Christmas 2026", occasionDate: "2026-12-25" });

    expect(result).toEqual({ data: { id: "occasion-1" } });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("add_group_date", {
      p_group_id: GROUP_ID,
      p_name: "Christmas 2026",
      p_occasion_date: "2026-12-25",
      p_user_ids: null,
    });
  });

  it("sends no people for null, the same as for left out", async () => {
    ok();
    await createGroupDate({ groupId: GROUP_ID, name: "Christmas 2026", occasionDate: "2026-12-25", forIds: null });
    expect(rpc).toHaveBeenCalledWith("add_group_date", expect.objectContaining({ p_user_ids: null }));
  });

  it("sends the people it is for, each once, the first appearance keeping its place", async () => {
    ok();
    await createGroupDate({ groupId: GROUP_ID, name: "Dad's Birthday", occasionDate: "2027-02-20", forIds: ["d", "d", "g"] });
    expect(rpc).toHaveBeenCalledWith("add_group_date", expect.objectContaining({ p_user_ids: ["d", "g"] }));
  });

  it("refuses an empty list with chooseWho, and anything that is not a list of texts, before reaching the database", async () => {
    const bad = [[], [""], [1], ["d", 2], "d", 7, {}];
    for (const forIds of bad) {
      const result = await createGroupDate({
        groupId: GROUP_ID,
        name: "Dad's Birthday",
        occasionDate: "2027-02-20",
        forIds: forIds as unknown as string[],
      });
      expect(result).toEqual({ error: "Choose who it's for." });
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses 501 ids with notInGroup, takes 500, before reaching the database", async () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `user_${i}`);

    const result = await createGroupDate({ groupId: GROUP_ID, name: "Dad's Birthday", occasionDate: "2027-02-20", forIds: ids(501) });
    expect(result).toEqual({ error: "Choose people who are in this group." });
    expect(rpc).not.toHaveBeenCalled();

    ok();
    const taken = await createGroupDate({ groupId: GROUP_ID, name: "Dad's Birthday", occasionDate: "2027-02-20", forIds: ids(500) });
    expect(taken).toEqual({ data: { id: "occasion-1" } });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid input before ever reaching the database", async () => {
    const result = await createGroupDate({ groupId: "not-a-uuid", name: "   ", occasionDate: "12/25/2026" });

    expect(result.error).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses a date that is not a real day, before reaching the database", async () => {
    for (const occasionDate of ["2026-02-30", "2026-02-29", "2026-04-31", "2026-13-01", "0000-01-01"]) {
      const result = await createGroupDate({ groupId: GROUP_ID, name: "Christmas 2026", occasionDate });
      expect(result).toEqual({ error: "Please enter a valid date (YYYY-MM-DD)" });
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses a 201-character name with a sentence", async () => {
    const result = await createGroupDate({ groupId: GROUP_ID, name: "n".repeat(201), occasionDate: "2026-12-25" });

    expect(result).toEqual({ error: "Keep the name to 200 characters or fewer." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("takes what the website's form sends: a leap day, and a 200-character name with spaces around it, stored trimmed", async () => {
    ok();

    const result = await createGroupDate({ groupId: GROUP_ID, name: ` ${"n".repeat(200)} `, occasionDate: "2028-02-29" });

    expect(result).toEqual({ data: { id: "occasion-1" } });
    expect(rpc).toHaveBeenCalledWith(
      "add_group_date",
      expect.objectContaining({ p_name: "n".repeat(200), p_occasion_date: "2028-02-29" })
    );
  });

  it("refuses a name of only hidden characters with a sentence, before reaching the database", async () => {
    for (const name of ["\u{200B}", "\u{200B}\u{2060}\u{FEFF}", " \u{202E}\n\t"]) {
      const result = await createGroupDate({ groupId: GROUP_ID, name, occasionDate: "2026-12-25" });
      expect(result).toEqual({ error: "Give this occasion a name" });
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("stores the name on one line, tidied as a group's own name is", async () => {
    ok();

    await createGroupDate({ groupId: GROUP_ID, name: "Gran's\n80th\u{202E}\u{200B}party ", occasionDate: "2027-03-14" });

    expect(rpc).toHaveBeenCalledWith("add_group_date", expect.objectContaining({ p_name: "Gran's 80th party" }));
  });

  it('reports "You are not a member of this group" on a 42501, not the raw policy error', async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: 'new row violates row-level security policy for table "occasions"' },
    });

    const result = await createGroupDate({ groupId: GROUP_ID, name: "Christmas 2026", occasionDate: "2026-12-25" });

    expect(result.error).toBe("You are not a member of this group");
    expect(result.error).not.toContain("row-level security");
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("answers each of the database's two 22023 refusals with its own sentence", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "22023", message: "choose who it is for" } });
    expect(await createGroupDate({ groupId: GROUP_ID, name: "Dad's Birthday", occasionDate: "2027-02-20", forIds: ["d"] }))
      .toEqual({ error: "Choose who it's for." });

    rpc.mockResolvedValueOnce({ data: null, error: { code: "22023", message: "choose people who are in this group" } });
    expect(await createGroupDate({ groupId: GROUP_ID, name: "Dad's Birthday", occasionDate: "2027-02-20", forIds: ["d"] }))
      .toEqual({ error: "Choose people who are in this group." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("answers notInGroup when a chosen person leaves in the instant between the function's check and its write", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "23503", message: 'insert or update on table "occasion_people" violates foreign key constraint "occasion_people_member"' },
    });

    const result = await createGroupDate({ groupId: GROUP_ID, name: "Dad's Birthday", occasionDate: "2027-02-20", forIds: ["d"] });

    expect(result).toEqual({ error: "Choose people who are in this group." });
  });

  it("keeps the generic sentence for any other 23503, and for any other error, and logs it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const generic = { error: "Failed to create the occasion. Please try again." };

    rpc.mockResolvedValueOnce({ data: null, error: { code: "23503", message: 'violates foreign key constraint "occasions_group_id_fkey"' } });
    expect(await createGroupDate({ groupId: GROUP_ID, name: "Christmas 2026", occasionDate: "2026-12-25" })).toEqual(generic);

    rpc.mockResolvedValueOnce({ data: null, error: { code: "22023", message: "something else" } });
    expect(await createGroupDate({ groupId: GROUP_ID, name: "Christmas 2026", occasionDate: "2026-12-25" })).toEqual(generic);

    rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000", message: "boom" } });
    expect(await createGroupDate({ groupId: GROUP_ID, name: "Christmas 2026", occasionDate: "2026-12-25" })).toEqual(generic);

    expect(log).toHaveBeenCalledTimes(3);
    expect(revalidatePath).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("answers the generic sentence, and logs it, when no id comes back", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: null });

    const result = await createGroupDate({ groupId: GROUP_ID, name: "Christmas 2026", occasionDate: "2026-12-25" });

    expect(result).toEqual({ error: "Failed to create the occasion. Please try again." });
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });

  it("revalidates /dashboard and the group's page", async () => {
    ok();

    await createGroupDate({ groupId: GROUP_ID, name: "Christmas 2026", occasionDate: "2026-12-25" });

    expect(revalidatePath).toHaveBeenCalledWith("/dashboard");
    expect(revalidatePath).toHaveBeenCalledWith(`/groups/${GROUP_ID}`);
  });

  it("returns Not authenticated when signed out, without touching the database", async () => {
    getUserId.mockResolvedValue(null);

    const result = await createGroupDate({ groupId: GROUP_ID, name: "Christmas 2026", occasionDate: "2026-12-25" });

    expect(result).toEqual({ error: "Not authenticated" });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("updateGroupDate", () => {
  const saved = () => rpc.mockResolvedValue({ data: GROUP_ID, error: null });

  it("leaves who it is for alone when the input says nothing of it, so an old phone's rename keeps a date's people", async () => {
    saved();

    const result = await updateGroupDate("occasion-1", { name: "Christmas Party", occasionDate: "2026-12-24" });

    expect(result).toEqual({ data: { id: "occasion-1" } });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("save_group_date", {
      p_occasion_id: "occasion-1",
      p_name: "Christmas Party",
      p_occasion_date: "2026-12-24",
      p_set_people: false,
      p_user_ids: null,
    });
  });

  it("makes the date for everyone when forIds is null", async () => {
    saved();
    await updateGroupDate("occasion-1", { name: "Christmas Party", occasionDate: "2026-12-24", forIds: null });
    expect(rpc).toHaveBeenCalledWith("save_group_date", expect.objectContaining({ p_set_people: true, p_user_ids: null }));
  });

  it("sets the people it is for, each once, the first appearance keeping its place", async () => {
    saved();
    await updateGroupDate("occasion-1", { name: "Dad's Birthday", occasionDate: "2027-02-20", forIds: ["d", "d", "g"] });
    expect(rpc).toHaveBeenCalledWith("save_group_date", expect.objectContaining({ p_set_people: true, p_user_ids: ["d", "g"] }));
  });

  it("refuses an empty list with chooseWho, and anything that is not a list of texts, and 501 ids with notInGroup, before reaching the database", async () => {
    for (const forIds of [[], [""], [1], "d", 7]) {
      expect(await updateGroupDate("occasion-1", { name: "Dad's Birthday", occasionDate: "2027-02-20", forIds: forIds as unknown as string[] }))
        .toEqual({ error: "Choose who it's for." });
    }
    const many = Array.from({ length: 501 }, (_, i) => `user_${i}`);
    expect(await updateGroupDate("occasion-1", { name: "Dad's Birthday", occasionDate: "2027-02-20", forIds: many }))
      .toEqual({ error: "Choose people who are in this group." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects invalid input before ever reaching the database", async () => {
    const result = await updateGroupDate("occasion-1", { name: "", occasionDate: "not-a-date" });

    expect(result.error).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses a date that is not a real day, and a 201-character name, with a sentence, before reaching the database", async () => {
    expect(await updateGroupDate("occasion-1", { name: "Christmas Party", occasionDate: "2026-02-30" }))
      .toEqual({ error: "Please enter a valid date (YYYY-MM-DD)" });
    expect(await updateGroupDate("occasion-1", { name: "n".repeat(201), occasionDate: "2026-12-24" }))
      .toEqual({ error: "Keep the name to 200 characters or fewer." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses a name of only hidden characters, and stores any other on one line, tidied as a group's own name is", async () => {
    expect(await updateGroupDate("occasion-1", { name: "\u{200B}\u{2060}", occasionDate: "2026-12-24" }))
      .toEqual({ error: "Give this occasion a name" });
    expect(rpc).not.toHaveBeenCalled();

    saved();
    await updateGroupDate("occasion-1", { name: "Christmas\u{200B}\nParty", occasionDate: "2026-12-24" });
    expect(rpc).toHaveBeenCalledWith("save_group_date", expect.objectContaining({ p_name: "Christmas Party" }));
  });

  it("returns a not-found-or-not-yours message when the function says no row changed, without revealing which", async () => {
    rpc.mockResolvedValue({ data: null, error: null });

    const result = await updateGroupDate("occasion-1", { name: "Christmas Party", occasionDate: "2026-12-24" });

    // No row changed means "does not exist" OR "not yours" and this message
    // must not say which -- distinguishing them would let a caller enumerate
    // which occasion ids exist.
    expect(result.error).toBe("That occasion no longer exists, or is not yours to edit");
    expect(rpc).toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("answers each of the database's two 22023 refusals with its own sentence", async () => {
    const input = { name: "Dad's Birthday", occasionDate: "2027-02-20", forIds: ["d"] };

    rpc.mockResolvedValueOnce({ data: null, error: { code: "22023", message: "choose who it is for" } });
    expect(await updateGroupDate("occasion-1", input)).toEqual({ error: "Choose who it's for." });

    rpc.mockResolvedValueOnce({ data: null, error: { code: "22023", message: "choose people who are in this group" } });
    expect(await updateGroupDate("occasion-1", input)).toEqual({ error: "Choose people who are in this group." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("answers notInGroup when a chosen person leaves in the instant between the function's check and its write", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "23503", message: 'insert or update on table "occasion_people" violates foreign key constraint "occasion_people_member"' },
    });

    const result = await updateGroupDate("occasion-1", { name: "Dad's Birthday", occasionDate: "2027-02-20", forIds: ["d"] });

    expect(result).toEqual({ error: "Choose people who are in this group." });
  });

  it("answers notYoursToEdit on a 42501", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "not allowed" } });

    const result = await updateGroupDate("occasion-1", { name: "Christmas Party", occasionDate: "2026-12-24" });

    expect(result).toEqual({ error: "That occasion no longer exists, or is not yours to edit" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("keeps the generic sentence for any other 23503, and for any other error, and logs it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const generic = { error: "Failed to update the occasion. Please try again." };
    const input = { name: "Christmas Party", occasionDate: "2026-12-24" };

    rpc.mockResolvedValueOnce({ data: null, error: { code: "23503", message: 'violates foreign key constraint "occasions_group_id_fkey"' } });
    expect(await updateGroupDate("occasion-1", input)).toEqual(generic);

    rpc.mockResolvedValueOnce({ data: null, error: { code: "22023", message: "something else" } });
    expect(await updateGroupDate("occasion-1", input)).toEqual(generic);

    rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000", message: "boom" } });
    expect(await updateGroupDate("occasion-1", input)).toEqual(generic);

    expect(log).toHaveBeenCalledTimes(3);
    expect(revalidatePath).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("revalidates /dashboard and the group page the function answers with", async () => {
    saved();

    await updateGroupDate("occasion-1", { name: "Christmas Party", occasionDate: "2026-12-24" });

    expect(revalidatePath).toHaveBeenCalledWith("/dashboard");
    expect(revalidatePath).toHaveBeenCalledWith(`/groups/${GROUP_ID}`);
  });

  it("returns Not authenticated when signed out, without touching the database", async () => {
    getUserId.mockResolvedValue(null);

    const result = await updateGroupDate("occasion-1", { name: "Christmas Party", occasionDate: "2026-12-24" });

    expect(result).toEqual({ error: "Not authenticated" });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("deleteGroupDate", () => {
  it("scopes the delete to kind = group_date, so it can never reach a celebrated occasion", async () => {
    supabase = createSupabaseMock({
      occasions: [{ data: { id: "occasion-1", group_id: GROUP_ID }, error: null }],
    });

    await deleteGroupDate("occasion-1");

    expect(eqSpy).toHaveBeenCalledWith("occasions", "kind", "group_date");
  });

  it("returns a not-found-or-not-yours message on a zero-row result, without revealing which", async () => {
    supabase = createSupabaseMock({
      occasions: [{ data: null, error: null }],
    });

    const result = await deleteGroupDate("occasion-1");

    expect(result.error).toBe("That occasion no longer exists, or is not yours to delete");
    expect(deleteSpy).toHaveBeenCalled();
  });

  it("revalidates /dashboard and the occasion's group page", async () => {
    supabase = createSupabaseMock({
      occasions: [{ data: { id: "occasion-1", group_id: GROUP_ID }, error: null }],
    });

    await deleteGroupDate("occasion-1");

    expect(revalidatePath).toHaveBeenCalledWith("/dashboard");
    expect(revalidatePath).toHaveBeenCalledWith(`/groups/${GROUP_ID}`);
  });

  it("returns Not authenticated when signed out, without touching the database", async () => {
    getUserId.mockResolvedValue(null);

    const result = await deleteGroupDate("occasion-1");

    expect(result).toEqual({ error: "Not authenticated" });
    expect(deleteSpy).not.toHaveBeenCalled();
  });
});
