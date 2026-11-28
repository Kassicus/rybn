import { describe, it, expect } from "vitest";
import { GROUP_RULES, GROUP_SENTENCES } from "@/lib/groups/sentences";
import { GROUP_DATE_RULES, GROUP_DATE_SENTENCES } from "@/lib/occasions/sentences";
import { GROUP_NOT_FOUND, NOT_A_MEMBER } from "./action-response";
import {
  GROUP_DATE_ROUTE_ANSWERS,
  GROUP_ROUTE_ANSWERS,
  groupDateOccasion,
  groupRole,
  invitationAnswer,
  parseAcceptBody,
  parseGroupDateBody,
  parseInvitationBody,
  parseJoinBody,
  parseNewGroupBody,
} from "./groups";
import { fixture } from "./test-fixtures";
import { GRAN_80TH } from "./test-groups";
import { IDS } from "./test-shopping";
import { RULES } from "./wishlist";

describe("groupRole", () => {
  it.each([["owner", "owner"], ["admin", "admin"], ["member", "member"], ["moderator", "member"], ["OWNER", "member"],
    [null, "member"], [undefined, "member"], [3, "member"]])("reads %j as %j", (value, role) => expect(groupRole(value)).toBe(role));
});

describe("parseNewGroupBody", () => {
  it("accepts the request fixture", () =>
    expect(parseNewGroupBody(fixture("group-request"))).toEqual({
      ok: true, body: { name: "Garcia Cousins", description: "Cousins on Dad's side", type: "family" } }));

  it("takes a null description as none", () => {
    expect(parseNewGroupBody({ name: "Garcia Cousins", description: null, type: "family" }))
      .toEqual({ ok: true, body: { name: "Garcia Cousins", description: null, type: "family" } });
    expect(parseNewGroupBody({ name: "Garcia Cousins", type: "family" }))
      .toEqual({ ok: true, body: { name: "Garcia Cousins", description: null, type: "family" } });
  });

  it.each([
    [{ name: " ", type: "family" }, "Group name is required"],
    [{ name: "Garcia Cousins", type: "club" }, "Choose a kind of group."],
    [[], "That request wasn't valid."],
    [null, RULES.request], ["Garcia Cousins", RULES.request], [undefined, RULES.request],
    [{ name: "G".repeat(51), type: "family" }, GROUP_RULES.nameTooLong],
    [{ name: "Garcia Cousins", description: "d".repeat(201), type: "family" }, GROUP_RULES.descriptionTooLong],
    [{ name: "Garcia Cousins", description: 7, type: "family" }, GROUP_RULES.descriptionTooLong],
  ])("refuses %j", (raw, message) => expect(parseNewGroupBody(raw)).toEqual({ ok: false, message }));

  // Hidden characters tidy to nothing, so only a refusal before the tidying answers the too-long sentence for these.
  const HIDDEN = "\u{200B}";

  it("refuses a name or description longer than 2000 UTF-16 code units before tidying it, with that field's own sentence", () => {
    expect(parseNewGroupBody({ name: HIDDEN.repeat(2001), type: "family" }))
      .toEqual({ ok: false, message: GROUP_RULES.nameTooLong });
    expect(parseNewGroupBody({ name: "Garcia Cousins", description: HIDDEN.repeat(2001), type: "family" }))
      .toEqual({ ok: false, message: GROUP_RULES.descriptionTooLong });
    expect(parseNewGroupBody({ name: "G".repeat(5_000_000), type: "family" }))
      .toEqual({ ok: false, message: GROUP_RULES.nameTooLong });
  });

  it("tidies a name or description of 2000 UTF-16 code units, and counts it once tidied", () => {
    expect(parseNewGroupBody({ name: `Garcia Cousins${HIDDEN.repeat(1986)}`, description: HIDDEN.repeat(2000), type: "family" }))
      .toEqual({ ok: true, body: { name: "Garcia Cousins", description: "", type: "family" } });
    expect(parseNewGroupBody({ name: HIDDEN.repeat(2000), type: "family" }))
      .toEqual({ ok: false, message: GROUP_RULES.nameMissing });
  });
});

it("passes a join code on as sent, and refuses a body with none", () => {
  expect(parseJoinBody({ code: "k7p mxr 4tq" })).toEqual({ ok: true, code: "k7p mxr 4tq" });
  expect(parseJoinBody(fixture("join-request"))).toEqual({ ok: true, code: "K7P-MXR-4TQ" });
  for (const raw of [{}, { code: 7 }, { code: null }, [], null, "K7P-MXR-4TQ", undefined]) {
    expect(parseJoinBody(raw)).toEqual({ ok: false, message: "Invalid invite code" });
  }
});

