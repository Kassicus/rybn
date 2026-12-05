"use client";

import { useEffect, useState } from "react";
import {
  getTagChoices,
  getTagsForItems,
  tagItemForGroupDate,
  tagItemForMyOccasion,
  untagItem,
} from "@/lib/actions/item-occasions";
import { occasionLabel, type UpcomingOccasion } from "@/lib/occasions/display";
import {
  lacksOccasion,
  planOccasionChanges,
  resolveTagTarget,
  tickedKeysFor,
} from "@/lib/occasions/taggable";

interface UseItemOccasionsOptions {
  /** The item being edited: its tags are read, and start ticked. Null for a new item, which has none. */
  itemId?: string | null;
  /**
   * Which opening of the form this is. A form that can be closed and opened
   * again (the edit dialog) counts its openings: each one reads the choices
   * and the item's tags afresh, and whatever an earlier opening loaded or
   * ticked is not shown in it.
   */
  round?: number;
  /** False while the form is not on screen: nothing is read, and nothing is offered. */
  enabled?: boolean;
}

/** What one opening of the form read, and the ticks made in it since. */
type Loaded =
  | {
      round: number;
      failed: false;
      choices: UpcomingOccasion[];
      /** The occasion ids the item was tagged for when this was read. */
      taggedIds: string[];
      tickedKeys: string[];
    }
  | { round: number; failed: true };

export interface ItemOccasions {
  /** What may be ticked. Null while not known: still loading, or the load failed (`failed`). */
  choices: UpcomingOccasion[] | null;
  failed: boolean;
  tickedKeys: string[];
  setTickedKeys: (tickedKeys: string[]) => void;
  /** A save now should ask first: there are occasions to choose from and the item would be tagged for none. */
  lacksOccasion: boolean;
  /**
   * Makes the item's tags match the ticks, once the item itself is saved.
   * Answers the names of the occasions whose tick could not be written;
   * none when every one was, or when there was nothing to write.
   */
  write: (itemId: string) => Promise<string[]>;
}

/** A failed call answers as a refused one does: the tick was not written. */
async function attempt(
  write: () => Promise<{ error: string } | object>
): Promise<boolean> {
  try {
    return !("error" in (await write()));
  } catch {
    return false;
  }
}

/**
 * The "For an occasion" part of an item form (the add page and the edit
 * dialog): what may be ticked, what is ticked, whether saving should ask
 * first, and the writing of the tags once the item is saved. The form draws
 * it with ItemOccasionPicker and asks with NoOccasionWarning; the rules are in
 * lib/occasions/taggable.ts.
 *
 * The choices are read once the form is on screen, as WishlistPrivacySelector
 * reads the groups: both forms are client components. Until they come, and if
 * they cannot be read, there is nothing to tick and nothing is asked -- the
 * item saves as it would have before this existed, and its tags are left
 * exactly as they are.
 *
 * The tags are written AFTER the item, by the same actions the card's own tag
 * control uses, one at a time. That is not one transaction: the item can be
 * saved and a tag refused (its date deleted meanwhile, say). write() reports
 * which, so the form can say so instead of looking as if it all went through.
 */
export function useItemOccasions({
  itemId = null,
  round = 0,
  enabled = true,
}: UseItemOccasionsOptions = {}): ItemOccasions {
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const fail = () => {
      if (!cancelled) setLoaded({ round, failed: true });
    };

    Promise.all([getTagChoices(), itemId === null ? null : getTagsForItems([itemId])])
      .then(([choices, tags]) => {
        if (cancelled) return;
        if ("error" in choices || (tags !== null && "error" in tags)) {
          fail();
          return;
        }
        const taggedIds = itemId === null || tags === null ? [] : tags.data[itemId] ?? [];
        setLoaded({
          round,
          failed: false,
          choices: choices.data,
          taggedIds,
          tickedKeys: tickedKeysFor(choices.data, taggedIds),
        });
      })
      .catch(fail);

    return () => {
      cancelled = true;
    };
  }, [enabled, itemId, round]);

  // Only what THIS opening read counts: an earlier opening's choices, tags and
  // ticks are out of date the moment the form is opened again.
  const current = enabled && loaded !== null && loaded.round === round ? loaded : null;
  const ready = current !== null && !current.failed ? current : null;

  const setTickedKeys = (tickedKeys: string[]) => {
    setLoaded((was) =>
      was !== null && !was.failed && was.round === round ? { ...was, tickedKeys } : was
    );
  };

  const write = async (savedItemId: string): Promise<string[]> => {
    if (ready === null) return [];
    const changes = planOccasionChanges(ready.choices, ready.tickedKeys, ready.taggedIds);
    const missed: string[] = [];

    for (const occasion of changes.add) {
      const target = resolveTagTarget(occasion);
      // Null only for a group date with no row, which the database cannot hand back.
      if (target === null) continue;
      const written = await attempt(() =>
        target.via === "my"
          ? tagItemForMyOccasion(savedItemId, target.kind)
          : tagItemForGroupDate(savedItemId, target.occasionId)
      );
      if (!written) missed.push(occasionLabel(occasion));
    }

    for (const occasionId of changes.remove) {
      const written = await attempt(() => untagItem(savedItemId, occasionId));
      if (written) continue;
      // Every id to remove is a choice's own (planOccasionChanges), so it has a name.
      const occasion = ready.choices.find((o) => o.occasionId === occasionId);
      if (occasion) missed.push(occasionLabel(occasion));
    }

    return missed;
  };

  return {
    choices: ready?.choices ?? null,
    failed: current?.failed ?? false,
    tickedKeys: ready?.tickedKeys ?? [],
    setTickedKeys,
    lacksOccasion:
      ready !== null && lacksOccasion(ready.choices, ready.tickedKeys, ready.taggedIds),
    write,
  };
}
