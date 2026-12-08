import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * The dashboard layout asks for the signed-in person's groups for the top
 * bar's menu, and the dashboard and the groups page ask for them again while
 * the same page is drawn. Within one render they are read once, and every
 * caller gets the same answer.
 *
 * React's `cache` is what scopes that to a render. The React these tests
 * load has none, so this file stands one in: the first call's answer, every
 * time, which is what React's does for a function of no arguments.
 */

vi.mock("react", () => ({
  cache: <T,>(fn: () => T) => {
    let asked = false;
    let answer: T;
    return () => {
      if (!asked) {
        asked = true;
        answer = fn();
      }
      return answer;
    };
  },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/require-auth", () => ({ getUserId: async () => "user_123" }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));

const MEMBERSHIP = {
  role: "owner",
  joined_at: "2026-11-01T00:00:00Z",
  groups: { id: "g-1", name: "Rivera family", description: null, type: "family", invite_code: "CODE", created_at: "2026-11-01T00:00:00Z", created_by: "user_123" },
};

/** Every table asked of the database, in order. */
let asked: string[];
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from(table: string) {
      asked.push(table);
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: async () => ({ data: [MEMBERSHIP], error: null }),
      };
      return chain;
    },
  }),
}));

const { getMyGroups } = await import("./groups");

beforeEach(() => {
  asked = [];
});

describe("getMyGroups, asked twice while one page is drawn", () => {
  it("reads the groups once and gives both callers the same answer", async () => {
    const [forLayout, forPage] = await Promise.all([getMyGroups(), getMyGroups()]);

    expect(forLayout).toEqual({
      data: [{ ...MEMBERSHIP.groups, myRole: "owner", joinedAt: "2026-11-01T00:00:00Z" }],
    });
    expect(forPage).toBe(forLayout);
    expect(asked).toEqual(["group_members"]);
  });
});
