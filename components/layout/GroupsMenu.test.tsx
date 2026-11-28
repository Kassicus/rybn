// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * The Groups entry of the top bar. It lists the groups the viewer is in, which the layout hands it, and shows a
 * group's people only once that group is opened, by asking getGroupById -- the action the group's own page uses,
 * which answers only for a member. Each person leads to their wishlist, with their profile beside it. These render
 * the real menu with a real query client, and mock that action and the link.
 */

const getGroupById = vi.fn();
vi.mock("@/lib/actions/groups", () => ({ getGroupById: (id: string) => getGroupById(id) }));
// A plain anchor that stays on the page: jsdom cannot follow a link, and says so loudly when one is pressed.
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onClick,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    onClick?: (event: React.MouseEvent) => void;
  }) => (
    <a
      href={href}
      onClick={(event) => {
        onClick?.(event);
        event.preventDefault();
      }}
      {...rest}
    >
      {children}
    </a>
  ),
}));

const { GroupsMenu } = await import("./GroupsMenu");

const FAM = "7d1e5b3c-9a2f-4c6d-8e0b-1f2a3b4c5d6e";
const COLLEGE = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const SAM = "user_2samABC";
const NICO = "user_2nicoABC";
const MOM = "user_2momABC";
const GONE = "user_2gonABC";

const TWO_GROUPS = [
  { id: FAM, name: "Rivera Family", type: "family" },
  { id: COLLEGE, name: "College friends", type: "friends" },
];

const member = (
  user_id: string,
  profile: { username: string | null; display_name: string | null } | null,
) => ({
  id: `m-${user_id}`,
  user_id,
  role: "member",
  joined_at: "2026-09-01T12:00:00Z",
  user_profiles: profile && { id: user_id, avatar_url: null, ...profile },
});

const famWith = (...members: ReturnType<typeof member>[]) => ({
  data: { id: FAM, name: "Rivera Family", type: "family", group_members: members },
});

const show = (groups = TWO_GROUPS) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <GroupsMenu groups={groups} viewerId={SAM} current={false} />
      <p>the page</p>
    </QueryClientProvider>,
  );

const trigger = () => screen.getByRole("button", { name: "Groups" });
const openMenu = () => fireEvent.click(trigger());
const openGroup = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const hrefOf = (name: string) => screen.getByRole("link", { name }).getAttribute("href");

beforeEach(() => {
  vi.clearAllMocks();
  getGroupById.mockResolvedValue(
    famWith(
      member(SAM, { username: "sam", display_name: "Sam" }),
      member(NICO, { username: "nico", display_name: "Nico" }),
      member(MOM, { username: "maria", display_name: " " }),
      member(GONE, null),
    ),
  );
});

afterEach(cleanup);

describe("GroupsMenu", () => {
  it("stays shut until Groups is pressed, then lists the viewer's groups in the order given", () => {
    show();
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "Rivera Family" })).toBeNull();

    openMenu();

    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    const panel = screen.getByRole("region", { name: "Your groups" });
    expect(
      within(panel)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Rivera Family", "College friends"]);
  });

  it("links to the list of all groups and to making a new one", () => {
    show();
    openMenu();
    expect(hrefOf("All groups")).toBe("/groups");
    expect(hrefOf("New group")).toBe("/groups/create");
  });

  it("asks about no group until one is opened", () => {
    show();
    openMenu();
    expect(getGroupById).not.toHaveBeenCalled();
  });

  it("shows an opened group's other members, each leading to their wishlist and their profile", async () => {
    show();
    openMenu();
    openGroup("Rivera Family");

    await waitFor(() => expect(hrefOf("Nico's wishlist")).toBe(`/wishlist/user/${NICO}`));
    expect(hrefOf("Nico's profile")).toBe(`/profile/${NICO}`);
    expect(getGroupById).toHaveBeenCalledTimes(1);
    expect(getGroupById).toHaveBeenCalledWith(FAM);
  });

  it("leaves the viewer out of their own group's people", async () => {
    show();
    openMenu();
    openGroup("Rivera Family");

    await screen.findByRole("link", { name: "Nico's wishlist" });
    expect(screen.queryByRole("link", { name: "Sam's wishlist" })).toBeNull();
  });

  it("names a member by username when the display name is blank, and as Someone when the profile is gone", async () => {
    show();
    openMenu();
    openGroup("Rivera Family");

    await waitFor(() => expect(hrefOf("maria's wishlist")).toBe(`/wishlist/user/${MOM}`));
    expect(hrefOf("Someone's wishlist")).toBe(`/wishlist/user/${GONE}`);
  });

  it("links an opened group to its own page", async () => {
    show();
    openMenu();
    openGroup("Rivera Family");
    expect(hrefOf("Open group page")).toBe(`/groups/${FAM}`);
  });

  it("shuts a group's people again when the group is pressed a second time", async () => {
    show();
    openMenu();
    openGroup("Rivera Family");
    await screen.findByRole("link", { name: "Nico's wishlist" });

    openGroup("Rivera Family");

    expect(screen.queryByRole("link", { name: "Nico's wishlist" })).toBeNull();
  });

  it("shows the people of the only group as soon as the menu opens", async () => {
    show([TWO_GROUPS[0]]);
    openMenu();
    await waitFor(() => expect(hrefOf("Nico's wishlist")).toBe(`/wishlist/user/${NICO}`));
  });

  it("says so when the viewer is the only one in the group", async () => {
    getGroupById.mockResolvedValue(famWith(member(SAM, { username: "sam", display_name: "Sam" })));
    show();
    openMenu();
    openGroup("Rivera Family");
    expect(await screen.findByText("No one else is in this group yet.")).toBeTruthy();
  });

  it("says the people could not be loaded when the action answers an error, and lists nobody", async () => {
    getGroupById.mockResolvedValue({ error: "You are not a member of this group" });
    show();
    openMenu();
    openGroup("Rivera Family");
    expect(await screen.findByText("This group's people could not be loaded.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /wishlist$/ })).toBeNull();
  });

  it("offers a first group to someone who is in none", () => {
    show([]);
    openMenu();
    expect(screen.getByText("You are not in a group yet.")).toBeTruthy();
    expect(hrefOf("New group")).toBe("/groups/create");
  });

  it("shuts on Escape", () => {
    show();
    openMenu();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Your groups" })).toBeNull();
  });

  it("shuts when the page outside it is pressed", () => {
    show();
    openMenu();
    fireEvent.mouseDown(screen.getByText("the page"));
    expect(screen.queryByRole("region", { name: "Your groups" })).toBeNull();
  });

  it("shuts once a link in it is chosen", async () => {
    show();
    openMenu();
    openGroup("Rivera Family");
    fireEvent.click(await screen.findByRole("link", { name: "Nico's wishlist" }));
    expect(screen.queryByRole("region", { name: "Your groups" })).toBeNull();
  });
});
