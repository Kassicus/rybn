import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * A person found by search leads to their wishlist, which is what a search for a person is nearly always after, and
 * carries the address of their profile beside it. Only someone the viewer shares a group with is a result at all.
 *
 * Mocked as searchEngine.test.ts mocks: getUserId and the server client. Here the profiles table answers one person
 * and every other table answers no rows; `sharedGroups` is what get_shared_groups answers for that person.
 */

const getUserId = vi.fn();
vi.mock("@/lib/auth/require-auth", () => ({ getUserId: () => getUserId() }));

const NICO = { id: "user_2nicoABC", username: "nico", display_name: "Nico", avatar_url: null };
let sharedGroups: { group_id: string }[] = [];

function createSupabaseMock() {
  return {
    rpc: vi.fn(async () => ({ data: sharedGroups, error: null })),
    from(table: string) {
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq", "neq", "gte", "lte", "or", "ilike"]) {
        chain[method] = () => chain;
      }
      chain.then = (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: table === "user_profiles" ? [NICO] : [], error: null }).then(resolve);
      return chain;
    },
  };
}

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => createSupabaseMock() }));

const { searchSite } = await import("./searchEngine");

beforeEach(() => {
  vi.clearAllMocks();
  getUserId.mockResolvedValue("user_2samABC");
  sharedGroups = [{ group_id: "7d1e5b3c-9a2f-4c6d-8e0b-1f2a3b4c5d6e" }];
});

describe("searchSite, a person", () => {
  it("leads to the person's wishlist", async () => {
    const [person] = await searchSite("Nico");
    expect(person.type).toBe("person");
    expect(person.url).toBe("/wishlist/user/user_2nicoABC");
  });

  it("carries the address of the person's profile beside it", async () => {
    const [person] = await searchSite("Nico");
    expect(person.metadata?.profile_url).toBe("/profile/user_2nicoABC");
  });

  it("finds nobody the viewer shares no group with", async () => {
    sharedGroups = [];
    expect(await searchSite("Nico")).toEqual([]);
  });
});
