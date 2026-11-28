// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";

/**
 * The edit dialog opens with the date's own people ticked, and sends who the date is for only when the person changed
 * it: a dialog left open while someone else changes the date's people, then saved with only the name changed, leaves
 * them as they are. These render the real dialog and mock the actions and the router.
 */

const updateGroupDate = vi.fn();
const deleteGroupDate = vi.fn();
vi.mock("@/lib/actions/occasions", () => ({
  updateGroupDate: (id: string, input: unknown) => updateGroupDate(id, input),
  deleteGroupDate: (id: string) => deleteGroupDate(id),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const { GroupDateActions } = await import("./GroupDateActions");

const DATE_ID = "5f3b0d8c-6e2a-4b4f-8c9d-7a8b9c0d1e2f";
const DAD = "user_2dadABC";
const MOM = "user_2momABC";
const GRAN = "user_2grnABC";
const MEMBERS = [
  { id: DAD, name: "Dad" },
  { id: MOM, name: "Mom" },
  { id: GRAN, name: "Gran" },
];

const dialog = (forIds: string[] | null) => (
  <GroupDateActions
    occasionId={DATE_ID}
    name="Dad's Birthday"
    occasionDate="2027-02-20"
    members={MEMBERS}
    forIds={forIds}
  />
);

const openEdit = (forIds: string[] | null) => {
  const view = render(dialog(forIds));
  fireEvent.click(screen.getByRole("button", { name: "Edit Dad's Birthday" }));
  return view;
};

const radio = (name: string) => screen.getByRole("radio", { name }) as HTMLInputElement;
const box = (name: string) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
const rename = (value: string) => fireEvent.change(screen.getByLabelText("Name"), { target: { value } });
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

/** What the one save sent, once it has been sent. */
const sent = async () => {
  await waitFor(() => expect(updateGroupDate).toHaveBeenCalledTimes(1));
  expect(updateGroupDate.mock.calls[0][0]).toBe(DATE_ID);
  return updateGroupDate.mock.calls[0][1] as { name: string; occasionDate: string; forIds?: string[] | null };
};

/** The dialog closes once a save has gone through. */
const closed = () => waitFor(() => expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull());

const sorted = (ids: string[] | null | undefined) => [...(ids ?? [])].sort();

beforeEach(() => {
  vi.clearAllMocks();
  updateGroupDate.mockResolvedValue({ data: { id: DATE_ID } });
});

afterEach(cleanup);

describe("GroupDateActions, who the date is for", () => {
  it("opens a date for everyone with Everyone in the group chosen and no member shown", () => {
    openEdit(null);
    expect(screen.getByRole("group", { name: "Who is it for?" })).toBeTruthy();
    expect(radio("Everyone in the group").checked).toBe(true);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("opens a date for Dad with Chosen people chosen and only Dad ticked", () => {
    openEdit([DAD]);
    expect(radio("Chosen people").checked).toBe(true);
    expect([box("Dad"), box("Mom"), box("Gran")].map((b) => b.checked)).toEqual([true, false, false]);
  });

  // Review Focus 2.
  it("saved with only the name changed, says nothing about who it is for", async () => {
    openEdit([DAD]);
    rename("Dad's 60th");
    save();
    const input = await sent();
    expect(input.name).toBe("Dad's 60th");
    expect(input.occasionDate).toBe("2027-02-20");
    expect("forIds" in input).toBe(false);
    await closed();
  });

  // Review Focus 2: someone else changed the date's people while this dialog was open.
  it("says nothing about who it is for when the date's people changed while it was open and only the name was changed", async () => {
    const view = openEdit([DAD]);
    view.rerender(dialog([DAD, GRAN]));
    rename("Dad's 60th");
    save();
    const input = await sent();
    expect("forIds" in input).toBe(false);
    await closed();
  });

  it("says nothing about who it is for when a tick is taken back, or the same people are ticked again in another order", async () => {
    openEdit([DAD, GRAN]);
    fireEvent.click(box("Dad"));
    fireEvent.click(box("Dad"));
    fireEvent.click(box("Mom"));
    fireEvent.click(box("Mom"));
    save();
    const input = await sent();
    expect("forIds" in input).toBe(false);
    await closed();
  });

  it("sends both ids when Gran is ticked as well as Dad", async () => {
    openEdit([DAD]);
    fireEvent.click(box("Gran"));
    save();
    const input = await sent();
    expect(sorted(input.forIds)).toEqual(sorted([DAD, GRAN]));
    await closed();
  });

  it("sends null when a date for Dad is made for everyone", async () => {
    openEdit([DAD]);
    fireEvent.click(radio("Everyone in the group"));
    save();
    const input = await sent();
    expect("forIds" in input).toBe(true);
    expect(input.forIds).toBeNull();
    await closed();
  });

  it("refuses Chosen people with nobody ticked, calling nothing", async () => {
    openEdit(null);
    fireEvent.click(radio("Chosen people"));
    save();
    expect(await screen.findByText("Choose who it's for.")).toBeTruthy();
    expect(updateGroupDate).not.toHaveBeenCalled();
  });

  it("refuses a date for Dad once Dad is unticked, calling nothing", async () => {
    openEdit([DAD]);
    fireEvent.click(box("Dad"));
    save();
    expect(await screen.findByText("Choose who it's for.")).toBeTruthy();
    expect(updateGroupDate).not.toHaveBeenCalled();
  });

  it("opens a date whose people have all gone with Chosen people chosen and nobody ticked", () => {
    openEdit([]);
    expect(radio("Chosen people").checked).toBe(true);
    expect([box("Dad"), box("Mom"), box("Gran")].map((b) => b.checked)).toEqual([false, false, false]);
  });

  it("saves a date whose people have all gone, renamed, without saying who it is for", async () => {
    openEdit([]);
    rename("Gran's 80th");
    save();
    const input = await sent();
    expect(input.name).toBe("Gran's 80th");
    expect("forIds" in input).toBe(false);
    expect(screen.queryByText("Choose who it's for.")).toBeNull();
    await closed();
  });

  it("sends the one ticked on a date whose people have all gone", async () => {
    openEdit([]);
    fireEvent.click(box("Mom"));
    save();
    const input = await sent();
    expect(input.forIds).toEqual([MOM]);
    await closed();
  });

  it("sends null when a date whose people have all gone is made for everyone", async () => {
    openEdit([]);
    fireEvent.click(radio("Everyone in the group"));
    save();
    const input = await sent();
    expect("forIds" in input).toBe(true);
    expect(input.forIds).toBeNull();
    await closed();
  });

  it("turns the choice off while the save is in flight", async () => {
    let finish: (value: unknown) => void = () => undefined;
    updateGroupDate.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    openEdit([DAD]);
    rename("Dad's 60th");
    save();
    await waitFor(() => expect(updateGroupDate).toHaveBeenCalledTimes(1));
    const controls = [...screen.getAllByRole("radio"), ...screen.getAllByRole("checkbox")];
    expect(controls).toHaveLength(5);
    expect(controls.every((c) => c.matches(":disabled"))).toBe(true);
    await act(async () => finish({ data: { id: DATE_ID } }));
    await closed();
  });
});
