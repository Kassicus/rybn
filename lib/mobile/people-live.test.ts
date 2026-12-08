import { describe, it, expect, vi, beforeEach } from "vitest";

type Result = { data: unknown; error: unknown; count?: number | null };
let responder: ((local: [string, ...unknown[]][]) => Result) | null = null;
/** What a database function call answers, from its name and arguments; no row when not set. */
let rpcResponder: ((name: string, args: unknown) => Result) | null = null;
const calls: [string, ...unknown[]][] = [];
let scripted: Result[] = [];
const next = (): Promise<Result> => Promise.resolve(scripted.shift() ?? { data: [], error: null });
const withSignedWishlistImages = vi.fn();
const getUpcomingOccasions = vi.fn();
const getSharedGroups = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: (name: string, args: unknown) => {
      calls.push(["rpc", name, args]);
      return Promise.resolve(rpcResponder ? rpcResponder(name, args) : { data: [], error: null });
    },
    from: (...a: unknown[]) => {
      calls.push(["from", ...a]);
      const chain: Record<string, unknown> = {};
      const local: [string, ...unknown[]][] = [["from", ...a]];
      for (const m of ["select", "eq", "in"]) {
        chain[m] = (...args: unknown[]) => {
          calls.push([m, ...args]);
          local.push([m, ...args]);
          return chain;
        };
      }
      chain.then = (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) =>
        (responder ? Promise.resolve(responder(local)) : next()).then(resolve, reject);
      return chain;
    },
  }),
}));
vi.mock("@/lib/supabase/signed-image", () => ({
  withSignedWishlistImages: (...a: unknown[]) => withSignedWishlistImages(...a),
}));
vi.mock("@/lib/actions/occasions", () => ({ getUpcomingOccasions: (...a: unknown[]) => getUpcomingOccasions(...a) }));
vi.mock("@/lib/actions/profile", () => ({ getSharedGroups: (...a: unknown[]) => getSharedGroups(...a) }));

const people = await import("./people-live");
const { IDS, world } = await import("./test-shopping");

const callsOf = (name: string) => calls.filter((c) => c[0] === name).map((c) => c.slice(1));
const PERSON = "id, username, display_name, avatar_url";
const OCCASION = "id, kind, name, occasion_date, celebrant_id, partner_id, group_id, groups ( name )";
const MARK_COLUMNS = ["purchased", "purchased_at", "out_of_stock_marked_by", "out_of_stock_marked_at"];

/** visible_item_marks() answering these items bought, and no row for any other. */
const boughtAre = (...ids: string[]) => (name: string, args: unknown): Result => {
  expect(name).toBe("visible_item_marks");
  const asked = (args as { p_item_ids: string[] }).p_item_ids;
  return {
    data: asked.filter((id) => ids.includes(id)).map((id) => ({ item_id: id, purchased: true, out_of_stock_marked_by: null })),
    error: null,
  };
};

beforeEach(() => {
  calls.length = 0;
  scripted = [];
  responder = null;
  rpcResponder = null;
  vi.clearAllMocks();
});

