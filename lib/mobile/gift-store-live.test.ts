import { describe, it, expect, vi, beforeEach } from "vitest";

type Result = { data: unknown; error: unknown };
const calls: [string, ...unknown[]][] = [];
let scripted: Result[] = [];
const next = (): Promise<Result> => Promise.resolve(scripted.shift() ?? { data: null, error: null });

// A database function call takes the next scripted answer too, in the order the calls are made.
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: (...a: unknown[]) => {
      calls.push(["rpc", ...a]);
      return next();
    },
    from: (...a: unknown[]) => {
      calls.push(["from", ...a]);
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "insert", "update", "delete", "eq", "is", "in", "order", "range"]) {
        chain[m] = (...args: unknown[]) => {
          calls.push([m, ...args]);
          return chain;
        };
      }
      chain.single = () => {
        calls.push(["single"]);
        return next();
      };
      chain.maybeSingle = () => {
        calls.push(["maybeSingle"]);
        return next();
      };
      chain.then = (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) => next().then(resolve, reject);
      return chain;
    },
  }),
}));

const { createGiftStore } = await import("./gift-store-live");

const ME = "user_2abcDEF";
const GIFT_COLUMNS =
  "id, recipient_id, name, description, photo_url, product_link, price, status, wishlist_item_id, from_list, occasion_id, season_year, notes, is_archived, created_at, updated_at";
const NEW_GIFT = {
  recipient_id: "r1", name: "Scarf", description: null, photo_url: null, product_link: null, price: null, status: "planned" as const,
  wishlist_item_id: "i1", from_list: true, occasion_id: null, season_year: 2026, notes: null,
};
const callsOf = (name: string) => calls.filter((c) => c[0] === name).map((c) => c.slice(1));
const CLAIM_COLUMNS =
  "item_id, occasion_id, claimed_at, occasions ( occasion_date ), wishlist_items ( id, user_id, title, description, url, price, image_url )";
const MARK_COLUMNS = ["purchased", "purchased_at", "out_of_stock_marked_by", "out_of_stock_marked_at"];
/** An item embedded in a claim, as CLAIM_COLUMNS read it. */
const embedded = (id: string, title: string) =>
  ({ id, user_id: "user_2momABC", title, description: null, url: null, price: 89, image_url: null });
const claimOn = (item: ReturnType<typeof embedded> | null, itemId = item?.id ?? "gone") =>
  ({ item_id: itemId, occasion_id: null, claimed_at: "2026-11-08T19:21:40+00:00", occasions: null, wishlist_items: item });
const MOM = { id: "user_2momABC", username: "maria", display_name: "Mom", avatar_url: null };

beforeEach(() => {
  calls.length = 0;
  scripted = [];
});

