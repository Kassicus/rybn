// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import type { OccasionPerson, UpcomingOccasion } from "@/lib/occasions/display";

/**
 * A row for a group's date for chosen people says who it is for after the date and day, and its edit dialog opens
 * with the date's own people ticked from the members the page hands over. These render the real list and dialog, and
 * mock the actions, the router and the link.
 */

vi.mock("@/lib/actions/occasions", () => ({
  updateGroupDate: vi.fn(),
  deleteGroupDate: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

const { UpcomingOccasions } = await import("./UpcomingOccasions");

afterEach(cleanup);

const dad: OccasionPerson = { id: "user_2dadABC", username: "luis", displayName: "Dad" };
const mom: OccasionPerson = { id: "user_2momABC", username: "maria", displayName: "Mom" };
const gran: OccasionPerson = { id: "user_2grnABC", username: "gran", displayName: "Gran" };
const MEMBERS = [dad, mom, gran].map((p) => ({ id: p.id, name: p.displayName as string }));

const groupDate = (
  occasionId: string,
  name: string,
  occasionDate: string,
  forPeople: OccasionPerson[] | null
): UpcomingOccasion => ({
  occasionId,
  kind: "group_date",
  name,
  occasionDate,
  celebrantId: null,
  celebrantUsername: null,
  celebrantDisplayName: null,
  groupId: "7d1e5b3c-9a2f-4c6d-8e0b-1f2a3b4c5d6e",
  groupName: "Rivera Family",
  partnerId: null,
  partnerUsername: null,
  partnerDisplayName: null,
  forPeople,
});

const birthday: UpcomingOccasion = {
  occasionId: null,
  kind: "birthday",
  name: null,
  occasionDate: "2027-01-09",
  celebrantId: mom.id,
  celebrantUsername: "maria",
  celebrantDisplayName: "Mom",
  groupId: null,
  groupName: null,
  partnerId: null,
  partnerUsername: null,
  partnerDisplayName: null,
  forPeople: null,
};

const forDad = groupDate("5f3b0d8c-6e2a-4b4f-8c9d-7a8b9c0d1e2f", "Dad's Birthday", "2027-02-20", [dad]);
const forEveryone = groupDate("1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", "Christmas 2026", "2026-12-25", null);
const forNobodyLeft = groupDate("2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a", "Gran's 80th", "2027-03-01", []);

/** The line under a row's title: the date, the day, then the rest. */
const lineOf = (title: string) => screen.getByText(title).nextElementSibling?.textContent;

const radio = (name: string) => screen.getByRole("radio", { name }) as HTMLInputElement;
const ticked = () =>
  (screen.getAllByRole("checkbox") as HTMLInputElement[]).filter((b) => b.checked).map((b) => b.labels?.[0]?.textContent);

describe("UpcomingOccasions, who a date is for", () => {
  it("says who a date for chosen people is for, after the date and day, joined as the other pieces are", () => {
    render(<UpcomingOccasions occasions={[forDad]} viewerId={mom.id} />);
    expect(lineOf("Dad's Birthday")).toMatch(/^February 20th · \S.* · For Dad · Rivera Family$/);
  });

  it("says For you to the person it is for", () => {
    render(<UpcomingOccasions occasions={[forDad]} viewerId={dad.id} />);
    expect(lineOf("Dad's Birthday")).toMatch(/^February 20th · \S.* · For you · Rivera Family$/);
  });

  it("says nothing about who for a date for everyone, one whose people have all gone, or a birthday", () => {
    render(<UpcomingOccasions occasions={[forEveryone, forNobodyLeft, birthday]} viewerId={dad.id} />);
    expect(lineOf("Christmas 2026")).toMatch(/^December 25th · \S.* · Rivera Family$/);
    expect(lineOf("Gran's 80th")).toMatch(/^March 1st · \S.* · Rivera Family$/);
    expect(lineOf("Mom's Birthday")).toMatch(/^January 9th · \S+( \S+)*$/);
    for (const title of ["Christmas 2026", "Gran's 80th", "Mom's Birthday"]) {
      expect(lineOf(title)).not.toMatch(/For /);
    }
  });

  it("opens the edit dialog of a date for Dad with Dad ticked, from the members handed over", () => {
    render(<UpcomingOccasions occasions={[forDad]} viewerId={mom.id} manageGroupDates members={MEMBERS} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Dad's Birthday" }));
    expect(radio("Chosen people").checked).toBe(true);
    expect((screen.getAllByRole("checkbox") as HTMLInputElement[]).map((b) => b.labels?.[0]?.textContent)).toEqual([
      "Dad",
      "Mom",
      "Gran",
    ]);
    expect(ticked()).toEqual(["Dad"]);
  });

  it("opens the edit dialog of a date for everyone with Everyone in the group chosen", () => {
    render(<UpcomingOccasions occasions={[forEveryone]} viewerId={mom.id} manageGroupDates members={MEMBERS} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Christmas 2026" }));
    expect(radio("Everyone in the group").checked).toBe(true);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("opens the edit dialog of a date whose people have all gone with Chosen people chosen and nobody ticked", () => {
    render(<UpcomingOccasions occasions={[forNobodyLeft]} viewerId={mom.id} manageGroupDates members={MEMBERS} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Gran's 80th" }));
    expect(radio("Chosen people").checked).toBe(true);
    expect(ticked()).toEqual([]);
  });
});
