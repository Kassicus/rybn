import { dateIsFor } from "@/lib/occasions/audience";
import { isOccasionFor } from "@/lib/occasions/celebrant";
import { occasionLabel, type UpcomingOccasion } from "@/lib/occasions/display";
import { formatMonthDay } from "@/lib/utils/dates";

/**
 * Pure logic behind ItemOccasionTags (components/wishlist/ItemOccasionTags.tsx),
 * kept here so each rule is unit tested on its own, apart from the "use client"
 * component that draws it.
 */

/**
 * Occasions this component may ever offer as a TAG TARGET on an owner's own
 * wishlist item.
 *
 * getUpcomingOccasions() (lib/actions/occasions.ts) returns every occasion
 * the caller may SEE -- including other people's derived birthdays and
 * anniversaries, which is exactly what the dashboard's "Coming up" widget
 * wants and exactly wrong here. tagItemForMyOccasion() (lib/actions/
 * item-occasions.ts) takes no celebrant argument at all: get_or_create_
 * occasion()'s own header states "the caller is always the celebrant,
 * because you only tag YOUR OWN items, and your own items are for occasions
 * where you are the recipient" (supabase/migrations/
 * 20260911000000_get_or_create_occasion.sql). Offering a family member's
 * derived birthday as a pickable option would not error when picked -- it
 * would silently tag the CALLER's own birthday instead, because that
 * function has no id to target anyone else's. There is nothing for the
 * action layer to reject, so the wrong option is removed here instead.
 *
 * isOccasionFor(), not `celebrantId === userId`: a confirmed couple's
 * anniversary is stored under the canonical (user_a) partner, so an id
 * comparison drops the NON-canonical partner's own anniversary out of their
 * own tag picker. get_or_create_occasion resolves the same link on the write
 * side (20260912000015_link_aware_get_or_create_occasion.sql), so the option
 * this admits lands on the couple's one shared row -- these two changes had
 * to ship together, since admitting the partner here while that function
 * still inserted unconditionally under the caller would have materialized a
 * SECOND occasion for every couple that tagged before claiming.
 *
 * A group_date carries no celebrant at all. One for everyone is a shared
 * occasion any member of the group may tag toward, so it passes through; one
 * for chosen people passes through only for those people (dateIsFor), so
 * nobody is offered someone else's day for their own items. A tag already on
 * an item for a date that is no longer offered stays until its owner takes it
 * off, and its chip keeps the date's name (chipOccasions below).
 *
 * KNOWN GAP, deliberate -- do not "fix" by removing group_date from this
 * filter: tagging an item for a group_date currently has no read path. The
 * only viewer surface (app/(dashboard)/wishlist/user/[userId]/page.tsx)
 * picks the occasion in view with `occasionFor(occasions, userId)`, and a
 * group_date has BOTH celebrantId and partnerId null, so it can never
 * match there -- the tag is stored and renders back to the owner on their
 * own card, but no giver's list ever groups by it. Left in on purpose: this
 * is a design question (a group_date applies to everyone, so "see what
 * people want for Christmas" is a group roster, not one person's wishlist),
 * not a wire to route, and removing the option would take away something
 * the spec grants and that already means something to the owner today.
 * Phase 3's claiming is where this gets a read path. See "Known gap:
 * group-date tags are owner-visible only" in
 * _planning/2026-09-10-gift-giving-occasions-phase-2-plan.md.
 */
export function taggableOccasions(
  occasions: UpcomingOccasion[],
  userId: string
): UpcomingOccasion[] {
  return occasions.filter((o) =>
    o.kind === "group_date" ? dateIsFor(o, userId) : isOccasionFor(o, userId)
  );
}

/**
 * Occasions that may NAME the chip of a tag already on the owner's own item:
 * every one taggableOccasions() offers, plus every group date among
 * `occasions`, offered or not. A group date for other people, or one whose
 * chosen people have all gone, is still a date of the owner's group, so a tag
 * for it keeps its name until the owner takes it off. Another person's
 * birthday or anniversary is never among them. Kept in the order given.
 */
export function chipOccasions(
  occasions: UpcomingOccasion[],
  userId: string
): UpcomingOccasion[] {
  const offered = new Set(taggableOccasions(occasions, userId));
  return occasions.filter((o) => o.kind === "group_date" || offered.has(o));
}

/**
 * Of the occasions a caller may tag TOWARD, the ones not already tagged on
 * this item -- what the "add a tag" control should list.
 *
 * A never-materialized birthday/anniversary (occasionId: null) always
 * passes through: it cannot be "already tagged" until tagItemForMyOccasion
 * has given it a real id, and taggedOccasionIds only ever contains real ids
 * (getTagsForItems reads occasion_id off wishlist_item_occasions rows,
 * which are only ever inserted with a materialized id).
 */
export function untaggedOccasions(
  occasions: UpcomingOccasion[],
  taggedOccasionIds: string[]
): UpcomingOccasion[] {
  return occasions.filter(
    (o) => !o.occasionId || !taggedOccasionIds.includes(o.occasionId)
  );
}

export type TagTarget =
  | { via: "my"; kind: "birthday" | "anniversary" }
  | { via: "group"; occasionId: string };

/**
 * Which of the two write actions applies to a given occasion, and with what
 * argument.
 *
 * A derived birthday/anniversary the caller has never materialized has
 * occasionId: null and is tagged by KIND, not by id --
 * tagItemForMyOccasion() derives the date from the caller's own profile via
 * get_or_create_occasion() and ignores any id. A group_date is a stored row
 * (group_date_shape, supabase/migrations/
 * 20260910100000_occasions_schema.sql requires occasion_id whenever
 * kind = 'group_date') and always has a real id, tagged by that id via
 * tagItemForGroupDate().
 *
 * Returns null only for a group_date somehow missing its id, which the
 * schema constraint above should make unreachable through any row the
 * database will actually hand back -- a defensive floor, not a case this
 * app's data can produce, mirroring occasionLabel()'s own fallback in
 * lib/occasions/display.ts.
 */
