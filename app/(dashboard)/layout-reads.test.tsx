// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

/**
 * The dashboard layout reads four things for the top bar and the banner:
 * today's reminders, the person's anniversary links, their groups, and their
 * profile. None depends on another, so they are asked for together, after the
 * profile row has been made sure of. These render the real layout with the readers mocked
 * and the pieces it draws replaced by stand-ins that record what they are
 * handed.
 */

const getUserId = vi.fn();
const ensureProfile = vi.fn();
const getActiveDateReminders = vi.fn();
const getMyAnniversaryLinks = vi.fn();
const getMyProfile = vi.fn();
const getMyGroups = vi.fn();
vi.mock("@/lib/auth/require-auth", () => ({ getUserId: () => getUserId() }));
vi.mock("@/lib/auth/ensure-profile", () => ({ ensureProfile: () => ensureProfile() }));
vi.mock("@/lib/actions/date-reminders", () => ({ getActiveDateReminders: () => getActiveDateReminders() }));
vi.mock("@/lib/actions/anniversary-links", () => ({ getMyAnniversaryLinks: () => getMyAnniversaryLinks() }));
vi.mock("@/lib/actions/profile", () => ({ getMyProfile: () => getMyProfile() }));
vi.mock("@/lib/actions/groups", () => ({ getMyGroups: () => getMyGroups() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));

/** What the top bar and the banner were handed. */
let topBar: {
  user?: { email?: string };
  profile?: unknown;
  notificationCount?: number;
  groups?: unknown[];
  viewerId?: string;
} | null;
let banner: { reminders?: unknown[] } | null;
vi.mock("@/components/layout/TopBar", () => ({
  TopBar: (props: NonNullable<typeof topBar>) => {
    topBar = props;
    return null;
  },
}));
vi.mock("@/components/reminders/DateReminderBanner", () => ({
  DateReminderBanner: (props: NonNullable<typeof banner>) => {
    banner = props;
    return null;
  },
}));
vi.mock("@/components/layout/FloatingActionButton", () => ({ FloatingActionButton: () => null }));
vi.mock("@/components/layout/Breadcrumbs", () => ({ Breadcrumbs: () => null }));
vi.mock("@/lib/contexts/breadcrumb-context", () => ({
  BreadcrumbProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const { default: DashboardLayout } = await import("./layout");

const PROFILE = { id: "user_123", username: "sam", display_name: "Sam Rivera", email: "sam@example.com", profile_info: [] };
const REMINDER = { id: "r-1", notification_type: "birthday" };
const NO_LINKS = { data: { confirmed: null, outgoing: null, incoming: [] } };
// What getMyGroups answers holds more than the top bar is handed: the invite code stays on the server.
const GROUP = { id: "g-1", name: "Rivera family", type: "family", invite_code: "SECRET", myRole: "owner" };

/** A promise that stays unanswered until `answer` is called. */
function held<T>() {
  let answer!: (value: T) => void;
  const promise = new Promise<T>((resolve) => {
    answer = resolve;
  });
  return { promise, answer };
}

/** Lets everything that can start without another answer, start. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.clearAllMocks();
  topBar = null;
  banner = null;
  getUserId.mockResolvedValue("user_123");
  ensureProfile.mockResolvedValue("user_123");
  getActiveDateReminders.mockResolvedValue({ data: [REMINDER] });
  getMyAnniversaryLinks.mockResolvedValue(NO_LINKS);
  getMyProfile.mockResolvedValue({ data: PROFILE });
  getMyGroups.mockResolvedValue({ data: [GROUP] });
});

afterEach(cleanup);

describe("the dashboard layout", () => {
  it("asks for the reminders, the links, the groups and the profile together, not one after another", async () => {
    const reminders = held<{ data: unknown[] }>();
    const links = held<typeof NO_LINKS>();
    getActiveDateReminders.mockReturnValue(reminders.promise);
    getMyAnniversaryLinks.mockReturnValue(links.promise);

    const pending = DashboardLayout({ children: null });
    await settle();

    // Neither the reminders nor the links have answered, and the profile has been asked for.
    expect(getActiveDateReminders).toHaveBeenCalledTimes(1);
    expect(getMyAnniversaryLinks).toHaveBeenCalledTimes(1);
    expect(getMyGroups).toHaveBeenCalledTimes(1);
    expect(getMyProfile).toHaveBeenCalledTimes(1);

    reminders.answer({ data: [REMINDER] });
    links.answer(NO_LINKS);
    render(await pending);
  });

  it("asks for none of them until the profile row has been made sure of", async () => {
    const ensured = held<string>();
    ensureProfile.mockReturnValue(ensured.promise);

    const pending = DashboardLayout({ children: null });
    await settle();

    expect(getActiveDateReminders).not.toHaveBeenCalled();
    expect(getMyAnniversaryLinks).not.toHaveBeenCalled();
    expect(getMyGroups).not.toHaveBeenCalled();
    expect(getMyProfile).not.toHaveBeenCalled();

    ensured.answer("user_123");
    render(await pending);
    expect(getMyProfile).toHaveBeenCalledTimes(1);
  });

  it("hands the top bar the profile, its email, the unread count and the groups, and the banner today's reminders", async () => {
    render(await DashboardLayout({ children: null }));

    expect(topBar).toEqual({
      user: { email: "sam@example.com" },
      profile: PROFILE,
      notificationCount: 1,
      groups: [{ id: "g-1", name: "Rivera family", type: "family" }],
      viewerId: "user_123",
    });
    expect(banner).toEqual({ reminders: [REMINDER] });
  });

  it("draws with no profile and no count when the links and the profile cannot be read", async () => {
    getActiveDateReminders.mockResolvedValue({ data: [] });
    getMyAnniversaryLinks.mockResolvedValue({ error: "Failed to load your anniversary links. Please try again." });
    getMyProfile.mockResolvedValue({ error: "row read failed" });

    render(await DashboardLayout({ children: null }));

    expect(topBar).toEqual({
      user: { email: undefined },
      profile: undefined,
      notificationCount: 0,
      groups: [{ id: "g-1", name: "Rivera family", type: "family" }],
      viewerId: "user_123",
    });
    expect(banner).toBeNull();
  });

  it("sends a signed-out visitor to the sign-in page and reads nothing", async () => {
    getUserId.mockResolvedValue(null);

    await expect(DashboardLayout({ children: null })).rejects.toThrow("redirect:/login");
    expect(ensureProfile).not.toHaveBeenCalled();
    expect(getMyProfile).not.toHaveBeenCalled();
  });
});
