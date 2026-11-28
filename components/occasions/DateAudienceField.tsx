"use client";

import { useId } from "react";

/** One member of a date's group, as a dialog offers them: their id, and their name as personName gives it. */
export interface DateAudienceMember {
  id: string;
  name: string;
}

interface DateAudienceFieldProps {
  /** Every member of the date's group, in the order the group's page lists them. */
  members: DateAudienceMember[];
  /** null: everyone in the group. A list: the ids of the chosen people (empty: nobody ticked yet). */
  value: string[] | null;
  onChange: (value: string[] | null) => void;
  disabled?: boolean;
}

const ROW = "flex cursor-pointer items-center gap-2 py-1 text-sm text-light-text-primary";
const CONTROL = "h-4 w-4 shrink-0 accent-primary";

/**
 * Who a group's date is for: everyone in the group, or chosen people ticked from its members. The dialog holds the
 * value; this shows it and reports each change, and checks nothing itself. The dialog refuses Chosen people with
 * nobody ticked, and the server decides who is in the group.
 */
export function DateAudienceField({ members, value, onChange, disabled = false }: DateAudienceFieldProps) {
  const group = useId();

  const toggle = (id: string) => {
    const chosen = value ?? [];
    onChange(chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id]);
  };

  return (
    <fieldset disabled={disabled} className="disabled:opacity-50">
      <legend className="text-sm font-medium text-light-text-primary">Who is it for?</legend>
      <div className="mt-1">
        <label className={ROW}>
          <input
            type="radio"
            name={group}
            className={CONTROL}
            checked={value === null}
            onChange={() => onChange(null)}
          />
          Everyone in the group
        </label>
        <label className={ROW}>
          <input
            type="radio"
            name={group}
            className={CONTROL}
            checked={value !== null}
            onChange={() => onChange(value ?? [])}
          />
          Chosen people
        </label>
        {value !== null && (
          <ul className="pl-6">
            {members.map((member) => (
              <li key={member.id}>
                <label className={ROW}>
                  <input
                    type="checkbox"
                    className={CONTROL}
                    checked={value.includes(member.id)}
                    onChange={() => toggle(member.id)}
                  />
                  <span className="min-w-0 truncate">{member.name}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
    </fieldset>
  );
}
