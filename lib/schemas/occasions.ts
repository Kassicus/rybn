import { z } from "zod";
import { isCalendarDay } from "@/lib/utils/dates";
import { tidyGroupText } from "@/lib/utils/groups";

/** The sentences the group date actions answer for a name or a date they refuse. */
export const GROUP_DATE_RULES = {
  name: "Give this occasion a name",
  nameTooLong: "Keep the name to 200 characters or fewer.",
  date: "Please enter a valid date (YYYY-MM-DD)",
  chooseWho: "Choose who it's for.",
  notInGroup: "Choose people who are in this group.",
} as const;

// The list of people a date is for: 1 to 500 ids, each a non-empty text, repeats
// kept once in the place of their first appearance. The 500 counts the list as
// sent. Whether each id is in the group is the database's to say. The mobile
// routes read a request's `for` with this same piece.
export const groupDateForList = z
  .array(
    z.string({ error: GROUP_DATE_RULES.chooseWho }).min(1, GROUP_DATE_RULES.chooseWho),
    { error: GROUP_DATE_RULES.chooseWho }
  )
  .min(1, GROUP_DATE_RULES.chooseWho)
  .max(500, GROUP_DATE_RULES.notInGroup)
  .transform((ids) => [...new Set(ids)]);

export const groupDateSchema = z.object({
  groupId: z.string().uuid(),
  // Made one line and trimmed first, as a group's own name is (tidyGroupText:
  // line breaks, control characters and invisible characters become spaces),
  // so a name of only hidden characters is no name. Then counted; the
  // occasions table holds at most 200 (occasion_name_length).
  name: z
    .string()
    .overwrite(tidyGroupText)
    .min(1, GROUP_DATE_RULES.name)
    .max(200, GROUP_DATE_RULES.nameTooLong),
  // Matches the occasions.occasion_date column's 'YYYY-MM-DD' shape, and must
  // name a day on the calendar: a date that is not a real day (2026-02-30) is
  // refused here with a sentence, before the database's own cast would refuse
  // it as an error. occasion_date is a plain `date` column.
  // celebration_date_in_year() never sees a group date at all; it only ever
  // runs over derived birthday/anniversary values from profile_info.
  occasionDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, GROUP_DATE_RULES.date)
    .refine(isCalendarDay, GROUP_DATE_RULES.date),
  // Who the date is for. Left out: an add makes a date for everyone and a
  // save leaves who it is for as it was. null: for everyone. Otherwise the list.
  forIds: groupDateForList.nullable().optional(),
});

export type GroupDateInput = z.infer<typeof groupDateSchema>;
