import type { OccasionPerson, UpcomingOccasion } from "@/lib/occasions/display";

/**
 * Who a date is for, answered in one place: every reader that asks whether a date is for someone, or says who it is
 * for, asks here rather than working it out for itself.
 *
 * Only a group's date has chosen people; forPeople is always null on a birthday or anniversary, which these answer
 * as not a group's date. A date for chosen people stays one when every one of them has gone: it is then for nobody,
 * never for everyone.
 */
export type Audience = Pick<UpcomingOccasion, "kind" | "forPeople">;

const given = (v: string | null): v is string => v !== null && v.trim() !== "";

/** Their display name, else their username, else "Someone"; a blank one counts as missing. */
export function personName(p: OccasionPerson): string {
  if (given(p.displayName)) return p.displayName;
  if (given(p.username)) return p.username;
  return "Someone";
}

/** A group's date for chosen people, whether or not any of them is still in the group. */
export function isForChosenPeople(o: Audience): boolean {
  return o.kind === "group_date" && o.forPeople !== null;
}

/** A group's date for everyone, or one that lists this person. Never a birthday or anniversary. */
export function dateIsFor(o: Audience, personId: string): boolean {
  if (o.kind !== "group_date") return false;
  return o.forPeople === null || o.forPeople.some((p) => p.id === personId);
}

/** A group's date for the caller and nobody else still in the group. */
export function isOnlyForCaller(o: Audience, callerId: string): boolean {
  const people = o.kind === "group_date" ? o.forPeople : null;
  return people !== null && people.length === 1 && people[0].id === callerId;
}

/** The one person still listed on a group's date for chosen people; null when it lists none or more than one, for a
 *  date for everyone, and for a birthday or anniversary. */
export function soleChosenPerson(o: Audience): OccasionPerson | null {
  const people = o.kind === "group_date" ? o.forPeople : null;
  return people !== null && people.length === 1 ? people[0] : null;
}

/** "A", "A and B", "A, B and C"; more than three, the first two and how many others. */
function joinNames(names: string[]): string {
  if (names.length > 3) return `${names[0]}, ${names[1]} and ${names.length - 2} others`;
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * What a row says about who a date is for: "For Dad", "For you and Gran", "For Mom, Gran and 2 others", with "you"
 * first when the viewer is listed and the others in their order. Null for a date for everyone, for a birthday or
 * anniversary, and for a date none of whose people is still in the group.
 */
export function forLabel(o: Audience, viewerId: string | null): string | null {
  if (o.kind !== "group_date" || o.forPeople === null || o.forPeople.length === 0) return null;
  const viewerListed = viewerId !== null && o.forPeople.some((p) => p.id === viewerId);
  const others = o.forPeople.filter((p) => p.id !== viewerId).map(personName);
  return `For ${joinNames(viewerListed ? ["you", ...others] : others)}`;
}