it("passes an address on as sent, and refuses a body with none", () => {
  expect(parseInvitationBody(fixture("invitation-request"))).toEqual({ ok: true, email: "gran@example.com" });
  expect(parseInvitationBody({ email: "gran@example.com " })).toEqual({ ok: true, email: "gran@example.com " });
  for (const raw of [{}, { email: 7 }, { email: null }, [], null, "gran@example.com", undefined]) {
    expect(parseInvitationBody(raw)).toEqual({ ok: false, message: GROUP_RULES.email });
  }
});

it("refuses a code longer than 64 characters as it refuses any other bad code", () => {
  expect(parseJoinBody({ code: "K".repeat(64) })).toEqual({ ok: true, code: "K".repeat(64) });
  expect(parseJoinBody({ code: "K".repeat(65) })).toEqual({ ok: false, message: "Invalid invite code" });
  expect(parseJoinBody({ code: "K".repeat(5_000_000) })).toEqual({ ok: false, message: "Invalid invite code" });
});

describe("parseAcceptBody", () => {
  const TOKEN: string = fixture("invitation-accept-request").token;
  const INVALID = "This invitation is invalid or has expired";
  // An answer with every run of 16 or more hex digits written as "<hex>": a failure prints neither the fixture's token
  // nor a piece of it. Each token below is named by what was done to it, never by its value.
  const shown = (answer: unknown) => JSON.parse(JSON.stringify(answer).replace(/[0-9a-f]{16,}/gi, "<hex>"));

  it("takes the request fixture's token", () => {
    const parsed = parseAcceptBody(fixture("invitation-accept-request"));
    expect(shown(parsed)).toEqual({ ok: true, token: "<hex>" });
    expect(parsed.ok && parsed.token === TOKEN).toBe(true);
  });

  it.each([
    ["upper-cased", TOKEN.toUpperCase()], ["one character short", TOKEN.slice(1)], ["one character long", TOKEN + "0"],
    ["64 g's", "g".repeat(64)], ["the number 64", 64], ["null", null],
    ["with a leading space", " " + TOKEN], ["with a trailing newline", TOKEN + "\n"],
  ])("refuses the token %s with the website's sentence", (_what, token) => {
    expect(shown(parseAcceptBody({ token }))).toEqual({ ok: false, message: INVALID });
  });

  it("refuses a body with no token with the same sentence", () => {
    for (const raw of [[], {}]) expect(parseAcceptBody(raw)).toEqual({ ok: false, message: INVALID });
  });
});

it("refuses an address longer than 254 characters, once trimmed, as it refuses any other bad address", () => {
  const longest = `${"a".repeat(64)}@${"b".repeat(185)}.com`;   // 254
  expect(longest).toHaveLength(254);
  expect(parseInvitationBody({ email: `${longest} ` })).toEqual({ ok: true, email: `${longest} ` });
  for (const email of [`${"a".repeat(64)}@${"b".repeat(186)}.com`, "a".repeat(5_000_000)]) {
    expect(parseInvitationBody({ email })).toEqual({ ok: false, message: GROUP_RULES.email });
  }
});

it("answers the invitation fixture for a first send, and says so for a resend and a failed email", () => {
  expect(invitationAnswer({ emailSent: true, isResend: false })).toEqual(fixture("invitation"));
  expect(invitationAnswer({ emailSent: true, isResend: true }))
    .toEqual({ sent: true, resent: true, message: "Invitation resent successfully!" });
  const W = "The invitation is saved, but we couldn't send the email just now. Try resending it in a moment.";
  expect(invitationAnswer({ emailSent: false, isResend: false, warning: W })).toEqual({ sent: false, resent: false, message: W });
});

it("words an invitation sent, or sent again, as the website's invite dialog does, from the one module", () => {
  expect(invitationAnswer({ emailSent: true, isResend: false }).message).toBe(GROUP_SENTENCES.invitationSent);
  expect(invitationAnswer({ emailSent: true, isResend: true }).message).toBe(GROUP_SENTENCES.invitationResent);
});

