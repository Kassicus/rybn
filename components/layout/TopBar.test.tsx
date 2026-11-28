// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * The top bar of every signed-in page. On wide screens it carries the page links, whose Groups menu lists the groups
 * the layout hands the bar. These render the real bar, links and menu, and mock sign-in, the router, the logo, and the
 * two server actions the bar's children import.
 */

vi.mock("@clerk/nextjs", () => ({ useClerk: () => ({ signOut: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/dashboard",
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/vibe/Logo", () => ({ Logo: () => <span>Rybn</span> }));
vi.mock("@/lib/search/searchEngine", () => ({ searchSite: vi.fn(async () => []) }));
vi.mock("@/lib/actions/groups", () => ({ getGroupById: vi.fn() }));

const { TopBar } = await import("./TopBar");

afterEach(cleanup);

describe("TopBar", () => {
  it("lists the groups it is handed under Groups, among the page links", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TopBar
          user={{ email: "sam@example.com" }}
          profile={{ username: "sam", display_name: "Sam", avatar_url: null }}
          viewerId="user_2samABC"
          groups={[
            { id: "7d1e5b3c-9a2f-4c6d-8e0b-1f2a3b4c5d6e", name: "Rivera Family", type: "family" },
            { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "College friends", type: "friends" },
          ]}
        />
      </QueryClientProvider>,
    );

    const nav = screen.getByRole("navigation", { name: "Main" });
    fireEvent.click(within(nav).getByRole("button", { name: "Groups" }));

    expect(
      within(screen.getByRole("region", { name: "Your groups" }))
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Rivera Family", "College friends"]);
  });
});
