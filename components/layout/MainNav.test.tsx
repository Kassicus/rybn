// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * The page links of the top bar on wide screens: Groups, which is a menu, then the four pages the dashboard's cards
 * lead to. The link of the page that is open is marked. These render the real nav and mock the address and the link.
 */

const usePathname = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => usePathname() }));
vi.mock("@/lib/actions/groups", () => ({ getGroupById: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { MainNav } = await import("./MainNav");

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MainNav groups={[{ id: "7d1e5b3c-9a2f-4c6d-8e0b-1f2a3b4c5d6e", name: "Rivera Family", type: "family" }]} viewerId="user_2samABC" />
    </QueryClientProvider>,
  );

const nav = () => screen.getByRole("navigation", { name: "Main" });
const currentOnes = () =>
  Array.from(nav().querySelectorAll("[aria-current='page']")).map((el) => el.textContent);

beforeEach(() => {
  usePathname.mockReturnValue("/dashboard");
});

afterEach(cleanup);

describe("MainNav", () => {
  it("holds Groups first, then the four pages in order", () => {
    show();
    expect(nav().querySelector("button")?.textContent).toBe("Groups");
    expect(
      within(nav())
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["My Wishlist", "/wishlist"],
      ["Gift Tracker", "/gift-tracker"],
      ["Group Gifts", "/gifts"],
      ["Exchanges", "/gift-exchange"],
    ]);
  });

  it("marks nothing on the dashboard", () => {
    show();
    expect(currentOnes()).toEqual([]);
  });

  it("marks the link of the page that is open, and only that one", () => {
    usePathname.mockReturnValue("/gift-tracker/abc/add-gift");
    show();
    expect(currentOnes()).toEqual(["Gift Tracker"]);
  });

  it("marks Groups on a group's page", () => {
    usePathname.mockReturnValue("/groups/7d1e5b3c-9a2f-4c6d-8e0b-1f2a3b4c5d6e");
    show();
    expect(currentOnes()).toEqual(["Groups"]);
  });

  it("does not mark My Wishlist on somebody else's wishlist", () => {
    usePathname.mockReturnValue("/wishlist/user/user_2nicoABC");
    show();
    expect(currentOnes()).toEqual([]);
  });
});