describe("people-live", () => {
  it("reads people by their four named columns, never the email", async () => {
    scripted = [{ data: [{ id: "u1", username: "a", display_name: "A", avatar_url: null, email: "a@example.com" }], error: null }];
    const found = await people.profiles(["u1", "u1"]);
    expect(callsOf("select")).toEqual([[PERSON]]);
    expect(callsOf("in")).toEqual([["id", ["u1"]]]);
    expect(found.get("u1")).toEqual({ id: "u1", username: "a", display_name: "A", avatar_url: null });
  });

  it("reads occasions without created_by", async () => {
    await people.occasionRows(["o1"]);
    expect(callsOf("from")).toEqual([["occasions"]]);
    expect(callsOf("select")).toEqual([[OCCASION]]);
    expect(String(callsOf("select")[0][0])).not.toContain("created_by");
  });

  it("counts members and visible items per id", async () => {
    scripted = [{ data: [{ group_id: "a" }, { group_id: "a" }, { group_id: "b" }], error: null }];
    expect(await people.memberCounts(["a", "b"])).toEqual(new Map([["a", 2], ["b", 1]]));
    expect(callsOf("select")).toEqual([["group_id"]]);
  });

  it("counts visible items on the database, one request per owner, from the reply's count and not its rows", async () => {
    responder = (local) => {
      const owner = local.find((c) => c[0] === "eq")![2] as string;
      // rows are a decoy: a head request returns none, and the count is all that is read
      return { data: [{ id: "x" }, { id: "y" }], count: owner === "a" ? 7 : owner === "b" ? 0 : null, error: null };
    };
    expect(await people.visibleItemCounts(["a", "b", "c", "a"])).toEqual(new Map([["a", 7], ["b", 0], ["c", 0]]));
    expect(callsOf("from")).toEqual([["wishlist_items"], ["wishlist_items"], ["wishlist_items"]]);
    expect(callsOf("select")).toEqual(Array(3).fill(["id", { count: "exact", head: true }]));
    expect(callsOf("eq").map((c) => c[0])).toEqual(["user_id", "user_id", "user_id"]);
    await expect((async () => { responder = () => ({ data: null, error: { message: "nope" } }); return people.visibleItemCounts(["a"]); })())
      .rejects.toThrow("visibleItemCounts failed: nope");
  });

  it("asks in chunks of at most 100 ids, in parallel, each id once, and merges the answers", async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `id${i}`);
    responder = (local) => {
      const asked = local.find((c) => c[0] === "in")![2] as string[];
      const table = local[0][1];
      if (table === "user_profiles") return { data: asked.map((id) => ({ id, username: id, display_name: null, avatar_url: null })), error: null };
      if (table === "group_members") return { data: asked.map((g) => ({ group_id: g, user_id: "u1" })), error: null };
      if (table === "occasions") return { data: asked.map((id) => ({ id })), error: null };
      return { data: asked.map((id) => ({ id, user_id: "owner", image_url: null })), error: null };
    };
    withSignedWishlistImages.mockImplementation(async (rows: unknown[]) => rows);
    const askedFor = () => callsOf("in").map((c) => c[1] as string[]);
    const check = () => {
      const sizes = askedFor().map((a) => a.length).sort((a, b) => b - a);
      expect(sizes).toEqual([100, 100, 50]);
      expect(askedFor().flat().sort()).toEqual([...ids].sort());
      calls.length = 0;
    };
    expect((await people.occasionRows([...ids, ...ids])).length).toBe(250); check();
    expect((await people.memberCounts([...ids, "id1"])).size).toBe(250); check();
    expect((await people.linkedItems(ids, "viewer")).size).toBe(250);
    // The marks of every item that came back, in one call.
    expect(callsOf("rpc").map((c) => ((c[1] as { p_item_ids: string[] }).p_item_ids).length)).toEqual([250]); check();
    expect((await people.profiles(ids)).size).toBe(250); check();
    responder = (local) => {
      const table = local[0][1];
      const asked = local.find((c) => c[0] === "in")![2] as string[];
      return table === "group_members"
        ? { data: asked.map((g) => ({ group_id: g, user_id: "u1" })), error: null }
        : { data: [{ id: "u1", username: "u", display_name: null, avatar_url: null }], error: null };
    };
    expect((await people.groupMembers(ids)).size).toBe(250);
    expect(callsOf("from").filter((c) => c[0] === "group_members").length).toBe(3);
  });

  it("fails the whole read, with the function's name, when any chunk fails", async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `id${i}`);
    responder = (local) => ((local.find((c) => c[0] === "in")![2] as string[]).includes("id150")
      ? { data: null, error: { message: "chunk broke" } }
      : { data: [], error: null });
    await expect(people.occasionRows(ids)).rejects.toThrow("occasionRows failed: chunk broke");
    await expect(people.memberCounts(ids)).rejects.toThrow("memberCounts failed: chunk broke");
    await expect(people.linkedItems(ids, "v")).rejects.toThrow("linkedItems failed: chunk broke");
    await expect(people.profiles(ids)).rejects.toThrow("profiles failed: chunk broke");
    await expect(people.groupMembers(ids)).rejects.toThrow("groupMembers failed: chunk broke");
  });

  it("answers a viewer's own item as not bought: visible_item_marks() answers nothing about it", async () => {
    const rows = [
      { id: "mine", user_id: "viewer", image_url: null },
      { id: "theirs", user_id: "other", image_url: null },
    ];
    scripted = [{ data: rows, error: null }];
    // As the database answers: the item the viewer owns gets no row.
    rpcResponder = boughtAre("theirs");
    withSignedWishlistImages.mockResolvedValue(rows);
    const found = await people.linkedItems(["mine", "theirs"], "viewer");
    expect([found.get("mine")!.purchased, found.get("theirs")!.purchased]).toEqual([false, true]);
  });

  it("reads whether each linked item is bought with one visible_item_marks() call for the items that came back, never from the row", async () => {
    const rows = [
      { id: "i1", user_id: "user_2momABC", image_url: null },
      // More than was asked for: whether it is bought still comes from visible_item_marks() alone.
      { id: "i2", user_id: "user_2momABC", image_url: null, purchased: true },
    ];
    scripted = [{ data: rows, error: null }];
    rpcResponder = boughtAre("i1");
    withSignedWishlistImages.mockImplementation(async (signed: unknown[]) => signed);
    const found = await people.linkedItems(["i1", "i2", "i3"], "user_2abcDEF");
    expect(callsOf("rpc")).toEqual([["visible_item_marks", { p_item_ids: ["i1", "i2"] }]]);
    expect([...found].map(([id, item]) => [id, item.purchased])).toEqual([["i1", true], ["i2", false]]);
  });

  it("throws the function's name and the database's words when the marks cannot be read", async () => {
    scripted = [{ data: [{ id: "i1", user_id: "user_2momABC", image_url: null }], error: null }];
    rpcResponder = () => ({ data: null, error: { code: "57014", message: "marks broke" } });
    withSignedWishlistImages.mockImplementation(async (signed: unknown[]) => signed);
    await expect(people.linkedItems(["i1"], "user_2abcDEF")).rejects.toMatchObject({
      message: "linkedItems failed: marks broke",
      code: "57014",
    });
  });

  it("never asks wishlist_items for a mark column, every column or a bare select", async () => {
    scripted = [{ data: [{ id: "i1", user_id: "user_2momABC", image_url: null }], error: null }];
    withSignedWishlistImages.mockImplementation(async (signed: unknown[]) => signed);
    await people.linkedItems(["i1"], "user_2abcDEF");
    await people.visibleItemCounts(["user_2momABC"]);
    const selects = callsOf("select");
    expect(selects).toHaveLength(2);
    for (const [columns] of selects) {
      expect(typeof columns).toBe("string");
      // Split on ":" too, so a column under an alias (p:purchased) or with a cast (purchased::text) is seen by its name.
      const named = String(columns).split(/[\s,():]+/).filter(Boolean);
      expect(named.length).toBeGreaterThan(0);
      expect(named.filter((column) => column === "*" || MARK_COLUMNS.includes(column))).toEqual([]);
    }
  });

  it("lists a group's members with their named columns, leaving out anyone whose profile is hidden", async () => {
    scripted = [
      { data: [{ group_id: "g", user_id: "u1" }, { group_id: "g", user_id: "u2" }], error: null },
      { data: [{ id: "u1", username: "a", display_name: "A", avatar_url: null }], error: null },
    ];
    expect(await people.groupMembers(["g"])).toEqual(
      new Map([["g", [{ id: "u1", username: "a", display_name: "A", avatar_url: null }]]]),
    );
    expect(callsOf("select")).toEqual([["group_id, user_id"], [PERSON]]);
  });

  it("signs linked items' pictures for the viewer, and keeps only the named fields", async () => {
    const rows = [{ id: "i1", user_id: "user_2momABC", image_url: "p/x.jpg" }];
    scripted = [{ data: rows, error: null }];
    withSignedWishlistImages.mockResolvedValue([{ ...rows[0], image_url: "https://signed", image_path: null }]);
    const found = await people.linkedItems(["i1"], "user_2abcDEF");
    expect(withSignedWishlistImages).toHaveBeenCalledWith(rows, "user_2abcDEF");
    expect(callsOf("select")).toEqual([["id, user_id, image_url, details"]]);
    expect(found).toEqual(new Map([["i1", { id: "i1", ownerId: "user_2momABC", purchased: false, imageUrl: "https://signed", details: [] }]]));
  });

  it("answers each linked item's details through shownDetails, and none when the column is unreadable", async () => {
    const rows = [
      { id: "i1", user_id: "user_2momABC", image_url: null, details: [{ kind: "size", value: "5.5 qt" }, { kind: "other", label: "Length", value: "Long" }] },
      { id: "i2", user_id: "user_2momABC", image_url: null, details: "junk" },
      { id: "i3", user_id: "user_2momABC", image_url: null, details: null },
    ];
    scripted = [{ data: rows, error: null }];
    withSignedWishlistImages.mockImplementation(async (signed: unknown[]) => signed);
    const found = await people.linkedItems(["i1", "i2", "i3"], "user_2abcDEF");
    expect(found.get("i1")!.details).toEqual([
      { kind: "size", label: "Size", value: "5.5 qt" },
      { kind: "other", label: "Length", value: "Long" },
    ]);
    expect(found.get("i2")!.details).toEqual([]);
    expect(found.get("i3")!.details).toEqual([]);
  });

  it("asks for nothing when given no ids", async () => {
    expect(await people.profiles([])).toEqual(new Map());
    expect(await people.groupMembers([])).toEqual(new Map());
    expect(await people.memberCounts([])).toEqual(new Map());
    expect(await people.visibleItemCounts([])).toEqual(new Map());
    expect(await people.occasionRows([])).toEqual([]);
    expect(await people.linkedItems([], "u")).toEqual(new Map());
    expect(callsOf("from")).toEqual([]);
    expect(callsOf("rpc")).toEqual([]);
  });

  it("throws the function's name and the database's words on an error", async () => {
    scripted = [{ data: null, error: { message: "boom" } }];
    await expect(people.occasionRows(["o1"])).rejects.toThrow("occasionRows failed: boom");
  });

  it("looks a year ahead, answering 401 for nobody and throwing for a failure", async () => {
    getUpcomingOccasions.mockResolvedValue({ data: world().upcoming });
    expect(await people.upcomingForCaller()).toEqual(world().upcoming);
    expect(getUpcomingOccasions).toHaveBeenCalledWith(365);
    getUpcomingOccasions.mockResolvedValue({ error: "Not authenticated" });
    expect(((await people.upcomingForCaller()) as Response).status).toBe(401);
    getUpcomingOccasions.mockResolvedValue({ error: "Failed to load upcoming occasions." });
    await expect(people.upcomingForCaller()).rejects.toThrow("getUpcomingOccasions failed");
  });

  it("names the occasions that involve a person: their own, and group dates of groups both are in", async () => {
    getUpcomingOccasions.mockResolvedValue({ data: world().upcoming });
    getSharedGroups.mockResolvedValue({ data: [{ id: IDS.rivera, name: "Rivera Family", type: "family", description: null }] });
    const found = (await people.occasionsForPerson("user_2momABC")) as { kind: string; occasionDate: string }[];
    expect(found.map((o) => [o.kind, o.occasionDate])).toEqual([["group_date", "2026-12-25"], ["birthday", "2027-01-14"]]);
  });

  it("leaves out a group date of a group the person is not in", async () => {
    const other = { ...world().upcoming[1], occasionId: "bbbbbbbb-3333-4333-8333-000000000001", groupId: IDS.bookClub,
      groupName: "Book Club", name: "Book Club party", occasionDate: "2027-02-01" };
    getUpcomingOccasions.mockResolvedValue({ data: [...world().upcoming, other] });
    getSharedGroups.mockResolvedValue({ data: [{ id: IDS.rivera, name: "Rivera Family", type: "family", description: null }] });
    const found = (await people.occasionsForPerson("user_2momABC")) as { groupId: string | null }[];
    expect(found.map((o) => o.groupId)).toEqual([IDS.rivera, null]);
  });

  it("answers 401 when getSharedGroups says nobody is signed in, and throws for any other failure", async () => {
    getUpcomingOccasions.mockResolvedValue({ data: world().upcoming });
    getSharedGroups.mockResolvedValue({ error: "Not authenticated" });
    expect(((await people.occasionsForPerson("user_2momABC")) as Response).status).toBe(401);
    getSharedGroups.mockResolvedValue({ error: "database words" });
    await expect(people.occasionsForPerson("user_2momABC")).rejects.toThrow("getSharedGroups failed: database words");
  });
});

