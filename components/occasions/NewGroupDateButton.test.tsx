// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";

/**
 * A new date starts as one for everyone in the group, and can be for chosen people instead. An add always says which:
 * forIds null for everyone, else the people ticked. These render the real dialog and mock the action and the router.
 */

const createGroupDate = vi.fn();
vi.mock("@/lib/actions/occasions", () => ({
  createGroupDate: (input: unknown) => createGroupDate(input),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const { NewGroupDateButton } = await import("./NewGroupDateButton");

const GROUP_ID = "7d1e5b3c-9a2f-4c6d-8e0b-1f2a3b4c5d6e";
const DAD = "user_2dadABC";
const MEMBERS = [
  { id: DAD, name: "Dad" },
  { id: "user_2momABC", name: "Mom" },
  { id: "user_2grnABC", name: "Gran" },
];

const radio = (name: string) => screen.getByRole("radio", { name }) as HTMLInputElement;
const box = (name: string) => screen.getByRole("checkbox", { name }) as HTMLInputElement;

const open = () => fireEvent.click(screen.getByRole("button", { name: "New occasion" }));

const fill = () => {
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Dad's Birthday" } });
  fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2027-02-20" } });
};

const add = () => fireEvent.click(screen.getByRole("button", { name: "Add occasion" }));

/** The dialog closes once an add has gone through. */
const closed = () => waitFor(() => expect(screen.queryByRole("button", { name: "Add occasion" })).toBeNull());

beforeEach(() => {
  vi.clearAllMocks();
  createGroupDate.mockResolvedValue({ data: { id: "5f3b0d8c-6e2a-4b4f-8c9d-7a8b9c0d1e2f" } });
});

afterEach(cleanup);

describe("NewGroupDateButton, who the date is for", () => {
  it("starts at Everyone in the group, and adds a date left so for everyone, with forIds null", async () => {
    render(<NewGroupDateButton groupId={GROUP_ID} members={MEMBERS} />);
    open();
    expect(screen.getByRole("group", { name: "Who is it for?" })).toBeTruthy();
    expect(radio("Everyone in the group").checked).toBe(true);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    fill();
    add();
    await waitFor(() => expect(createGroupDate).toHaveBeenCalledTimes(1));
    expect(createGroupDate).toHaveBeenCalledWith({
      groupId: GROUP_ID,
      name: "Dad's Birthday",
      occasionDate: "2027-02-20",
      forIds: null,
    });
    await closed();
  });

  it("lists the members it is given under Chosen people, in their order", () => {
    render(<NewGroupDateButton groupId={GROUP_ID} members={MEMBERS} />);
    open();
    fireEvent.click(radio("Chosen people"));
    expect((screen.getAllByRole("checkbox") as HTMLInputElement[]).map((b) => b.labels?.[0]?.textContent)).toEqual([
      "Dad",
      "Mom",
      "Gran",
    ]);
  });

  it("adds a date for the people ticked", async () => {
    render(<NewGroupDateButton groupId={GROUP_ID} members={MEMBERS} />);
    open();
    fill();
    fireEvent.click(radio("Chosen people"));
    fireEvent.click(box("Dad"));
    add();
    await waitFor(() => expect(createGroupDate).toHaveBeenCalledTimes(1));
    expect(createGroupDate.mock.calls[0][0].forIds).toEqual([DAD]);
    await closed();
  });

  it("refuses Chosen people with nobody ticked, calling nothing", async () => {
    render(<NewGroupDateButton groupId={GROUP_ID} members={MEMBERS} />);
    open();
    fill();
    fireEvent.click(radio("Chosen people"));
    add();
    expect(await screen.findByText("Choose who it's for.")).toBeTruthy();
    expect(createGroupDate).not.toHaveBeenCalled();
  });

  it("starts at everyone again when opened after an add for chosen people", async () => {
    render(<NewGroupDateButton groupId={GROUP_ID} members={MEMBERS} />);
    open();
    fill();
    fireEvent.click(radio("Chosen people"));
    fireEvent.click(box("Dad"));
    add();
    await closed();
    open();
    expect(radio("Everyone in the group").checked).toBe(true);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("turns the choice off while the add is in flight", async () => {
    let finish: (value: unknown) => void = () => undefined;
    createGroupDate.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<NewGroupDateButton groupId={GROUP_ID} members={MEMBERS} />);
    open();
    fill();
    add();
    await waitFor(() => expect(createGroupDate).toHaveBeenCalledTimes(1));
    expect(screen.getAllByRole("radio").every((c) => c.matches(":disabled"))).toBe(true);
    await act(async () => finish({ data: { id: "5f3b0d8c-6e2a-4b4f-8c9d-7a8b9c0d1e2f" } }));
    await closed();
  });
});
