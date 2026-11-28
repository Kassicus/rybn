// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

/**
 * Somebody else's wishlist leads on to their profile, where their sizes and preferences are, as their profile leads
 * here. These render the real page with an empty list, and mock the reads, the signed-in user, the router, the link and
 * the list itself.
 */

const SAM = "user_2samABC";
const NICO = "user_2nicoABC";

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => {
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.single = async () => ({
        data: { id: NICO, username: "nico", display_name: "Nico", avatar_url: null },
      });
      return chain;
    },
  }),
}));
vi.mock("@/lib/auth/require-auth", () => ({ getUserId: async () => SAM }));
vi.mock("@/lib/actions/wishlist", () => ({ getUserWishlist: async () => ({ data: [], currentUserId: SAM }) }));
vi.mock("@/lib/actions/claims", () => ({ getActiveClaims: async () => ({ data: {} }) }));
vi.mock("@/lib/actions/profile", () => ({
  getSharedGroups: async () => ({ data: [{ id: "7d1e5b3c-9a2f-4c6d-8e0b-1f2a3b4c5d6e", name: "Rivera Family" }] }),
}));
vi.mock("@/lib/actions/occasions", () => ({ getUpcomingOccasions: async () => ({ data: [] }) }));
vi.mock("@/lib/actions/item-occasions", () => ({ getTagsForItems: async () => ({ data: {} }) }));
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
vi.mock("@/components/wishlist/SortableWishlistItems", () => ({ SortableWishlistItems: () => null }));

const { default: UserWishlistPage } = await import("./page");

afterEach(cleanup);

describe("somebody else's wishlist", () => {
  it("links to that person's profile", async () => {
    render(await UserWishlistPage({ params: Promise.resolve({ userId: NICO }) }));
    expect(screen.getByRole("link", { name: "Profile" }).getAttribute("href")).toBe(`/profile/${NICO}`);
  });
});
