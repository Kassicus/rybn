// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

/**
 * Somebody else's profile leads on to their wishlist. It used to lead nowhere, so a search that landed here left the
 * wishlist four steps away. The viewer's own profile is another page and offers no such link. These render the real
 * page and header, and mock the reads, the signed-in user, the router and the link.
 */

const SAM = "user_2samABC";
const NICO = "user_2nicoABC";

const getUserProfile = vi.fn();
vi.mock("@/lib/actions/profile", () => ({
  getUserProfile: (id: string) => getUserProfile(id),
  getSharedGroups: async () => ({ data: [{ id: "7d1e5b3c-9a2f-4c6d-8e0b-1f2a3b4c5d6e", name: "Rivera Family" }] }),
}));
vi.mock("@/lib/auth/require-auth", () => ({ getUserId: async () => SAM }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound");
  },
  redirect: () => {
    throw new Error("redirect");
  },
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/components/layout/BreadcrumbSetter", () => ({ BreadcrumbSetter: () => null }));

const { default: UserProfilePage } = await import("./page");
const { ProfileHeader } = await import("@/components/profile/ProfileHeader");

beforeEach(() => {
  vi.clearAllMocks();
  getUserProfile.mockResolvedValue({
    data: { username: "nico", display_name: "Nico", avatar_url: null, bio: null, profile_info: [] },
  });
});

afterEach(cleanup);

describe("somebody else's profile", () => {
  it("links to that person's wishlist", async () => {
    render(await UserProfilePage({ params: Promise.resolve({ userId: NICO }) }));
    expect(screen.getByRole("link", { name: "Wishlist" }).getAttribute("href")).toBe(`/wishlist/user/${NICO}`);
  });
});

describe("ProfileHeader", () => {
  it("offers no wishlist link on the viewer's own profile", () => {
    render(<ProfileHeader profile={{ username: "sam", display_name: "Sam" }} isOwnProfile={true} />);
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/profile/edit"]);
  });
});
