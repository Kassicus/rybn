// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

/**
 * Claiming an item files it in the claimer's gift tracker for the item's owner; nobody is asked who it is for. These
 * render the real buttons and mock the actions and the router. The page above re-renders the buttons with the new
 * claim once an action lands, which `rerender` stands in for here.
 */

const claimItem = vi.fn();
const releaseClaim = vi.fn();
vi.mock("@/lib/actions/claims", () => ({
  claimItem: (...a: unknown[]) => claimItem(...a),
  releaseClaim: (...a: unknown[]) => releaseClaim(...a),
}));
vi.mock("@/lib/actions/wishlist", () => ({
  markAsPurchased: vi.fn(async () => ({})),
  markOutOfStock: vi.fn(async () => ({})),
  unmarkOutOfStock: vi.fn(async () => ({})),
}));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh }),
}));

const { ClaimActions } = await import("./ClaimActions");

const ITEM_ID = "d0a1b2c3-0002-4a00-8000-000000000002";
const GIFT_ID = "bbbbbbbb-0000-4000-8000-000000000001";
const RECIPIENT_ID = "f0e1d2c3-0001-4c00-8000-000000000001";
const ME = "user_2abcDEF";
const MOM = "user_2momABC";
const FILED = { giftId: GIFT_ID, recipientId: RECIPIENT_ID, recipientName: "Mom" };

type Variant = "card" | "detail";

function buttons(variant: Variant, claimedBy: string | null, extra: Record<string, unknown> = {}) {
  return (
    <ClaimActions
      itemId={ITEM_ID}
      claimedBy={claimedBy}
      purchased={false}
      outOfStockMarkedBy={null}
      currentUserId={ME}
      celebrantId={MOM}
      kind="birthday"
      variant={variant}
      {...extra}
    />
  );
}

const claimButton = () => screen.getByRole("button", { name: /I.ll get this/i });

/** Presses the claim button, waits for the action, then draws the buttons as the page does once the claim is read back. */
async function claim(variant: Variant, extra: Record<string, unknown> = {}) {
  const view = render(buttons(variant, null, extra));
  fireEvent.click(claimButton());
  await waitFor(() => expect(claimItem).toHaveBeenCalled());
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  view.rerender(buttons(variant, ME, extra));
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
  claimItem.mockResolvedValue({ data: { claimId: "claim-1", gift: FILED } });
  releaseClaim.mockResolvedValue({ ok: true });
});

afterEach(cleanup);

describe.each(["card", "detail"] as const)("claiming from the %s", (variant) => {
  it("claims for the list's owner and occasion, and asks nothing else", async () => {
    await claim(variant);

    expect(claimItem).toHaveBeenCalledTimes(1);
    expect(claimItem).toHaveBeenCalledWith(ITEM_ID, MOM, "birthday");
  });

  it("says the gift is in the tracker and who it is for, with a way to it", async () => {
    await claim(variant);

    expect(await screen.findByText("Added to your Gift Tracker for Mom")).toBeTruthy();
    const link = screen.getByRole("link", { name: "View" }) as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe(`/gift-tracker/${RECIPIENT_ID}/${GIFT_ID}`);
  });

  it("offers no recipient to pick and no button to add it by hand", async () => {
    await claim(variant);
    await screen.findByText("Added to your Gift Tracker for Mom");

    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByText(/Select a? ?recipient/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /Add to Gift Tracker/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
  });

  it("names nobody when the tracker's name for them could not be read", async () => {
    claimItem.mockResolvedValue({ data: { claimId: "claim-1", gift: { ...FILED, recipientName: null } } });
    await claim(variant);

    expect(await screen.findByText("Added to your Gift Tracker")).toBeTruthy();
  });

  it("says the photo was not copied when the item's picture is an upload", async () => {
    await claim(variant, { photoIsPrivateUpload: true });

    expect(await screen.findByText("Photo not copied. Add your own in the Gift Tracker.")).toBeTruthy();
  });

  it("says nothing about a photo otherwise", async () => {
    await claim(variant);
    await screen.findByText("Added to your Gift Tracker for Mom");

    expect(screen.queryByText(/Photo not copied/)).toBeNull();
  });

  it("says so when the claim stands but its gift could not be filed", async () => {
    claimItem.mockResolvedValue({ data: { claimId: "claim-1", gift: null } });
    await claim(variant);

    expect(await screen.findByText("Claimed, but it could not be added to your Gift Tracker.")).toBeTruthy();
    expect(screen.queryByText(/Added to your Gift Tracker/)).toBeNull();
    expect(screen.queryByRole("link", { name: "View" })).toBeNull();
  });

  it("shows a refused claim's reason and says nothing about the tracker", async () => {
    claimItem.mockResolvedValue({ error: "somebody has already claimed that item" });
    render(buttons(variant, null));
    fireEvent.click(claimButton());

    expect(await screen.findByText("somebody has already claimed that item")).toBeTruthy();
    expect(screen.queryByText(/Gift Tracker/)).toBeNull();
  });

  it("offers no button to add an item claimed earlier by hand", () => {
    render(buttons(variant, ME));

    expect(screen.queryByRole("button", { name: /Add to Gift Tracker/i })).toBeNull();
    expect(screen.queryByText(/Gift Tracker/)).toBeNull();
  });

  it("takes the note away when the item is unclaimed", async () => {
    const view = await claim(variant);
    await screen.findByText("Added to your Gift Tracker for Mom");

    fireEvent.click(screen.getByRole("button", { name: /Unclaim/ }));
    await waitFor(() => expect(releaseClaim).toHaveBeenCalledWith(ITEM_ID));
    await waitFor(() => expect(screen.queryByText(/Added to your Gift Tracker/)).toBeNull());

    // Claimed again by hand of the page's refresh: the old note does not come back with it.
    view.rerender(buttons(variant, null));
    view.rerender(buttons(variant, ME));
    expect(screen.queryByText(/Added to your Gift Tracker/)).toBeNull();
  });
});

/**
 * Unclaiming an item marked purchased frees it for somebody else: the release takes the purchased mark off with the
 * claim (release_wishlist_claim). That gives up the record that it was bought, so the person is asked first, and only
 * then.
 */
describe.each(["card", "detail"] as const)("unclaiming a purchased item from the %s", (variant) => {
  const unclaimButton = () => screen.getByRole("button", { name: /Unclaim/ });
  let confirm: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    confirm = vi.spyOn(window, "confirm");
  });

  afterEach(() => {
    confirm.mockRestore();
  });

  it("asks first, and releases nothing when the person says no", async () => {
    confirm.mockReturnValue(false);
    render(buttons(variant, ME, { purchased: true }));

    fireEvent.click(unclaimButton());

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0][0]).toMatch(/purchased/i);
    // Nothing was sent, and nothing reads as though it had been.
    await waitFor(() => expect(unclaimButton()).toHaveProperty("disabled", false));
    expect(releaseClaim).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("releases the claim once the person says yes", async () => {
    confirm.mockReturnValue(true);
    render(buttons(variant, ME, { purchased: true }));

    fireEvent.click(unclaimButton());

    await waitFor(() => expect(releaseClaim).toHaveBeenCalledWith(ITEM_ID));
    expect(releaseClaim).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("asks nothing for an item that is not marked purchased", async () => {
    render(buttons(variant, ME, { purchased: false }));

    fireEvent.click(unclaimButton());

    await waitFor(() => expect(releaseClaim).toHaveBeenCalledWith(ITEM_ID));
    expect(confirm).not.toHaveBeenCalled();
  });
});