describe("the sentences the group routes match", () => {
  const exported: string[] = [...Object.values(GROUP_SENTENCES), ...Object.values(GROUP_RULES)];
  const matched = [
    ...Object.values(GROUP_ROUTE_ANSWERS).flatMap((answers): readonly string[] => [
      ...("notFound" in answers ? answers.notFound : []), ...answers.refusals]),
    GROUP_NOT_FOUND, NOT_A_MEMBER,   // GET /groups/{id}
  ];

  it("are each one that lib/groups/sentences exports, the module the actions answer from", () => {
    expect(matched.length).toBeGreaterThan(0);
    for (const sentence of matched) expect(exported).toContain(sentence);
  });

  it("are the ones each route passes on", () => expect(GROUP_ROUTE_ANSWERS).toEqual({
    create: {
      refusals: ["Group name is required", "Group name must be less than 50 characters",
        "Description must be less than 200 characters", "Choose a kind of group.", "Please enter a valid email address"],
    },
    join: { refusals: ["Invalid invite code", "You are already a member of this group", "Your account is still being set up. Please try again."] },
    accept: { refusals: ["This invitation is invalid or has expired", "Your account is still being set up. Please try again."] },
    invitation: {
      notFound: ["You are not a member of this group"],
      refusals: ["Please enter a valid email address",
        "Rate limit exceeded. You can send up to 10 invitations per hour. Please try again later.",
        "This user is already a member of the group",
        "Someone in this group has already invited this address."],
    },
    leave: { notFound: ["You are not a member of this group"], refusals: ["Owners cannot leave the group. Transfer ownership or delete the group."] },
    delete: { refusals: ["Only the owner can delete this group"] },
  }));
});

describe("a group date at the door", () => {
  const rivera = { id: IDS.rivera, name: "Rivera Family" };

  it("reads a date's body, and builds the date fixture's occasion", () => {
    expect(parseGroupDateBody(fixture("group-date-request"))).toEqual({ ok: true, name: "Gran's 80th", date: "2027-03-14", forIds: undefined });
    expect({ occasion: groupDateOccasion(GRAN_80TH, "Gran's 80th", "2027-03-14", rivera) }).toEqual(fixture("group-date"));
  });

  it("passes the name and the date on as sent, for the action to check, and titles the date as the action stores it", () => {
    expect(parseGroupDateBody({ name: "  Gran's 80th ", date: "2026-02-30", createdBy: "user_2momABC", groupId: IDS.bookClub }))
      .toEqual({ ok: true, name: "  Gran's 80th ", date: "2026-02-30" });
    expect(parseGroupDateBody({ name: "", date: "" })).toEqual({ ok: true, name: "", date: "" });
    expect(groupDateOccasion(GRAN_80TH, "  Gran's 80th\n", "2027-03-14", rivera).title).toBe("Gran's 80th");
    expect(groupDateOccasion(GRAN_80TH, "Gran's\n80th\u{200B}party", "2027-03-14", rivera).title).toBe("Gran's 80th party");
  });

  it.each([
    [{ date: "2027-03-14" }, "Give this occasion a name"],
    [{ name: "x" }, "Please enter a valid date (YYYY-MM-DD)"],
    ["x", "That request wasn't valid."],
    [{ name: 7, date: "2027-03-14" }, "Give this occasion a name"],
    [{ name: null, date: "2027-03-14" }, "Give this occasion a name"],
    [{ name: "x", date: 20270314 }, "Please enter a valid date (YYYY-MM-DD)"],
    [{ name: "x", date: null }, "Please enter a valid date (YYYY-MM-DD)"],
    [[], RULES.request], [null, RULES.request], [undefined, RULES.request],
  ])("refuses %j", (raw, message) => expect(parseGroupDateBody(raw)).toEqual({ ok: false, message }));

  it("refuses a name longer than 2000 UTF-16 code units before it is tidied, with the name's too-long sentence", () => {
    // Hidden characters tidy to nothing, so only a refusal before the tidying answers the too-long sentence for this.
    for (const name of ["\u{200B}".repeat(2001), "x".repeat(5_000_000)]) {
      expect(parseGroupDateBody({ name, date: "2027-03-14" })).toEqual({ ok: false, message: GROUP_DATE_RULES.nameTooLong });
    }
    expect(parseGroupDateBody({ name: "\u{200B}".repeat(2000), date: "2027-03-14" }))
      .toEqual({ ok: true, name: "\u{200B}".repeat(2000), date: "2027-03-14" });
  });
});

