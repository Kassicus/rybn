// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

/**
 * The layout of every signed-in page reads the viewer's groups for the top bar's Groups menu. The bar is a client
 * component, so what the layout hands it is written into the page: it must be the viewer's own groups, by id, name and
 * type, and never a group's invite code. These render the real layout, and mock its reads and the pieces it places.
 */

const SAM = "user_2samABC";

const getMyGroups = vi.fn();
const barProps = vi.fn();

vi.mock("@/lib/auth/require-auth", () => ({ getUserId: async () => SAM }));
vi.mock("@/lib/auth/ensure-profile", () => ({ ensureProfile: async () => undefined }));
vi.mock("@/lib/actions/date-reminders", () => ({ getActiveDateReminders: async () => ({ data: [] }) }));
vi.mock("@/lib/actions/anniversary-links", () => ({ getMyAnniversaryLinks: async () => ({ error: "none" }) }));
vi.mock("@/lib/actions/profile", () => ({
  getMyProfile: async () => ({ data: { username: "sam", display_name: "Sam", avatar_url: null, email: "sam@example.com" } }),
}));
vi.mock("@/lib/actions/groups", () => ({ getMyGroups: () => getMyGroups() }));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("redirect");
  },
}));
vi.mock("@/components/layout/TopBar", () => ({
  TopBar: (props: unknown) => {
    barProps(props);
    return null;
  },
}));
vi.mock("@/components/layout/FloatingActionButton", () => ({ FloatingActionButton: () => null }));
vi.mock("@/components/layout/Breadcrumbs", () => ({ Breadcrumbs: () => null }));
vi.mock("@/components/reminders/DateReminderBanner", () => ({ DateReminderBanner: () => null }));
vi.mock("@/lib/contexts/breadcrumb-context", () => ({
  BreadcrumbProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const { default: DashboardLayout } = await import("./layout");

const showLayout = async () => render(await DashboardLayout({ children: <p>the page</p> }));

beforeEach(() => {
  vi.clearAllMocks();
  getMyGroups.mockResolvedValue({
    data: [
      {
        id: "7d1e5b3c-9a2f-4c6d-8e0b-1f2a3b4c5d6e",
        name: "Rivera Family",
        description: "Everyone",
        type: "family",
        invite_code: "RIVERA",
        created_at: "2026-01-01T00:00:00Z",
        created_by: SAM,
        myRole: "owner",
        joinedAt: "2026-01-01T00:00:00Z",
      },
    ],
  });
});

afterEach(cleanup);

describe("DashboardLayout", () => {
  it("hands the top bar the viewer's groups by id, name and type, without their invite codes", async () => {
    await showLayout();

    expect(screen.getByText("the page")).toBeTruthy();
    expect(barProps).toHaveBeenCalledTimes(1);
    expect(barProps.mock.calls[0][0].groups).toEqual([
      { id: "7d1e5b3c-9a2f-4c6d-8e0b-1f2a3b4c5d6e", name: "Rivera Family", type: "family" },
    ]);
  });

  it("tells the top bar who is looking, so the Groups menu can leave them out of their own groups", async () => {
    await showLayout();
    expect(barProps.mock.calls[0][0].viewerId).toBe(SAM);
  });

  it("hands the top bar no groups when they could not be read", async () => {
    getMyGroups.mockResolvedValue({ error: "boom", data: [] });
    await showLayout();
    expect(barProps.mock.calls[0][0].groups).toEqual([]);
  });
});