/** A promise that stays unanswered until `answer` is called. */
function held<T>() {
  let answer!: (value: T) => void;
  const promise = new Promise<T>((resolve) => {
    answer = resolve;
  });
  return { promise, answer };
}

/** Lets everything that can start without another answer, start. */
const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

describe("people-live, what it reads and when", () => {
  it("signs linked items' pictures while their marks are read, not after", async () => {
    const rows = [{ id: "i1", user_id: "user_2momABC", image_url: "p/x.jpg" }];
    const marks = held<Result>();
    scripted = [{ data: rows, error: null }];
    rpcResponder = () => marks.promise as unknown as Result;
    withSignedWishlistImages.mockImplementation(async (signed: unknown[]) => signed);

    const pending = people.linkedItems(["i1"], "user_2abcDEF");
    await settle();

    // The marks have not answered, and the pictures have been sent for signing.
    expect(callsOf("rpc")).toHaveLength(1);
    expect(withSignedWishlistImages).toHaveBeenCalledWith(rows, "user_2abcDEF");

    marks.answer({ data: [{ item_id: "i1", purchased: true, out_of_stock_marked_by: null }], error: null });
    expect((await pending).get("i1")).toMatchObject({ purchased: true, imageUrl: "p/x.jpg" });
  });

  it("throws the marks' failure when the marks cannot be read and the signing fails too", async () => {
    scripted = [{ data: [{ id: "i1", user_id: "user_2momABC", image_url: null }], error: null }];
    rpcResponder = () => ({ data: null, error: { code: "57014", message: "marks broke" } });
    withSignedWishlistImages.mockRejectedValue(new Error("signing broke"));
    await expect(people.linkedItems(["i1"], "user_2abcDEF")).rejects.toMatchObject({
      message: "linkedItems failed: marks broke",
      code: "57014",
    });
  });

  it("asks which groups are shared with a person while the caller's occasions are read, not after", async () => {
    const upcoming = held<{ data: ReturnType<typeof world>["upcoming"] }>();
    getUpcomingOccasions.mockReturnValue(upcoming.promise);
    getSharedGroups.mockResolvedValue({ data: [{ id: IDS.rivera, name: "Rivera Family", type: "family", description: null }] });

    const pending = people.occasionsForPerson("user_2momABC");
    await settle();

    // The occasions have not answered, and the shared groups have been asked for.
    expect(getUpcomingOccasions).toHaveBeenCalledWith(365);
    expect(getSharedGroups).toHaveBeenCalledWith("user_2momABC");

    upcoming.answer({ data: world().upcoming });
    const found = (await pending) as { kind: string }[];
    expect(found.map((o) => o.kind)).toEqual(["group_date", "birthday"]);
  });

  it("answers the occasions' 401 when the occasions and the shared groups both fail", async () => {
    getUpcomingOccasions.mockResolvedValue({ error: "Not authenticated" });
    getSharedGroups.mockResolvedValue({ error: "database words" });
    expect(((await people.occasionsForPerson("user_2momABC")) as Response).status).toBe(401);
  });
});