describe("who a group date is for, at the door", () => {
  const body = { name: "Dad's Birthday", date: "2027-02-20" };
  const read = (extra: Record<string, unknown>) => parseGroupDateBody({ ...body, ...extra });
  const refused = (message: string) => ({ ok: false, message });
  const MEMBERS = Array.from({ length: 501 }, (_, i) => `user_${i}`);

  it("reads a body with no `for` key as left out: forIds is undefined, never null", () => {
    const parsed = parseGroupDateBody(body);
    expect(parsed).toStrictEqual({ ok: true, name: "Dad's Birthday", date: "2027-02-20", forIds: undefined });
    expect(parsed.ok && parsed.forIds).toBeUndefined();
    expect(parseGroupDateBody(fixture("group-date-request"))).toStrictEqual(
      { ok: true, name: "Gran's 80th", date: "2027-03-14", forIds: undefined });
  });

  it("reads `for: null` as null: a key that is present is not left out", () => {
    expect(read({ for: null })).toStrictEqual({ ok: true, name: "Dad's Birthday", date: "2027-02-20", forIds: null });
  });

  it("reads a list of ids, and the new request fixture", () => {
    expect(read({ for: ["user_2dadABC"] })).toStrictEqual(
      { ok: true, name: "Dad's Birthday", date: "2027-02-20", forIds: ["user_2dadABC"] });
    expect(parseGroupDateBody(fixture("group-date-for-request"))).toStrictEqual(
      { ok: true, name: "Dad's Birthday", date: "2027-02-20", forIds: ["user_2dadABC"] });
  });

  it("counts a repeated id once, in the place of its first appearance, and keeps the sender's own id", () => {
    expect(read({ for: ["user_2momABC", "user_2abcDEF", "user_2momABC", "user_2abcDEF"] }))
      .toMatchObject({ ok: true, forIds: ["user_2momABC", "user_2abcDEF"] });
  });

  it("takes exactly 500 ids, and 500 sent with repeats that leave fewer", () => {
    expect(read({ for: MEMBERS.slice(0, 500) })).toMatchObject({ ok: true, forIds: MEMBERS.slice(0, 500) });
    expect(read({ for: Array.from({ length: 500 }, () => "user_1") })).toMatchObject({ ok: true, forIds: ["user_1"] });
  });

  it("refuses more than 500 as sent, before repeats are dropped, with the not-in-group sentence", () => {
    expect(read({ for: MEMBERS })).toEqual(refused("Choose people who are in this group."));
    expect(read({ for: Array.from({ length: 501 }, () => "user_1") })).toEqual(refused("Choose people who are in this group."));
  });

  it.each([
    [[]], [7], [0], [true], ["user_2dadABC"], [{}], [{ 0: "user_2dadABC" }],
    [["user_2dadABC", 7]], [[null]], [[""]], [[["user_2dadABC"]]], [[{ id: "user_2dadABC" }]],
  ])("refuses `for: %j` with the choose-who sentence", (value) => {
    expect(read({ for: value })).toEqual(refused("Choose who it's for."));
  });

  it("still refuses a bad name or date first, whatever `for` holds", () => {
    expect(parseGroupDateBody({ name: 7, date: "2027-02-20", for: [] })).toEqual(refused("Give this occasion a name"));
    expect(parseGroupDateBody({ date: "2027-02-20", for: null })).toEqual(refused("Give this occasion a name"));
  });
});

describe("the sentences the group date routes match", () => {
  it("are each one the date actions answer from a shared module", () => {
    const exported: string[] = [
      ...Object.values(GROUP_DATE_SENTENCES), ...Object.values(GROUP_DATE_RULES), ...Object.values(GROUP_SENTENCES)];
    const matched = Object.values(GROUP_DATE_ROUTE_ANSWERS).flatMap((answers): readonly string[] => [
      ...answers.notFound, ...("refusals" in answers ? answers.refusals : [])]);
    expect(matched.length).toBeGreaterThan(0);
    for (const sentence of matched) expect(exported).toContain(sentence);
  });

  it("are the ones each route passes on", () => {
    const refusals = ["Give this occasion a name", "Keep the name to 200 characters or fewer.", "Please enter a valid date (YYYY-MM-DD)",
      "Choose who it's for.", "Choose people who are in this group."];
    expect(GROUP_DATE_ROUTE_ANSWERS).toEqual({
      add: { notFound: ["You are not a member of this group"], refusals },
      save: { notFound: ["That occasion no longer exists, or is not yours to edit"], refusals },
      delete: { notFound: ["That occasion no longer exists, or is not yours to delete"] },
    });
  });
});
