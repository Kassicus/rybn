import { describe, it, expect } from "vitest";
import {
  chipOccasions,
  lacksOccasion,
  occasionChoiceKey,
  planOccasionChanges,
  taggableOccasions,
  tickedKeysFor,
  untaggedOccasions,
  resolveTagTarget,
  resolveTaggedChips,
} from "./taggable";
import type { UpcomingOccasion } from "./display";
import { IDS, SAM, world } from "@/lib/mobile/test-shopping";

const USER = "user-1";
const OTHER = "user-2";

function birthday(over: Partial<UpcomingOccasion> = {}): UpcomingOccasion {
  return {
    occasionId: null,
    kind: "birthday",
    name: null,
    occasionDate: "2026-10-24",
    celebrantId: USER,
    celebrantUsername: "kason",
    celebrantDisplayName: "Kason",
    groupId: null,
    groupName: null,
    partnerId: null,
    partnerUsername: null,
    partnerDisplayName: null,
    forPeople: null,
    ...over,
  };
}

function groupDate(over: Partial<UpcomingOccasion> = {}): UpcomingOccasion {
  return {
    occasionId: "occ-group-1",
    kind: "group_date",
    name: "Christmas 2026",
    occasionDate: "2026-12-25",
    celebrantId: null,
    celebrantUsername: null,
    celebrantDisplayName: null,
    groupId: "group-1",
    groupName: "The Family",
    partnerId: null,
    partnerUsername: null,
    partnerDisplayName: null,
    forPeople: null,
    ...over,
  };
}

describe("taggableOccasions", () => {
  it("keeps the caller's own derived birthday/anniversary", () => {
    const mine = birthday();
    expect(taggableOccasions([mine], USER)).toEqual([mine]);
  });

  it("drops another celebrant's derived occasion -- tagItemForMyOccasion has no way to target it", () => {
    const moms = birthday({ celebrantId: OTHER, celebrantDisplayName: "Mom" });
    expect(taggableOccasions([moms], USER)).toEqual([]);
  });

  it("keeps every group_date regardless of celebrantId (always null)", () => {
    const gd = groupDate();
    expect(taggableOccasions([gd], USER)).toEqual([gd]);
  });

  it("filters a mixed list down to mine + all group dates", () => {
    const mine = birthday();
    const moms = birthday({ celebrantId: OTHER, celebrantDisplayName: "Mom" });
    const gd = groupDate();
    expect(taggableOccasions([mine, moms, gd], USER)).toEqual([mine, gd]);
  });

  // FINDING I2, the tagging half -- the check that would have caught the
  // whole class. A confirmed couple's anniversary is stored under the
  // canonical (user_a) partner, so for the OTHER partner
  // `celebrantId === userId` is false and their own anniversary vanished
  // from their own tag picker: they could not tag a single item for it.
  //
  // Falsifiable by: reverting taggableOccasions to
  // `o.celebrantId === userId` -- verified by making that edit, which fails
  // this test while every other test in this file keeps passing. The
  // existing "keeps the caller's own" test uses a celebrant-side fixture and
  // cannot see this bug.
  //
  // This test and the I1 database fix had to land together. Admitting the
  // partner here makes resolveTagTarget return { via: "my", kind:
  // "anniversary" }, which routes to tagItemForMyOccasion ->
  // get_or_create_occasion. Until 20260912000015 that function inserted
  // unconditionally under the caller, so this option would have materialized
  // a SECOND occasion row for the couple -- the exact defect the feature
  // exists to remove, fired on every couple rather than only when privacy
  // narrowed.
  it("keeps the NON-canonical partner's own collapsed anniversary", () => {
    const shared = birthday({
      kind: "anniversary",
      celebrantId: OTHER,
      celebrantDisplayName: "Alex",
      partnerId: USER,
      partnerUsername: "kason",
      partnerDisplayName: "Kason",
    });
    expect(taggableOccasions([shared], USER)).toEqual([shared]);
  });

  it("still drops a couple's anniversary from a third party's picker", () => {
    // The companion to the test above: admitting the partner must not admit
    // everybody. Without this, "keeps the partner's own" would also pass an
    // implementation that returned every anniversary to every caller.
    const shared = birthday({
      kind: "anniversary",
      celebrantId: OTHER,
      partnerId: "user-3",
      partnerUsername: "sam",
      partnerDisplayName: "Sam",
    });
    expect(taggableOccasions([shared], USER)).toEqual([]);
  });

  // A group's date for chosen people is offered to those people only.
  it("keeps a group date for chosen people the caller is one of, and drops one for other people or for nobody now", () => {
    const person = (id: string) => ({ id, username: null, displayName: null });
    const withMe = groupDate({ occasionId: "occ-2", forPeople: [person(OTHER), person(USER)] });
    const notMe = groupDate({ occasionId: "occ-3", forPeople: [person(OTHER)] });
    const nobody = groupDate({ occasionId: "occ-4", forPeople: [] });
    const everyone = groupDate();
    expect(taggableOccasions([withMe, notMe, nobody, everyone], USER)).toEqual([withMe, everyone]);
  });

  it("offers Dad's Birthday to Dad and not to Sam, and Christmas 2026 to both", () => {
    const w = world();
    const offered = (id: string) => taggableOccasions(w.upcoming, id).map((o) => o.occasionId);
    expect(offered(SAM)).toEqual([null, IDS.xmas]);
    expect(offered(w.people.dad.id)).toEqual([IDS.xmas, IDS.dadBirthday]);
  });
});

