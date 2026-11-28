import { describe, it, expect } from "vitest";
import { dateIsFor, forLabel, isForChosenPeople, isOnlyForCaller, personName, soleChosenPerson } from "./audience";
import type { OccasionPerson } from "./display";

const dad = { id: "d", username: "luis", displayName: "Dad" };
const mom = { id: "m", username: "maria", displayName: "Mom" };
const gran = { id: "g", username: "gran", displayName: "Gran" };
const date = (forPeople: OccasionPerson[] | null) => ({ kind: "group_date" as const, forPeople });

describe("who a date is for", () => {
  it("a date for everyone is for anyone", () => expect(dateIsFor(date(null), "x")).toBe(true));
  it("a date for Dad is for Dad alone", () => expect(["d", "m"].map((id) => dateIsFor(date([dad]), id))).toEqual([true, false]));
  it("a birthday is never a group's date", () => expect(dateIsFor({ kind: "birthday", forPeople: null }, "d")).toBe(false));
  it("only for the caller: exactly them", () => expect([
    isOnlyForCaller(date([dad]), "d"), isOnlyForCaller(date([dad, gran]), "d"), isOnlyForCaller(date([dad]), "m"),
    isOnlyForCaller(date([]), "d"), isOnlyForCaller(date(null), "d")]).toEqual([true, false, false, false, false]));
  it("says who", () => expect([
    forLabel(date([dad]), "m"), forLabel(date([gran, mom]), "d"), forLabel(date([dad]), "d"), forLabel(date([dad, gran]), "d"),
    forLabel(date([dad, gran, mom]), null), forLabel(date([dad, gran, mom, { id: "a", username: "alex", displayName: null }]), null),
    forLabel(date(null), "m"), forLabel(date([]), "m")]).toEqual([
    "For Dad", "For Gran and Mom", "For you", "For you and Gran", "For Dad, Gran and Mom", "For Dad, Gran and 2 others", null, null]));
  it("names someone with nothing to go by", () => expect(personName({ id: "x", username: " ", displayName: null })).toBe("Someone"));

  it("names someone by their display name, else their username, a blank one counting as missing", () => expect([
    personName(dad), personName({ id: "a", username: "alex", displayName: null }), personName({ id: "a", username: "alex", displayName: "  " }),
  ]).toEqual(["Dad", "alex", "alex"]));
  it("a date for chosen people stays one when every one has gone; a date for everyone and a birthday are not", () => expect([
    isForChosenPeople(date([dad])), isForChosenPeople(date([])), isForChosenPeople(date(null)),
    isForChosenPeople({ kind: "birthday", forPeople: null }), isForChosenPeople({ kind: "anniversary", forPeople: null }),
  ]).toEqual([true, true, false, false, false]));
  it("a date whose people have all gone is for nobody, and an anniversary is never a group's date", () => expect([
    dateIsFor(date([]), "d"), dateIsFor({ kind: "anniversary", forPeople: null }, "d"),
  ]).toEqual([false, false]));
  it("a birthday is never only for the caller", () => expect(isOnlyForCaller({ kind: "birthday", forPeople: null }, "d")).toBe(false));
  it("says who: you first among more than three, and nothing for a birthday", () => expect([
    forLabel(date([dad, gran, mom, { id: "a", username: "alex", displayName: null }]), "m"),
    forLabel(date([dad, gran, mom]), "g"),
    forLabel({ kind: "birthday", forPeople: null }, "d"),
  ]).toEqual(["For you, Dad and 2 others", "For you, Dad and Mom", null]));
  it("the one person of a date for chosen people that lists exactly one, else nobody", () => expect([
    soleChosenPerson(date([dad])), soleChosenPerson(date(null)), soleChosenPerson({ kind: "birthday", forPeople: null }),
    soleChosenPerson({ kind: "anniversary", forPeople: null }), soleChosenPerson(date([])), soleChosenPerson(date([dad, gran])),
    soleChosenPerson(date([dad, gran, mom])),
  ]).toEqual([dad, null, null, null, null, null, null]));
});
