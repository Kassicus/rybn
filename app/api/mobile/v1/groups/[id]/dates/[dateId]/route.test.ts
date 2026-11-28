import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fixture } from "@/lib/mobile/test-fixtures";
import type { GroupMocks } from "@/lib/mobile/test-groups";

const holder = vi.hoisted(() => ({ current: undefined as unknown as GroupMocks }));

vi.mock("@/lib/auth/ensure-profile", () => ({ ensureProfile: async () => "user_2abcDEF" }));
vi.mock("@/lib/actions/occasions", () => ({
  createGroupDate: (...a: unknown[]) => holder.current.createGroupDate(...a),
  updateGroupDate: (...a: unknown[]) => holder.current.updateGroupDate(...a),
  deleteGroupDate: (...a: unknown[]) => holder.current.deleteGroupDate(...a),
}));
vi.mock("@/lib/mobile/group-reads", () => ({
  groupSummary: (...a: unknown[]) => holder.current.groupSummary(...a),
  callerRole: (...a: unknown[]) => holder.current.callerRole(...a),
  inviteCodeOf: (...a: unknown[]) => holder.current.inviteCodeOf(...a),
  groupNameOf: (...a: unknown[]) => holder.current.groupNameOf(...a),
  groupDateRow: (...a: unknown[]) => holder.current.groupDateRow(...a),
}));

const { PUT, DELETE } = await import("./route");
const { bearer } = await import("@/lib/mobile/test-shopping-mocks");
const { ELSEWHERE, ELSEWHERE_DATE, GRAN_80TH, groupMocks } = await import("@/lib/mobile/test-groups");
const { IDS } = await import("@/lib/mobile/test-shopping");

/** A date that is not there. */
const GONE = "8b7a6c5d-4e3f-4a2b-9c1d-0e9f8a7b6c5d";

