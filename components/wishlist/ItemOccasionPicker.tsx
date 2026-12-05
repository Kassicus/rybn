"use client";

import { Text } from "@/components/ui/text";
import { occasionLabel, type UpcomingOccasion } from "@/lib/occasions/display";
import { occasionChoiceKey } from "@/lib/occasions/taggable";
import { formatMonthDay } from "@/lib/utils/dates";
import { cn } from "@/lib/utils";

interface ItemOccasionPickerProps {
  /**
   * What may be ticked: getTagChoices() (lib/actions/item-occasions.ts), the
   * caller's own birthday and anniversary and the dates of their groups that
   * are for them. Null while they are not known -- still loading, or the load
   * failed (`failed`).
   */
  choices: UpcomingOccasion[] | null;
  /** The choices could not be loaded. */
  failed?: boolean;
  /** occasionChoiceKey() of each ticked choice. */
  tickedKeys: string[];
  /** The ticks as they would be after a click, in the order the choices are offered. */
  onChange: (tickedKeys: string[]) => void;
}

/**
 * "For an occasion" on the item forms (the add page and the edit dialog):
 * each occasion the item can be tagged for as a box to tick, any number of
 * them. It writes nothing -- the form writes the tags when the item is saved
 * (useItemOccasions.ts) -- and decides nothing about what is offered: that is
 * taggableOccasions(), on the server, before the choices reach it.
 *
 * The same occasions the tag control on an owner's own card offers
 * (ItemOccasionTags.tsx), named the same way (occasionLabel()). The words for
 * loading, for nothing to choose from and for a failed load are the phone
 * app's own (OccasionsSection.swift), so the two say the same thing.
 */
export function ItemOccasionPicker({
  choices,
  failed = false,
  tickedKeys,
  onChange,
}: ItemOccasionPickerProps) {
  if (choices === null) {
    return (
      <Text variant="secondary" size="sm">
        {failed
          ? "Couldn't load your dates. You can still save, and tag this item from your wishlist."
          : "Loading your dates…"}
      </Text>
    );
  }

  if (choices.length === 0) {
    return (
      <Text variant="secondary" size="sm">
        No dates coming up. Add your birthday in your profile, or a date to one of your groups.
      </Text>
    );
  }

  const toggle = (key: string) => {
    const ticked = tickedKeys.includes(key)
      ? tickedKeys.filter((k) => k !== key)
      : [...tickedKeys, key];
    // In the order offered, whatever order the boxes were clicked in.
    onChange(choices.map(occasionChoiceKey).filter((k) => ticked.includes(k)));
  };

  return (
    <fieldset className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <legend className="sr-only">What this item is for</legend>
      {choices.map((occasion) => {
        const key = occasionChoiceKey(occasion);
        const checked = tickedKeys.includes(key);
        return (
          <label
            key={key}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-md border p-4 transition-colors",
              "focus-within:ring-2 focus-within:ring-accent",
              checked
                ? "border-primary bg-primary-50"
                : "border-light-border hover:bg-light-background-hover"
            )}
          >
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 shrink-0 accent-primary"
              checked={checked}
              onChange={() => toggle(key)}
            />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="font-semibold">{occasionLabel(occasion)}</span>
              <Text size="sm" variant="secondary">
                {formatMonthDay(occasion.occasionDate)}
                {occasion.kind === "group_date" && occasion.groupName
                  ? ` · ${occasion.groupName}`
                  : ""}
              </Text>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