describe("untaggedOccasions", () => {
  it("keeps a never-materialized birthday even though occasionId is null", () => {
    const mine = birthday();
    expect(untaggedOccasions([mine], [])).toEqual([mine]);
  });

  it("drops a group date whose id is already in taggedOccasionIds", () => {
    const gd = groupDate({ occasionId: "occ-1" });
    expect(untaggedOccasions([gd], ["occ-1"])).toEqual([]);
  });

  it("keeps a group date whose id is not tagged yet", () => {
    const gd = groupDate({ occasionId: "occ-1" });
    expect(untaggedOccasions([gd], ["occ-other"])).toEqual([gd]);
  });

  it("drops a materialized birthday once its id appears in taggedOccasionIds", () => {
    const mine = birthday({ occasionId: "occ-bday-2026" });
    expect(untaggedOccasions([mine], ["occ-bday-2026"])).toEqual([]);
  });
});

describe("resolveTagTarget", () => {
  it("routes an unmaterialized birthday through tagItemForMyOccasion (by kind, not id)", () => {
    expect(resolveTagTarget(birthday({ occasionId: null, kind: "birthday" }))).toEqual({
      via: "my",
      kind: "birthday",
    });
  });

  it("routes a materialized anniversary through tagItemForMyOccasion too -- still by kind", () => {
    expect(
      resolveTagTarget(birthday({ occasionId: "occ-1", kind: "anniversary" }))
    ).toEqual({ via: "my", kind: "anniversary" });
  });

  it("routes a group date through tagItemForGroupDate, by id", () => {
    expect(resolveTagTarget(groupDate({ occasionId: "occ-group-1" }))).toEqual({
      via: "group",
      occasionId: "occ-group-1",
    });
  });

  it("returns null for a group_date impossibly missing its id", () => {
    expect(resolveTagTarget(groupDate({ occasionId: null }))).toBeNull();
  });
});

describe("chipOccasions", () => {
  it("keeps what is offered and every group date, and drops another person's birthday or anniversary", () => {
    const person = (id: string) => ({ id, username: null, displayName: null });
    const mine = birthday();
    const moms = birthday({ occasionId: "occ-moms", celebrantId: OTHER, celebrantDisplayName: "Mom" });
    const theirs = birthday({ kind: "anniversary", occasionId: "occ-theirs", celebrantId: OTHER, partnerId: "user-3" });
    const everyone = groupDate();
    const notMe = groupDate({ occasionId: "occ-3", forPeople: [person(OTHER)] });
    const nobody = groupDate({ occasionId: "occ-4", forPeople: [] });
    expect(chipOccasions([mine, moms, theirs, everyone, notMe, nobody], USER)).toEqual([mine, everyone, notMe, nobody]);
  });
});

describe("resolveTaggedChips", () => {
  it("resolves a tagged id to its label and date when the occasion is still available", () => {
    const mine = birthday({ occasionId: "occ-bday-2026", celebrantDisplayName: "Kason" });
    expect(resolveTaggedChips(["occ-bday-2026"], [mine], USER)).toEqual([
      { occasionId: "occ-bday-2026", label: "Kason's Birthday", dateLabel: "October 24th" },
    ]);
  });

  it("falls back to a generic chip when the tagged occasion has aged out of availableOccasions", () => {
    // e.g. a past group_date, or a derived birthday now materialized under a
    // different id for next year -- see the doc comment in taggable.ts.
    expect(resolveTaggedChips(["occ-stale"], [], USER)).toEqual([
      { occasionId: "occ-stale", label: "Past occasion", dateLabel: null },
    ]);
  });

  it("preserves the order and count of taggedOccasionIds, including duplicates against one list", () => {
    const gd = groupDate({ occasionId: "occ-group-1" });
    const mine = birthday({ occasionId: "occ-bday-2026" });
    const result = resolveTaggedChips(["occ-group-1", "occ-bday-2026"], [gd, mine], USER);
    expect(result.map((r) => r.occasionId)).toEqual(["occ-group-1", "occ-bday-2026"]);
  });

  // Design §7.4: a tag already on an item stays until its owner takes it off, so its chip keeps its date's name.
  it("names a chip by Dad's Birthday, a date for Dad, on Sam's and Mom's lists where it is not offered, and on Dad's", () => {
    const w = world();
    const chip = { occasionId: IDS.dadBirthday, label: "Dad's Birthday", dateLabel: "February 20th" };
    expect(resolveTaggedChips([IDS.dadBirthday], w.upcoming, SAM)).toEqual([chip]);
    expect(resolveTaggedChips([IDS.dadBirthday], w.upcoming, w.people.mom.id)).toEqual([chip]);
    expect(resolveTaggedChips([IDS.dadBirthday], w.upcoming, w.people.dad.id)).toEqual([chip]);
  });

  it("names a chip by a group date whose chosen people have all gone", () => {
    const gone = groupDate({ occasionId: "occ-gone", name: "Gran's 80th", forPeople: [] });
    expect(resolveTaggedChips(["occ-gone"], [gone], USER)).toEqual([
      { occasionId: "occ-gone", label: "Gran's 80th", dateLabel: "December 25th" },
    ]);
  });

  it("never names a chip by another person's birthday or anniversary, whatever it is handed", () => {
    const w = world();
    const theirs = birthday({ kind: "anniversary", occasionId: "occ-theirs", celebrantId: OTHER, partnerId: "user-3" });
    expect(resolveTaggedChips([IDS.momBirthday], w.upcoming, w.people.dad.id)).toEqual([
      { occasionId: IDS.momBirthday, label: "Past occasion", dateLabel: null },
    ]);
    expect(resolveTaggedChips(["occ-theirs"], [theirs], USER)).toEqual([
      { occasionId: "occ-theirs", label: "Past occasion", dateLabel: null },
    ]);
  });
});