export function resolveTagTarget(occasion: UpcomingOccasion): TagTarget | null {
  if (occasion.kind === "group_date") {
    return occasion.occasionId
      ? { via: "group", occasionId: occasion.occasionId }
      : null;
  }
  return { via: "my", kind: occasion.kind };
}

/*
 * The item forms -- the add page and the edit dialog -- offer taggableOccasions()
 * as boxes to tick (components/wishlist/ItemOccasionPicker.tsx), write the
 * tags when the item is saved, and ask first before saving an item that would
 * be tagged for nothing (components/wishlist/NoOccasionWarning.tsx). The four
 * functions below are their rules.
 */

/**
 * What a choice is ticked by: its occasion's row, or its kind while it has
 * none. Only the caller's own never-materialized birthday or anniversary
 * lacks a row, and there is at most one of each among the choices, so the
 * kind alone tells them apart -- the same key ItemOccasionTags' select uses.
 */
export function occasionChoiceKey(occasion: UpcomingOccasion): string {
  return occasion.occasionId ?? occasion.kind;
}

/**
 * The keys of the choices an item is already tagged for: what an edit starts
 * with ticked. A choice with no row yet is never among them -- a tag names a
 * row, so nothing is tagged for it until tagItemForMyOccasion() has made one.
 */
export function tickedKeysFor(
  choices: UpcomingOccasion[],
  taggedOccasionIds: string[]
): string[] {
  return choices
    .filter((o) => o.occasionId !== null && taggedOccasionIds.includes(o.occasionId))
    .map(occasionChoiceKey);
}

/**
 * Whether a save should stop and ask first: there are occasions to choose
 * from, and the item as it would be saved is tagged for none.
 *
 * Not while the choices are unknown (null: still loading, or the load
 * failed) and not when there are none -- nobody is asked to pick from
 * nothing. A tag outside the choices (one whose date has passed, or a date no
 * longer offered to this person) stays on the item whatever is ticked here
 * (planOccasionChanges() below), so an item that has one is still tagged for
 * something and is not asked about.
 */
export function lacksOccasion(
  choices: UpcomingOccasion[] | null,
  tickedKeys: string[],
  taggedOccasionIds: string[]
): boolean {
  if (choices === null || choices.length === 0) return false;
  if (choices.some((o) => tickedKeys.includes(occasionChoiceKey(o)))) return false;
  const offeredIds = choices.map((o) => o.occasionId);
  return taggedOccasionIds.every((id) => offeredIds.includes(id));
}

export interface OccasionChanges {
  /** Choices ticked that the item is not tagged for yet, in the order offered. */
  add: UpcomingOccasion[];
  /** The occasion ids of the choices the item is tagged for that are no longer ticked. */
  remove: string[];
}

/**
 * What a save has to write to make an item's tags match the ticks. Only the
 * choices are ever touched: a tag for anything else was not offered as a box,
 * so it was not the person's to untick, and it stays.
 */
export function planOccasionChanges(
  choices: UpcomingOccasion[],
  tickedKeys: string[],
  taggedOccasionIds: string[]
): OccasionChanges {
  const isTagged = (o: UpcomingOccasion) =>
    o.occasionId !== null && taggedOccasionIds.includes(o.occasionId);
  const isTicked = (o: UpcomingOccasion) => tickedKeys.includes(occasionChoiceKey(o));

  return {
    add: choices.filter((o) => isTicked(o) && !isTagged(o)),
    remove: choices.flatMap((o) =>
      o.occasionId !== null && isTagged(o) && !isTicked(o) ? [o.occasionId] : []
    ),
  };
}

export interface ResolvedTagChip {
  occasionId: string;
  label: string;
  /** Absolute month/day, e.g. "October 24th". Null when the occasion could
   *  not be resolved -- see the doc comment below. */
  dateLabel: string | null;
}

/**
 * Tagged occasion ids paired with the display info to render them as chips,
 * when that info is still available.
 *
 * Only an occasion chipOccasions(availableOccasions, userId) admits names a
 * chip, whatever `availableOccasions` holds: a group date the owner can see
 * does, offered to them or not; another person's birthday or anniversary
 * never does, and a chip for its id reads "Past occasion", as below.
 *
 * A tag can outlive its occasion's presence in `availableOccasions`:
 * get_upcoming_occasions() is a "next N days" window, so once an occasion's
 * date has passed it drops out -- a derived birthday/anniversary reappears
 * under a DIFFERENT id next year (occasions_celebrant_identity keys on
 * occasion_year) rather than the old row aging in place, and a past
 * group_date simply falls out of the window with nothing to replace it. The
 * tag row in wishlist_item_occasions survives until the owner explicitly
 * removes it. Those ids still need a chip -- with a working remove button --
 * even though there is nothing left to show but "this was tagged for
 * something."
 */
export function resolveTaggedChips(
  taggedOccasionIds: string[],
  availableOccasions: UpcomingOccasion[],
  userId: string
): ResolvedTagChip[] {
  const byId = new Map<string, UpcomingOccasion>();
  for (const o of chipOccasions(availableOccasions, userId)) {
    if (o.occasionId) byId.set(o.occasionId, o);
  }

  return taggedOccasionIds.map((occasionId) => {
    const occasion = byId.get(occasionId);
    if (!occasion) {
      return { occasionId, label: "Past occasion", dateLabel: null };
    }
    return {
      occasionId,
      label: occasionLabel(occasion),
      dateLabel: formatMonthDay(occasion.occasionDate),
    };
  });
}
