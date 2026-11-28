// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { DateAudienceField } from "./DateAudienceField";

/**
 * Who a group's date is for: everyone in the group, or chosen people ticked from its members. The dialogs hold the
 * value; the field shows it and reports each change.
 */

afterEach(cleanup);

const MEMBERS = [
  { id: "d", name: "Dad" },
  { id: "m", name: "Mom" },
  { id: "g", name: "Gran" },
];

function open(value: string[] | null, disabled?: boolean) {
  const onChange = vi.fn();
  render(<DateAudienceField members={MEMBERS} value={value} onChange={onChange} disabled={disabled} />);
  return onChange;
}

const radio = (name: string) => screen.getByRole("radio", { name }) as HTMLInputElement;
const box = (name: string) => screen.getByRole("checkbox", { name }) as HTMLInputElement;

describe("DateAudienceField", () => {
  it("is a group named Who is it for?, holding its two choices", () => {
    open(null);
    const field = within(screen.getByRole("group", { name: "Who is it for?" }));
    expect(field.getAllByRole("radio").map((r) => (r as HTMLInputElement).labels?.[0]?.textContent)).toEqual([
      "Everyone in the group",
      "Chosen people",
    ]);
  });

  it("checks Everyone in the group for a value of null, and shows no member", () => {
    open(null);
    expect(radio("Everyone in the group").checked).toBe(true);
    expect(radio("Chosen people").checked).toBe(false);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("calls onChange([]) when Chosen people is chosen", () => {
    const onChange = open(null);
    fireEvent.click(radio("Chosen people"));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it("calls onChange([\"d\"]) when Dad is ticked", () => {
    const onChange = open([]);
    fireEvent.click(box("Dad"));
    expect(onChange).toHaveBeenCalledWith(["d"]);
  });

  it("calls onChange(null) when everyone is chosen again", () => {
    const onChange = open(["d"]);
    fireEvent.click(radio("Everyone in the group"));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("lists every member under Chosen people, in the order given, the chosen ones ticked", () => {
    open(["g"]);
    expect(radio("Chosen people").checked).toBe(true);
    expect(radio("Everyone in the group").checked).toBe(false);
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes.map((b) => b.labels?.[0]?.textContent)).toEqual(["Dad", "Mom", "Gran"]);
    expect(boxes.map((b) => b.checked)).toEqual([false, false, true]);
  });

  it("shows Chosen people with nobody ticked for an empty list", () => {
    open([]);
    expect(radio("Chosen people").checked).toBe(true);
    expect((screen.getAllByRole("checkbox") as HTMLInputElement[]).map((b) => b.checked)).toEqual([false, false, false]);
  });

  it("adds a person ticked to the ones chosen, and takes away one unticked", () => {
    const onChange = open(["d", "g"]);
    fireEvent.click(box("Mom"));
    expect(onChange).toHaveBeenLastCalledWith(["d", "g", "m"]);
    fireEvent.click(box("Dad"));
    expect(onChange).toHaveBeenLastCalledWith(["g"]);
  });

  it("turns off both choices and every person while disabled", () => {
    open(["d"], true);
    const controls = [...screen.getAllByRole("radio"), ...screen.getAllByRole("checkbox")];
    expect(controls).toHaveLength(5);
    expect(controls.every((c) => c.matches(":disabled"))).toBe(true);
  });

  it("can be used while not disabled", () => {
    open(["d"]);
    const controls = [...screen.getAllByRole("radio"), ...screen.getAllByRole("checkbox")];
    expect(controls.some((c) => c.matches(":disabled"))).toBe(false);
  });
});
