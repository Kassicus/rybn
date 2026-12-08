import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * ensureProfile() is asked several times while one page is drawn: by the
 * dashboard layout, and by every reader that needs the row. Within one
 * render it looks the row up once.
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

const auth = vi.fn();
const currentUser = vi.fn();
vi.mock("@clerk/nextjs/server", () => ({
  auth: () => auth(),
  currentUser: () => currentUser(),
}));

/** Every table the admin client was asked about, in order. */
let lookups: string[];
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from(table: string) {
      lookups.push(table);
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => ({ data: { id: "user_123" }, error: null }),
      };
      return chain;
    },
  }),
}));

const { ensureProfile } = await import("./ensure-profile");

beforeEach(() => {
  lookups = [];
  auth.mockResolvedValue({ userId: "user_123" });
});

describe("ensureProfile", () => {
  it("looks the row up once, however many times one render asks", async () => {
    const answers = await Promise.all([ensureProfile(), ensureProfile()]);
    const later = await ensureProfile();

    expect(answers).toEqual(["user_123", "user_123"]);
    expect(later).toBe("user_123");
    expect(lookups).toEqual(["user_profiles"]);
    // The person's details are asked of Clerk only to make a row that is missing.
    expect(currentUser).not.toHaveBeenCalled();
  });
});
