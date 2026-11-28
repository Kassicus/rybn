import { describe, it, expect } from "vitest";
import { isCurrent, navGroups } from "./navLinks";

/**
 * The top bar marks the link of the page that is open. A link's page is its own address and everything under it, with
 * one exception: somebody else's wishlist lives under /wishlist/user and is not "My Wishlist".
 */
describe("isCurrent", () => {
  it.each([
    ["/wishlist", "/wishlist", true],
    ["/wishlist/add", "/wishlist", true],
    ["/wishlist/3f0c2a1e-5b7d-4e9a-8c6b-2d1f0e9a8b7c", "/wishlist", true],
    ["/wishlist/user/user_2nicoABC", "/wishlist", false],
    ["/gifts", "/gifts", true],
    ["/gifts/create", "/gifts", true],
    ["/gift-tracker", "/gifts", false],
    ["/gift-tracker/abc/add-gift", "/gift-tracker", true],
    ["/gift-exchange/abc", "/gift-exchange", true],
    ["/gift-exchange", "/gifts", false],
    ["/groups", "/groups", true],
    ["/groups/abc/settings", "/groups", true],
    ["/dashboard", "/groups", false],
    ["/profile/user_2nicoABC", "/wishlist", false],
  ])("on %s, the link to %s is current: %s", (pathname, href, want) => {
    expect(isCurrent(pathname, href)).toBe(want);
  });
});

/**
 * The layout reads the viewer's groups with everything the Groups page needs, the invite code included. The bar is a
 * client component, so what it is handed is written into every signed-in page; it gets a group's id, name and type.
 */
describe("navGroups", () => {
  it("keeps each group's id, name and type, in the order given, and nothing else", () => {
    const groups = [
      {
        id: "7d1e5b3c-9a2f-4c6d-8e0b-1f2a3b4c5d6e",
        name: "Rivera Family",
        description: "Everyone",
        type: "family",
        invite_code: "RIVERA",
        created_at: "2026-01-01T00:00:00Z",
        created_by: "user_2samABC",
        myRole: "owner",
        joinedAt: "2026-01-01T00:00:00Z",
      },
      {
        id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
        name: "College friends",
        description: null,
        type: "friends",
        invite_code: "COLLEGE",
        created_at: "2026-02-01T00:00:00Z",
        created_by: "user_2othABC",
        myRole: "member",
        joinedAt: "2026-02-01T00:00:00Z",
      },
    ];

    expect(navGroups(groups)).toEqual([
      { id: "7d1e5b3c-9a2f-4c6d-8e0b-1f2a3b4c5d6e", name: "Rivera Family", type: "family" },
      { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "College friends", type: "friends" },
    ]);
  });

  it("leaves out a membership whose group did not come back", () => {
    const membershipOnly: { id?: string; myRole: string; joinedAt: string } = {
      myRole: "member",
      joinedAt: "2026-02-01T00:00:00Z",
    };
    expect(navGroups([membershipOnly])).toEqual([]);
  });
});
