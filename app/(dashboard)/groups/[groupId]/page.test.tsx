// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import type { UpcomingOccasion } from "@/lib/occasions/display";

/**
 * The group's page hands both date dialogs every member of the group, the viewer included, in the order its members
 * list shows them, each named as a date's people are named (personName). These render the real page and dialogs, and
 * mock the reads, the signed-in user, the router, the link and the invite controls.
 */

const GROUP_ID = "7d1e5b3c-9a2f-4c6d-8e0b-1f2a3b4c5d6e";
const SAM = "user_2samABC";
const DAD = "user_2dadABC";
const MOM = "user_2momABC";
const GONE = "user_2gonABC";

const getGroupById = vi.fn();
const getUpcomingOccasions = vi.fn();
vi.mock("@/lib/actions/groups", () => ({ getGroupById: (id: string) => getGroupById(id) }));
vi.mock("@/lib/actions/occasions", () => ({
  getUpcomingOccasions: (days: number) => getUpcomingOccasions(days),
  createGroupDate: vi.fn(),
  updateGroupDate: vi.fn(),
  deleteGroupDate: vi.fn(),
}));
vi.mock("@/lib/auth/require-auth", () => ({ getUserId: async () => SAM }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound");
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/components/layout/BreadcrumbSetter", () => ({ BreadcrumbSetter: () => null }));
vi.mock("@/components/groups/InviteMembersButton", () => ({ InviteMembersButton: () => null }));
vi.mock("@/components/groups/CopyInviteCode", () => ({ CopyInviteCode: () => null }));

const { default: GroupDetailPage } = await import("./page");

const member = (id: string, user_id: string, role: string, profile: { username: string | null; display_name: string | null } | null) => ({
  id,
  user_id,
  role,
  joined_at: "2026-09-01T12:00:00Z",
  user_profiles: profile && { id: user_id, avatar_url: null, ...profile },
});

const GROUP = {
  id: GROUP_ID,
  name: "Rivera Family",
  description: null,
  type: "family",
  invite_code: "RIVERA",
  group_members: [
    member("m1", SAM, "member", { username: "sam", display_name: "Sam" }),
    member("m2", DAD, "owner", { username: "luis", display_name: "Dad" }),
    member("m3", MOM, "admin", { username: "maria", display_name: " " }),
    member("m4", GONE, "member", null),
  ],
};

const dadsBirthday: UpcomingOccasion = {
  occasionId: "5f3b0d8c-6e2a-4b4f-8c9d-7a8b9c0d1e2f",
  kind: "group_date",
  name: "Dad's Birthday",
  occasionDate: "2027-02-20",
  celebrantId: null,
  celebrantUsername: null,
  celebrantDisplayName: null,
  groupId: GROUP_ID,
  groupName: "Rivera Family",
  partnerId: null,
  partnerUsername: null,
  partnerDisplayName: null,
  forPeople: [{ id: DAD, username: "luis", displayName: "Dad" }],
};

const showPage = async () => render(await GroupDetailPage({ params: Promise.resolve({ groupId: GROUP_ID }) }));

const listed = () =>
  (screen.getAllByRole("checkbox") as HTMLInputElement[]).map((b) => b.labels?.[0]?.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  getGroupById.mockResolvedValue({ data: GROUP });
  getUpcomingOccasions.mockResolvedValue({ data: [dadsBirthday] });
});

afterEach(cleanup);

describe("the group's page, who a date is for", () => {
  it("hands New occasion every member, the viewer included, in the members list's order and by personName", async () => {
    await showPage();
    fireEvent.click(screen.getByRole("button", { name: "New occasion" }));
    fireEvent.click(screen.getByRole("radio", { name: "Chosen people" }));
    expect(listed()).toEqual(["Sam", "Dad", "maria", "Someone"]);
  });

  it("hands the edit dialog the same members, with the date's own people ticked", async () => {
    await showPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit Dad's Birthday" }));
    expect((screen.getByRole("radio", { name: "Chosen people" }) as HTMLInputElement).checked).toBe(true);
    expect(listed()).toEqual(["Sam", "Dad", "maria", "Someone"]);
    expect((screen.getByRole("checkbox", { name: "Dad" }) as HTMLInputElement).checked).toBe(true);
  });

  it("says who the date is for on its row", async () => {
    await showPage();
    expect(screen.getByText("Dad's Birthday").nextElementSibling?.textContent).toMatch(/ · For Dad · Rivera Family$/);
  });
});

const birthdayOf = (celebrantId: string, username: string, displayName: string, occasionDate: string): UpcomingOccasion => ({
  occasionId: null,
  kind: "birthday",
  name: null,
  occasionDate,
  celebrantId,
  celebrantUsername: username,
  celebrantDisplayName: displayName,
  groupId: null,
  groupName: null,
  partnerId: null,
  partnerUsername: null,
  partnerDisplayName: null,
  forPeople: null,
});

const groupDate = (occasionId: string, name: string, occasionDate: string): UpcomingOccasion => ({
  ...dadsBirthday,
  occasionId,
  name,
  occasionDate,
  forPeople: null,
});

describe("the group's page, every date on its calendar", () => {
  it("lists every upcoming occasion of the group, more than five, so the last, a group date, can still be edited", async () => {
    // Seven, in date order: two members' birthdays and five of the group's dates. The website offers the pencil on
    // every group date and the save decides who may change it.
    getUpcomingOccasions.mockResolvedValue({
      data: [
        birthdayOf(SAM, "sam", "Sam", "2026-12-05"),
        groupDate("0a1b2c3d-1111-4a4a-8b8b-000000000001", "Christmas", "2026-12-25"),
        dadsBirthday,
        birthdayOf(MOM, "maria", " ", "2027-03-10"),
        groupDate("0a1b2c3d-1111-4a4a-8b8b-000000000002", "Family Reunion", "2027-04-12"),
        groupDate("0a1b2c3d-1111-4a4a-8b8b-000000000003", "Spring Picnic", "2027-05-02"),
        groupDate("0a1b2c3d-1111-4a4a-8b8b-000000000004", "Sam's Recital", "2027-06-14"),
      ],
    });
    await showPage();
    const rows = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(rows).toHaveLength(7);
    fireEvent.click(within(rows[6]).getByRole("button", { name: "Edit Sam's Recital" }));
    expect((screen.getByRole("textbox", { name: "Name" }) as HTMLInputElement).value).toBe("Sam's Recital");
  });
});

describe("the group's page, what it reads and when", () => {
  it("asks for the group and the year's occasions together, not one after the other", async () => {
    // The group's answer is held back: the occasions have been asked for without waiting for it.
    let answerGroup!: (value: { data: typeof GROUP }) => void;
    getGroupById.mockReturnValue(
      new Promise<{ data: typeof GROUP }>((resolve) => {
        answerGroup = resolve;
      }),
    );
    getUpcomingOccasions.mockResolvedValue({ data: [dadsBirthday] });

    const pending = GroupDetailPage({ params: Promise.resolve({ groupId: GROUP_ID }) });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(getGroupById.mock.calls).toEqual([[GROUP_ID]]);
    expect(getUpcomingOccasions.mock.calls).toEqual([[365]]);

    answerGroup({ data: GROUP });
    render(await pending);
    expect(screen.getByText("Rivera Family")).toBeTruthy();
  });

  it("is not found for a group the viewer is not in, whatever occasions the viewer has", async () => {
    getGroupById.mockResolvedValue({ error: "You are not a member of this group" });
    getUpcomingOccasions.mockResolvedValue({ data: [dadsBirthday] });

    await expect(GroupDetailPage({ params: Promise.resolve({ groupId: GROUP_ID }) })).rejects.toThrow("notFound");
  });
});
