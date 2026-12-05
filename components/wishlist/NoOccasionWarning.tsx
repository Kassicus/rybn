"use client";

import { useId } from "react";
import { CalendarHeart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Heading, Text } from "@/components/ui/text";

interface NoOccasionWarningProps {
  /** The words of the answer that saves the item as it is: "Add anyway" on the add page, "Save anyway" on an edit. */
  saveAnyway: string;
  /** Go back to the form, to pick an occasion. Nothing is saved. */
  onChoose: () => void;
  /** Save the item tagged for nothing. */
  onSaveAnyway: () => void;
}

/**
 * Asked by an item form before it saves an item that would be tagged for no
 * occasion, when there are occasions to choose from (lacksOccasion(),
 * lib/occasions/taggable.ts). A warning, not a rule: an item for no occasion
 * in particular is allowed, and "anyway" saves it.
 *
 * Drawn over the page like the question before an account is deleted
 * (app/(dashboard)/settings/delete-account-section.tsx), one layer higher so
 * it also covers the edit dialog it can be asked from. It opens on "Pick
 * one", and Escape means the same: the answer that changes nothing is the one
 * a stray key gives.
 */
export function NoOccasionWarning({
  saveAnyway,
  onChoose,
  onSaveAnyway,
}: NoOccasionWarningProps) {
  const titleId = useId();
  const sentenceId = useId();

  return (
    <>
      <div className="fixed inset-0 z-[60] bg-black/50" />

      <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={sentenceId}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              onChoose();
            }
          }}
          className="w-full max-w-md space-y-4 rounded-lg border border-light-border bg-light-background p-6 shadow-xl"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-gold-tint">
              <CalendarHeart className="h-5 w-5 text-gold-ink" aria-hidden="true" />
            </div>
            <Heading level="h4" id={titleId}>
              No occasion picked
            </Heading>
          </div>

          <Text id={sentenceId} variant="secondary" size="sm">
            You haven&apos;t picked what this item is for. Tagging it for a holiday or occasion
            tells people when to give it.
          </Text>

          <div className="flex gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={onSaveAnyway}
              className="flex-1"
            >
              {saveAnyway}
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={onChoose}
              autoFocus
              className="flex-1"
            >
              Pick one
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