// The item forms (the add page and the edit dialog) offer the choices as boxes to tick, and ask before saving an item
// that would be tagged for none of them.
describe("occasionChoiceKey", () => {
  it("is the occasion's row when it has one, and its kind while it has none", () => {
    expect(occasionChoiceKey(groupDate({ occasionId: "occ-1" }))).toBe("occ-1");
    expect(occasionChoiceKey(birthday({ occasionId: "occ-bday-2026" }))).toBe("occ-bday-2026");
    expect(occasionChoiceKey(birthday())).toBe("birthday");
    expect(occasionChoiceKey(birthday({ kind: "anniversary" }))).toBe("anniversary");
  });
});

describe("tickedKeysFor", () => {
  it("ticks the choices the item is tagged for, and no other", () => {
    const xmas = groupDate({ occasionId: "occ-xmas" });
    const easter = groupDate({ occasionId: "occ-easter", name: "Easter" });
    expect(tickedKeysFor([birthday(), xmas, easter], ["occ-easter", "occ-stale"])).toEqual(["occ-easter"]);
  });

  it("never ticks a birthday with no row yet: nothing can be tagged for it until it has one", () => {
    expect(tickedKeysFor([birthday()], ["birthday", "occ-1"])).toEqual([]);
  });
});

describe("lacksOccasion", () => {
  const choices = [birthday(), groupDate({ occasionId: "occ-xmas" })];

  it("is so when there are occasions to choose from and none is ticked", () => {
    expect(lacksOccasion(choices, [], [])).toBe(true);
  });

  it("is not once one is ticked, with a row or without", () => {
    expect(lacksOccasion(choices, ["occ-xmas"], [])).toBe(false);
    expect(lacksOccasion(choices, ["birthday"], [])).toBe(false);
  });

  it("is so when the only tick is for something that is not a choice", () => {
    expect(lacksOccasion(choices, ["occ-gone"], [])).toBe(true);
  });

  it("is so for an item whose only tags were unticked", () => {
    expect(lacksOccasion(choices, [], ["occ-xmas"])).toBe(true);
  });

  it("is not for an item that keeps a tag outside the choices, such as one whose date has passed", () => {
    expect(lacksOccasion(choices, [], ["occ-last-xmas"])).toBe(false);
  });

  it("is not when there is nothing to choose from", () => {
    expect(lacksOccasion([], [], [])).toBe(false);
  });

  it("is not while the choices are unknown", () => {
    expect(lacksOccasion(null, [], [])).toBe(false);
  });
});

describe("planOccasionChanges", () => {
  const mine = birthday();
  const xmas = groupDate({ occasionId: "occ-xmas" });
  const easter = groupDate({ occasionId: "occ-easter", name: "Easter" });
  const choices = [mine, xmas, easter];

  it("adds every ticked choice the item is not tagged for, one with no row yet among them", () => {
    expect(planOccasionChanges(choices, ["birthday", "occ-xmas"], [])).toEqual({ add: [mine, xmas], remove: [] });
  });

  it("removes the tag of a choice that is no longer ticked", () => {
    expect(planOccasionChanges(choices, ["occ-easter"], ["occ-xmas", "occ-easter"])).toEqual({
      add: [],
      remove: ["occ-xmas"],
    });
  });

  it("leaves a tag outside the choices as it is", () => {
    expect(planOccasionChanges(choices, [], ["occ-last-xmas"])).toEqual({ add: [], remove: [] });
  });

  it("changes nothing when the ticks are the item's tags", () => {
    expect(planOccasionChanges(choices, ["occ-xmas"], ["occ-xmas"])).toEqual({ add: [], remove: [] });
  });

  it("ignores a tick for something that is not a choice", () => {
    expect(planOccasionChanges(choices, ["occ-gone"], [])).toEqual({ add: [], remove: [] });
  });
});