describe("createGiftStore", () => {
  it("reads the caller's own claims with the columns it needs, their items' marks, and the owners' named columns", async () => {
    scripted = [
      {
        data: [{
          item_id: "i1", occasion_id: "o1", claimed_at: "2026-11-08T19:21:40.123456+00:00", occasions: { occasion_date: "2026-12-25" },
          wishlist_items: { id: "i1", user_id: "user_2momABC", title: "Scarf", description: null, url: null, price: 89, image_url: null },
        }],
        error: null,
      },
      { data: [], error: null },
      { data: [MOM], error: null },
    ];
    const claims = await (await createGiftStore(ME)).activeClaims();
    expect(calls.slice(0, 4)).toEqual([
      ["from", "wishlist_claims"],
      ["select", CLAIM_COLUMNS],
      ["eq", "claimed_by", ME],
      ["is", "released_at", null],
    ]);
    expect(calls.slice(4)).toEqual([
      ["order", "item_id", { ascending: true }],
      ["range", 0, 999],
      ["rpc", "visible_item_marks", { p_item_ids: ["i1"] }],
      ["from", "user_profiles"],
      ["select", "id, username, display_name, avatar_url"],
      ["in", "id", ["user_2momABC"]],
    ]);
    expect(claims).toEqual([{
      itemId: "i1", occasionId: "o1", occasionDate: "2026-12-25", claimedAt: "2026-11-08T19:21:40.123456+00:00",
      item: { id: "i1", ownerId: "user_2momABC", title: "Scarf", description: null, url: null, price: 89, imageValue: null, purchased: false },
      owner: MOM,
    }]);
  });

  it("reads whether each claimed item is bought with one visible_item_marks() call for the items that came back", async () => {
    scripted = [
      {
        data: [
          claimOn(embedded("i1", "Scarf")),
          // More than was asked for: whether it is bought still comes from visible_item_marks() alone.
          claimOn({ ...embedded("i2", "Oven"), purchased: true } as ReturnType<typeof embedded>),
          claimOn(null, "i3"),
        ],
        error: null,
      },
      { data: [{ item_id: "i1", purchased: true, out_of_stock_marked_by: null }], error: null },
      { data: [MOM], error: null },
    ];
    const claims = await (await createGiftStore(ME)).activeClaims();
    expect(callsOf("rpc")).toEqual([["visible_item_marks", { p_item_ids: ["i1", "i2"] }]]);
    expect(claims.map((c) => [c.itemId, c.item?.purchased ?? null])).toEqual([["i1", true], ["i2", false], ["i3", null]]);
  });

  it("throws, naming the method, when the claimed items' marks cannot be read", async () => {
    scripted = [
      { data: [claimOn(embedded("i1", "Scarf"))], error: null },
      { data: null, error: { code: "57014", message: "marks broke" } },
    ];
    await expect((await createGiftStore(ME)).activeClaims()).rejects.toMatchObject({
      message: "activeClaims failed: marks broke",
      code: "57014",
    });
    // The marks read is what failed. The owners were asked for alongside it (the two are read together), and nothing
    // is asked after.
    expect(callsOf("rpc")).toEqual([["visible_item_marks", { p_item_ids: ["i1"] }]]);
    expect(callsOf("from")).toEqual([["wishlist_claims"], ["user_profiles"]]);
  });

  it("never asks for a mark column, every column or a bare select, on the claims or their embedded items", async () => {
    scripted = [
      { data: [claimOn(embedded("i1", "Scarf"))], error: null },
      { data: [], error: null },
      { data: [MOM], error: null },
    ];
    await (await createGiftStore(ME)).activeClaims();
    const selects = callsOf("select");
    expect(selects.length).toBeGreaterThan(0);
    for (const [columns] of selects) {
      expect(typeof columns).toBe("string");
      // Split on ":" too, so a column under an alias (p:purchased) or with a cast (purchased::text) is seen by its name.
      const named = String(columns).split(/[\s,():]+/).filter(Boolean);
      expect(named.length).toBeGreaterThan(0);
      expect(named.filter((column) => column === "*" || MARK_COLUMNS.includes(column))).toEqual([]);
    }
  });

  it("makes no owner query and asks nothing about marks when there are no claims", async () => {
    scripted = [{ data: [], error: null }];
    expect(await (await createGiftStore(ME)).activeClaims()).toEqual([]);
    expect(callsOf("from")).toEqual([["wishlist_claims"]]);
    expect(callsOf("rpc")).toEqual([]);
  });

  it("maps a claim whose item cannot be seen to item null", async () => {
    scripted = [
      { data: [{ item_id: "i1", occasion_id: null, claimed_at: "2026-11-08T19:21:40+00:00", occasions: null, wishlist_items: null }], error: null },
    ];
    expect(await (await createGiftStore(ME)).activeClaims()).toEqual([
      { itemId: "i1", occasionId: null, occasionDate: null, claimedAt: "2026-11-08T19:21:40+00:00", item: null, owner: null },
    ]);
    expect(callsOf("from")).toEqual([["wishlist_claims"]]);
    expect(callsOf("rpc")).toEqual([]);
  });

  it("filters every gift read and write to the caller", async () => {
    const store = await createGiftStore(ME);
    scripted = [{ data: [], error: null }];
    await store.gifts();
    expect(callsOf("from")).toEqual([["tracked_gifts"]]);
    expect(callsOf("select")).toEqual([[GIFT_COLUMNS]]);
    expect(callsOf("order")).toEqual([["created_at", { ascending: true }], ["id", { ascending: true }]]);
    expect(callsOf("range")).toEqual([[0, 999]]);
    expect(callsOf("eq")).toEqual([["user_id", ME]]);

    calls.length = 0;
    scripted = [{ data: { id: "g1" }, error: null }];
    await store.updateGift("g1", { status: "ordered" });
    expect(callsOf("from")).toEqual([["tracked_gifts"]]);
    expect(callsOf("maybeSingle")).toHaveLength(1); expect(callsOf("single")).toHaveLength(0);
    expect(callsOf("update")).toEqual([[{ status: "ordered" }]]);
    expect(callsOf("eq")).toEqual([["id", "g1"], ["user_id", ME]]);
    expect(callsOf("select")).toEqual([[GIFT_COLUMNS]]);

    calls.length = 0;
    scripted = [{ data: null, error: null }];
    await store.deleteGift("g1");
    expect(callsOf("from")).toEqual([["tracked_gifts"]]);
    expect(callsOf("delete")).toEqual([[]]);
    expect(callsOf("eq")).toEqual([["id", "g1"], ["user_id", ME]]);

    calls.length = 0;
    scripted = [{ data: { id: "g2" }, error: null }];
    await store.insertGift(NEW_GIFT);
    expect(callsOf("from")).toEqual([["tracked_gifts"]]);
    expect(callsOf("single")).toHaveLength(1); expect(callsOf("maybeSingle")).toHaveLength(0);
    expect(callsOf("insert")).toEqual([[{ user_id: ME, ...NEW_GIFT }]]);
    expect(callsOf("select")).toEqual([[GIFT_COLUMNS]]);

    calls.length = 0;
    scripted = [{ data: [], error: null }];
    await store.recipients();
    expect(callsOf("from")).toEqual([["gift_recipients"]]);
    expect(callsOf("select")).toEqual([["id, name, person_id"]]);
    expect(callsOf("eq")).toEqual([["user_id", ME]]);

    calls.length = 0;
    scripted = [{ data: { id: "r1", name: "Dad", person_id: "p" }, error: null }];
    await store.insertRecipient({ name: "Dad", person_id: "p" });
    expect(callsOf("from")).toEqual([["gift_recipients"]]);
    expect(callsOf("single")).toHaveLength(1);
    expect(callsOf("insert")).toEqual([[{ user_id: ME, name: "Dad", person_id: "p" }]]);
    expect(callsOf("select")).toEqual([["id, name, person_id"]]);
  });

  it("reads each recipient's notes with named columns, the caller's only", async () => {
    scripted = [{
      data: [
        { id: "r1", person_id: "user_2momABC", notes: "Medium in tops.", name: "Mom", user_id: ME },
        { id: "r2", person_id: null, notes: null },
      ],
      error: null,
    }];
    expect(await (await createGiftStore(ME)).recipientNotes()).toEqual([
      { id: "r1", person_id: "user_2momABC", notes: "Medium in tops." },
      { id: "r2", person_id: null, notes: null },
    ]);
    expect(calls).toEqual([
      ["from", "gift_recipients"],
      ["select", "id, person_id, notes"],
      ["eq", "user_id", ME],
      ["order", "id", { ascending: true }],
      ["range", 0, 999],
    ]);
  });

  it.each([["gifts"], ["recipients"], ["recipientNotes"], ["activeClaims"]] as const)(
    "%s asks again for the next range when a page comes back full, and not when it comes back short", async (method) => {
      const store = await createGiftStore(ME);
      const row = method === "recipients" ? { id: "r", name: "n", person_id: null }
        : method === "recipientNotes" ? { id: "r", person_id: null, notes: null }
        : method === "gifts" ? { id: "g" }
        : { item_id: "i", occasion_id: null, occasions: null, wishlist_items: null };
      const full = Array.from({ length: 1000 }, () => row);
      scripted = [{ data: full, error: null }, { data: [row, row], error: null }];
      expect(await store[method]()).toHaveLength(1002);
      expect(callsOf("range")).toEqual([[0, 999], [1000, 1999]]);

      calls.length = 0;
      scripted = [{ data: [row], error: null }];
      expect(await store[method]()).toHaveLength(1);
      expect(callsOf("range")).toEqual([[0, 999]]);

      scripted = [{ data: full, error: null }, { data: null, error: { code: "XX000", message: "later" } }];
      await expect(store[method]()).rejects.toMatchObject({ message: `${method} failed: later`, code: "XX000" });
    },
  );

  it("answers null when no gift of the caller's was updated", async () => {
    scripted = [{ data: null, error: null }];
    expect(await (await createGiftStore(ME)).updateGift("g9", { status: "ordered" })).toBeNull();
  });

  it("makes the update conditional on the stored status when told what it should be", async () => {
    scripted = [{ data: { id: "g1" }, error: null }];
    await (await createGiftStore(ME)).updateGift("g1", { status: "ordered" }, { status: "planned" });
    expect(callsOf("eq")).toEqual([["id", "g1"], ["user_id", ME], ["status", "planned"]]);
    calls.length = 0;
    scripted = [{ data: null, error: null }];
    expect(await (await createGiftStore(ME)).updateGift("g1", { status: "ordered" }, { status: "planned" })).toBeNull();
  });

  it("makes the delete conditional on the stored status when told what it should be", async () => {   // Minor 10
    scripted = [{ data: null, error: null }];
    await (await createGiftStore(ME)).deleteGift("g1", { status: "planned" });
    expect(callsOf("delete")).toEqual([[]]);
    expect(callsOf("eq")).toEqual([["id", "g1"], ["user_id", ME], ["status", "planned"]]);
  });

  it("names the clash from the index", async () => {
    const store = await createGiftStore(ME);
    const clash = (message: string) => ({ data: null, error: { code: "23505", message } });
    scripted = [clash('duplicate key value violates unique constraint "gift_recipients_one_per_person"')];
    expect(await store.insertRecipient({ name: "Dad", person_id: "p" })).toEqual({ ok: false, clash: "person" });
    scripted = [clash('duplicate key value violates unique constraint "gift_recipients_user_id_name_key"')];
    expect(await store.insertRecipient({ name: "Dad", person_id: "p" })).toEqual({ ok: false, clash: "name" });
    scripted = [clash('duplicate key value violates unique constraint "tracked_gifts_one_per_item"')];
    expect(await store.insertGift(NEW_GIFT)).toEqual({ ok: false, clash: "item" });
    scripted = [clash('duplicate key value violates unique constraint "tracked_gifts_one_per_item"')];
    expect(await store.updateGift("g1", { wishlist_item_id: "i1" })).toEqual({ ok: false, clash: "item" });
  });

  it("throws on any other database error, naming the method", async () => {
    const store = await createGiftStore(ME);
    scripted = [{ data: null, error: { code: "XX000", message: "boom" } }];
    await expect(store.insertGift(NEW_GIFT)).rejects.toMatchObject({ message: "insertGift failed: boom", code: "XX000" });
    scripted = [{ data: null, error: { code: "23505", message: 'unique constraint "something_else"' } }];
    await expect(store.insertGift(NEW_GIFT)).rejects.toMatchObject({ message: 'insertGift failed: unique constraint "something_else"', code: "23505" });
    scripted = [{ data: null, error: { code: "XX000", message: "boom" } }];
    await expect(store.gifts()).rejects.toMatchObject({ message: "gifts failed: boom", code: "XX000" });
    scripted = [{ data: null, error: { code: "XX000", message: "boom" } }];
    await expect(store.deleteGift("g1")).rejects.toMatchObject({ message: "deleteGift failed: boom", code: "XX000" });
  });

  it("refuses a picture path in someone else's folder before writing", async () => {
    const store = await createGiftStore(ME);
    await expect(store.insertGift({ ...NEW_GIFT, photo_url: "user_other/1-a.jpg" })).rejects.toThrow();
    await expect(store.updateGift("g1", { photo_url: "user_other/1-a.jpg" })).rejects.toThrow();
    expect(callsOf("insert")).toEqual([]);
    expect(callsOf("update")).toEqual([]);
  });

  it("never lets a field of the row override the caller's id", async () => {
    scripted = [{ data: { id: "g2" }, error: null }];
    await (await createGiftStore(ME)).insertGift({ ...NEW_GIFT, user_id: "user_other" } as typeof NEW_GIFT);
    expect(callsOf("insert")[0][0]).toMatchObject({ user_id: ME });
  });

  it("writes a picture that is the caller's own or an outside address", async () => {
    const store = await createGiftStore(ME);
    scripted = [{ data: { id: "g2" }, error: null }];
    await store.insertGift({ ...NEW_GIFT, photo_url: "https://images.example.com/a.jpg" });
    expect(callsOf("insert")[0][0]).toMatchObject({ photo_url: "https://images.example.com/a.jpg" });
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

describe("activeClaims, what it reads and when", () => {
  it("asks for the items' marks and their owners together, not one after the other", async () => {
    const marks = held<Result>();
    scripted = [
      { data: [claimOn(embedded("i1", "Scarf"))], error: null },
      marks.promise as unknown as Result,
      { data: [MOM], error: null },
    ];

    const pending = (await createGiftStore(ME)).activeClaims();
    await settle();

    // The marks have not answered, and the owners have been asked for.
    expect(callsOf("rpc")).toEqual([["visible_item_marks", { p_item_ids: ["i1"] }]]);
    expect(callsOf("from")).toEqual([["wishlist_claims"], ["user_profiles"]]);

    marks.answer({ data: [{ item_id: "i1", purchased: true, out_of_stock_marked_by: null }], error: null });
    const claims = await pending;
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({ itemId: "i1", owner: MOM, item: { id: "i1", purchased: true } });
  });

  it("answers the marks' failure when the marks and the owners both fail", async () => {
    scripted = [
      { data: [claimOn(embedded("i1", "Scarf"))], error: null },
      { data: null, error: { code: "57014", message: "marks broke" } },
      { data: null, error: { code: "XX000", message: "owners broke" } },
    ];
    await expect((await createGiftStore(ME)).activeClaims()).rejects.toMatchObject({
      message: "activeClaims failed: marks broke",
      code: "57014",
    });
  });

  it("answers the owners' failure when only the owners fail", async () => {
    scripted = [
      { data: [claimOn(embedded("i1", "Scarf"))], error: null },
      { data: [], error: null },
      { data: null, error: { code: "XX000", message: "owners broke" } },
    ];
    await expect((await createGiftStore(ME)).activeClaims()).rejects.toMatchObject({
      message: "activeClaims failed: owners broke",
      code: "XX000",
    });
  });
});