const url = (id: string, dateId: string) => `http://localhost/api/mobile/v1/groups/${id}/dates/${dateId}`;
const SAVE = { name: "Gran's 80th birthday", date: "2027-03-15" };
const put = (body: unknown, id: string = IDS.rivera, dateId: string = GRAN_80TH) =>
  bearer(url(id, dateId), { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const del = (id: string = IDS.rivera, dateId: string = GRAN_80TH) => bearer(url(id, dateId), { method: "DELETE" });
const ctx = (id: string = IDS.rivera, dateId: string = GRAN_80TH) => ({ params: Promise.resolve({ id, dateId }) });

beforeEach(() => {
  holder.current = groupMocks();
  vi.stubEnv("MOBILE_MIN_BUILD", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("PUT /api/mobile/v1/groups/[id]/dates/[dateId]", () => {
  it("answers 401 without a bearer, writing nothing", async () => {
    const res = await PUT(new Request(url(IDS.rivera, GRAN_80TH),
      { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(SAVE) }), ctx());
    expect(res.status).toBe(401);
    expect(holder.current.groupDateRow).not.toHaveBeenCalled();
    expect(holder.current.updateGroupDate).not.toHaveBeenCalled();
  });

  it("saves a new name and date and answers the occasion", async () => {
    const [group, date] = [IDS.rivera.toUpperCase(), GRAN_80TH.toUpperCase()];
    const res = await PUT(put({ ...SAVE, groupId: IDS.bookClub, createdBy: "user_2momABC" }, group, date), ctx(group, date));
    expect([res.status, res.headers.get("cache-control")]).toEqual([200, "no-store"]);
    const { occasion } = fixture("group-date");
    expect(await res.json()).toEqual({ occasion: { ...occasion, title: "Gran's 80th birthday", date: "2027-03-15" } });
    expect(holder.current.updateGroupDate.mock.calls)
      .toEqual([[GRAN_80TH, { name: "Gran's 80th birthday", occasionDate: "2027-03-15" }]]);
    expect(holder.current.groupDateRow.mock.calls).toEqual([[GRAN_80TH]]);
  });

  it("saves a body with no `for` (builds 7 and 8) with no forIds at all, so who the date is for stays as it was", async () => {
    expect((await PUT(put(fixture("group-date-request")), ctx())).status).toBe(200);
    const [, input] = holder.current.updateGroupDate.mock.calls[0];
    expect(input).toStrictEqual({ name: "Gran's 80th", occasionDate: "2027-03-14" });
    expect("forIds" in input).toBe(false);
  });

  it("saves `for: null` as null: the date becomes one for everyone", async () => {
    expect((await PUT(put({ ...SAVE, for: null }), ctx())).status).toBe(200);
    const [, input] = holder.current.updateGroupDate.mock.calls[0];
    expect(input).toStrictEqual({ name: SAVE.name, occasionDate: SAVE.date, forIds: null });
  });

  it("saves a list of ids as the people the date is for, a repeated id once and the sender's own id kept", async () => {
    const res = await PUT(put({ ...SAVE, for: ["user_2dadABC", "user_2abcDEF", "user_2dadABC"] }), ctx());
    expect(res.status).toBe(200);
    expect(holder.current.updateGroupDate.mock.calls[0][1].forIds).toEqual(["user_2dadABC", "user_2abcDEF"]);
    // The answer is the bare occasion, with no `for` in it
    expect(Object.keys((await res.json()).occasion)).not.toContain("for");
  });

  it.each([
    [[], "Choose who it's for."],
    [7, "Choose who it's for."],
    [["user_2dadABC", 7], "Choose who it's for."],
    [Array.from({ length: 501 }, (_, i) => `user_${i}`), "Choose people who are in this group."],
    [Array.from({ length: 501 }, () => "user_2dadABC"), "Choose people who are in this group."],
  ])("refuses `for` %j with 422 and writes nothing", async (value, message) => {
    const res = await PUT(put({ ...SAVE, for: value }), ctx());
    expect([res.status, (await res.json()).error]).toEqual([422, { code: "invalid", message }]);
    expect(holder.current.groupNameOf).not.toHaveBeenCalled();
    expect(holder.current.groupDateRow).not.toHaveBeenCalled();
    expect(holder.current.updateGroupDate).not.toHaveBeenCalled();
  });

  it.each(["Choose who it's for.", "Choose people who are in this group."])(
    "answers 422 with the action's sentence %j when the database refuses the people", async (message) => {
      holder.current.updateGroupDate.mockResolvedValue({ error: message });
      const res = await PUT(put({ ...SAVE, for: ["user_2dadABC"] }), ctx());
      expect([res.status, (await res.json()).error]).toEqual([422, { code: "invalid", message }]);
    });

  it("answers a name with hidden characters or a line break as the action stores it, on one line", async () => {
    const res = await PUT(put({ name: "Gran's\n80th\u{200B}\u{202E}party", date: "2027-03-15" }), ctx());
    expect((await res.json()).occasion.title).toBe("Gran's 80th party");
    expect(holder.current.updateGroupDate.mock.calls[0][1].name).toBe("Gran's\n80th\u{200B}\u{202E}party");
  });

  it("answers 404 for a date in another group, writing nothing", async () => {
    // Christmas 2026 is Rivera Family's; Sam is in Book Club too
    const res = await PUT(put(SAVE, IDS.bookClub, IDS.xmas), ctx(IDS.bookClub, IDS.xmas));
    expect(res.status).toBe(404);
    expect(holder.current.updateGroupDate).not.toHaveBeenCalled();
  });

  it("answers 404 for a date the caller cannot see, writing nothing", async () => {
    expect((await PUT(put(SAVE, IDS.rivera, GONE), ctx(IDS.rivera, GONE))).status).toBe(404);
    expect(holder.current.updateGroupDate).not.toHaveBeenCalled();
  });

  it("answers 404 for a date that is not the caller's to change", async () => {
    // The database decides: the route asks the action whatever the group page marked
    holder.current.updateGroupDate.mockResolvedValue({ error: "That occasion no longer exists, or is not yours to edit" });
    const res = await PUT(put(SAVE), ctx());
    expect(res.status).toBe(404);
    expect(await res.text()).not.toMatch(/yours/);
    expect(holder.current.updateGroupDate).toHaveBeenCalledTimes(1);
  });

  it("answers 404 for a group the caller cannot read, writing nothing", async () => {
    expect((await PUT(put(SAVE, ELSEWHERE), ctx(ELSEWHERE))).status).toBe(404);
    expect(holder.current.groupDateRow).not.toHaveBeenCalled();
    expect(holder.current.updateGroupDate).not.toHaveBeenCalled();
  });

  it.each(["Give this occasion a name", "Keep the name to 200 characters or fewer.", "Please enter a valid date (YYYY-MM-DD)"])(
    "answers %j as 422", async (message) => {
      holder.current.updateGroupDate.mockResolvedValue({ error: message });
      const res = await PUT(put(SAVE), ctx());
      expect([res.status, (await res.json()).error]).toEqual([422, { code: "invalid", message }]);
    });

  it("refuses a body with no name or no date with the website's sentence, writing nothing", async () => {
    for (const [body, message] of [
      [{ date: "2027-03-15" }, "Give this occasion a name"],
      [{ name: "Gran's 80th birthday" }, "Please enter a valid date (YYYY-MM-DD)"],
      ["Gran's 80th birthday", "That request wasn't valid."],
    ] as const) {
      const res = await PUT(put(body), ctx());
      expect([res.status, (await res.json()).error]).toEqual([422, { code: "invalid", message }]);
    }
    expect(holder.current.updateGroupDate).not.toHaveBeenCalled();
  });

  it("answers 404 for ids that are not UUIDs, asking nothing", async () => {
    for (const [id, dateId] of [["x", GRAN_80TH], [IDS.rivera, "x"]]) {
      expect((await PUT(put(SAVE, id, dateId), ctx(id, dateId))).status).toBe(404);
    }
    expect(holder.current.groupNameOf).not.toHaveBeenCalled();
    expect(holder.current.groupDateRow).not.toHaveBeenCalled();
    expect(holder.current.updateGroupDate).not.toHaveBeenCalled();
  });

  it("answers 401 when the action says nobody is signed in, and 500 without its words for any other failure", async () => {
    holder.current.updateGroupDate.mockResolvedValueOnce({ error: "Not authenticated" });
    expect((await PUT(put(SAVE), ctx())).status).toBe(401);
    holder.current.updateGroupDate.mockResolvedValueOnce({ error: "Failed to update the occasion. Please try again." });
    const res = await PUT(put(SAVE), ctx());
    expect([res.status, (await res.json()).error]).toEqual([500, { code: "server_error", message: "Something went wrong. Please try again." }]);
  });
});

describe("DELETE /api/mobile/v1/groups/[id]/dates/[dateId]", () => {
  it("answers 401 without a bearer, deleting nothing", async () => {
    const res = await DELETE(new Request(url(IDS.rivera, GRAN_80TH), { method: "DELETE" }), ctx());
    expect(res.status).toBe(401);
    expect(holder.current.groupDateRow).not.toHaveBeenCalled();
    expect(holder.current.deleteGroupDate).not.toHaveBeenCalled();
  });

  it("deletes and answers 204", async () => {
    const [group, date] = [IDS.rivera.toUpperCase(), GRAN_80TH.toUpperCase()];
    const res = await DELETE(del(group, date), ctx(group, date));
    expect([res.status, res.headers.get("cache-control"), await res.text()]).toEqual([204, "no-store", ""]);
    expect(holder.current.groupDateRow.mock.calls).toEqual([[GRAN_80TH]]);
    expect(holder.current.deleteGroupDate.mock.calls).toEqual([[GRAN_80TH]]);
  });

  it("answers 404 for a date that is not the caller's to delete, and for ids that are not UUIDs", async () => {
    holder.current.deleteGroupDate.mockResolvedValue({ error: "That occasion no longer exists, or is not yours to delete" });
    expect((await DELETE(del(), ctx())).status).toBe(404);
    expect(holder.current.deleteGroupDate).toHaveBeenCalledTimes(1);
    for (const [id, dateId] of [["x", GRAN_80TH], [IDS.rivera, "x"]]) {
      expect((await DELETE(del(id, dateId), ctx(id, dateId))).status).toBe(404);
    }
    expect(holder.current.groupDateRow).toHaveBeenCalledTimes(1);
    expect(holder.current.deleteGroupDate).toHaveBeenCalledTimes(1);
  });

  it("answers 404 for a date in another group, or one the caller cannot see, deleting nothing", async () => {
    expect((await DELETE(del(IDS.bookClub, IDS.xmas), ctx(IDS.bookClub, IDS.xmas))).status).toBe(404);
    expect((await DELETE(del(ELSEWHERE, GONE), ctx(ELSEWHERE, GONE))).status).toBe(404);
    expect(holder.current.deleteGroupDate).not.toHaveBeenCalled();
  });

  it("answers 401 when the action says nobody is signed in, and 500 without its words for any other failure", async () => {
    holder.current.deleteGroupDate.mockResolvedValueOnce({ error: "Not authenticated" });
    expect((await DELETE(del(), ctx())).status).toBe(401);
    holder.current.deleteGroupDate.mockResolvedValueOnce({ error: "Failed to delete the occasion. Please try again." });
    const res = await DELETE(del(), ctx());
    expect([res.status, (await res.json()).error]).toEqual([500, { code: "server_error", message: "Something went wrong. Please try again." }]);
  });
});

describe("PUT and DELETE of what is not one of the caller's groups' dates", () => {
  it("answer 404 for a date of a group the caller is not in, under its own group or one they are in, writing nothing", async () => {
    for (const id of [ELSEWHERE, IDS.rivera]) {
      expect((await PUT(put(SAVE, id, ELSEWHERE_DATE), ctx(id, ELSEWHERE_DATE))).status).toBe(404);
      expect((await DELETE(del(id, ELSEWHERE_DATE), ctx(id, ELSEWHERE_DATE))).status).toBe(404);
    }
    // Under Rivera Family the date is looked for, and Sam's client cannot see it
    expect(await holder.current.groupDateRow.mock.results.at(-1)!.value).toBeNull();
    expect(holder.current.updateGroupDate).not.toHaveBeenCalled();
    expect(holder.current.deleteGroupDate).not.toHaveBeenCalled();
  });

  it("answer 404 for a birthday's occasion id sent as a date, writing nothing", async () => {
    expect((await PUT(put(SAVE, IDS.rivera, IDS.momBirthday), ctx(IDS.rivera, IDS.momBirthday))).status).toBe(404);
    expect((await DELETE(del(IDS.rivera, IDS.momBirthday), ctx(IDS.rivera, IDS.momBirthday))).status).toBe(404);
    expect(holder.current.groupDateRow.mock.calls).toEqual([[IDS.momBirthday], [IDS.momBirthday]]);
    expect(holder.current.updateGroupDate).not.toHaveBeenCalled();
    expect(holder.current.deleteGroupDate).not.toHaveBeenCalled();
  });
});
