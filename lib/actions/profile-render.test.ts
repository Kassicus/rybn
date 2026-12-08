import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * The dashboard layout and the page under it both ask for the signed-in
 * person's profile while one page is drawn. Within one render it is read
 * once, and both get the same answer.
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
vi.mock("@/lib/auth/ensure-profile", () => ({ ensureProfile: async () => "user_123" }));

const OWN_ROW = { id: "user_123", username: "sam", display_name: "Sam Rivera" };

/** Every table and "rpc:<name>" asked of the database, in order. */
let asked: string[];
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc(name: string) {
      asked.push(`rpc:${name}`);
      return Promise.resolve({ data: [{ email: "sam@example.com", email_preferences: null }], error: null });
    },
    from(table: string) {
      asked.push(table);
      const answer = table === "user_profiles" ? { data: OWN_ROW, error: null } : { data: [], error: null };
      const chain = {
        select: () => chain,
        eq: () => chain,
        single: async () => answer,
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(answer).then(resolve),
      };
      return chain;
    },
  }),
}));

const { getMyProfile } = await import("./profile");

beforeEach(() => {
  asked = [];
});

describe("getMyProfile, asked twice while one page is drawn", () => {
  it("reads the profile once and gives both callers the same answer", async () => {
    const [forLayout, forPage] = await Promise.all([getMyProfile(), getMyProfile()]);

    expect(forLayout).toEqual({ data: { ...OWN_ROW, email: "sam@example.com", profile_info: [] } });
    expect(forPage).toBe(forLayout);
    expect(asked).toEqual(["user_profiles", "rpc:own_contact", "profile_info"]);
  });
});
