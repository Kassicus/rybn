// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup, waitFor } from "@testing-library/react";

/**
 * The piece every gift tracker page carries: it asks the server once, when the tracker opens, to bring the person's
 * claims into it. The action is mocked; what it does is tested in lib/actions/tracker-sync.test.ts.
 */

const syncGiftTracker = vi.fn();
vi.mock("@/lib/actions/tracker-sync", () => ({ syncGiftTracker: () => syncGiftTracker() }));

const { TrackerSync } = await import("./TrackerSync");
const { default: GiftTrackerLayout } = await import("@/app/(dashboard)/gift-tracker/layout");

beforeEach(() => {
  vi.clearAllMocks();
  syncGiftTracker.mockResolvedValue({ changed: false });
});

afterEach(cleanup);

describe("TrackerSync", () => {
  it("asks once when it appears, and draws nothing", async () => {
    const view = render(<TrackerSync />);

    await waitFor(() => expect(syncGiftTracker).toHaveBeenCalledTimes(1));
    expect(view.container.innerHTML).toBe("");
  });

  it("does not ask again when the page around it is drawn again", async () => {
    const view = render(<TrackerSync />);
    await waitFor(() => expect(syncGiftTracker).toHaveBeenCalledTimes(1));

    view.rerender(<TrackerSync />);
    view.rerender(<TrackerSync />);

    expect(syncGiftTracker).toHaveBeenCalledTimes(1);
  });

  it("stays quiet when the request itself fails", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    syncGiftTracker.mockRejectedValue(new Error("offline"));

    render(<TrackerSync />);
    await waitFor(() => expect(syncGiftTracker).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 0));

    expect(unhandled).not.toHaveBeenCalled();
    process.off("unhandledRejection", unhandled);
  });
});

describe("the gift tracker's layout", () => {
  it("asks for every page under it, and shows the page", async () => {
    const view = render(<GiftTrackerLayout><p>Gift Tracker</p></GiftTrackerLayout>);

    await waitFor(() => expect(syncGiftTracker).toHaveBeenCalledTimes(1));
    expect(view.getByText("Gift Tracker")).toBeTruthy();
  });
});
