// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import type { SearchResult } from "@/lib/search/searchEngine";

/**
 * One row of the search results. A person's row leads two places: the row itself to their wishlist, and a Profile link
 * beside it to their profile. Every other kind of row is one link. Choosing either link of a row tells the results to
 * close. These render the real row and mock the link.
 */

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
vi.mock("@/lib/search/searchEngine", () => ({}));

const { SearchResultItem } = await import("./SearchResultItem");

const NICO: SearchResult = {
  id: "user_2nicoABC",
  type: "person",
  title: "Nico",
  description: "@nico",
  metadata: { avatar_url: null, shared_groups: 1, profile_url: "/profile/user_2nicoABC" },
  url: "/wishlist/user/user_2nicoABC",
};

const FAM: SearchResult = {
  id: "7d1e5b3c-9a2f-4c6d-8e0b-1f2a3b4c5d6e",
  type: "group",
  title: "Rivera Family",
  description: null,
  metadata: { type: "family" },
  url: "/groups/7d1e5b3c-9a2f-4c6d-8e0b-1f2a3b4c5d6e",
};

const links = () => screen.getAllByRole("link").map((link) => link.getAttribute("href"));

afterEach(cleanup);

describe("SearchResultItem", () => {
  it("leads a person's row to their wishlist, with their profile beside it", () => {
    render(<SearchResultItem result={NICO} />);
    expect(screen.getByRole("link", { name: "Nico's wishlist" }).getAttribute("href")).toBe(
      "/wishlist/user/user_2nicoABC",
    );
    expect(screen.getByRole("link", { name: "Nico's profile" }).getAttribute("href")).toBe("/profile/user_2nicoABC");
  });

  it("says which link is which on a person's row", () => {
    render(<SearchResultItem result={NICO} />);
    expect(screen.getByRole("link", { name: "Nico's wishlist" }).textContent).toContain("Wishlist");
    expect(screen.getByRole("link", { name: "Nico's profile" }).textContent).toBe("Profile");
  });

  it.each([
    ["the wishlist", "Nico's wishlist"],
    ["the profile", "Nico's profile"],
  ])("tells the results to close when %s is chosen", (_which, name) => {
    const onClick = vi.fn();
    render(<SearchResultItem result={NICO} onClick={onClick} />);
    fireEvent.click(screen.getByRole("link", { name }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("gives a person with no profile address one link, to where the result leads", () => {
    render(<SearchResultItem result={{ ...NICO, metadata: { shared_groups: 1 } }} />);
    expect(links()).toEqual(["/wishlist/user/user_2nicoABC"]);
  });

  it("keeps a row of any other kind one link", () => {
    render(<SearchResultItem result={FAM} />);
    expect(links()).toEqual(["/groups/7d1e5b3c-9a2f-4c6d-8e0b-1f2a3b4c5d6e"]);
  });
});
