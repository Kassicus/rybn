// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

/**
 * Deleting a gift from its card. The server refuses a gift whose item is still claimed, and the card has to say so:
 * it used to ignore the answer, stay dimmed and report the gift gone. The actions are mocked.
 */

const deleteGift = vi.fn();
vi.mock("@/lib/actions/gift-tracking", () => ({
  deleteGift: (...a: unknown[]) => deleteGift(...a),
  updateGiftStatus: vi.fn(async () => ({})),
}));

const { GiftCard } = await import("./GiftCard");

const GIFT = {
  id: "bbbbbbbb-0000-4000-8000-000000000001",
  recipient_id: "f0e1d2c3-0001-4c00-8000-000000000001",
  name: "Le Creuset Dutch oven",
  description: null,
  photo_url: null,
  product_link: null,
  price: null,
  status: "planned" as const,
  occasion: null,
};
const REFUSAL = "You still have this item claimed. Unclaim it on their wishlist first.";

const onDelete = vi.fn();

/** Opens the card's menu and presses Delete, answering the browser's "are you sure" with yes. */
function pressDelete() {
  const view = render(<GiftCard gift={GIFT} onDelete={onDelete} />);
  fireEvent.click(view.container.querySelector("button")!);
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  deleteGift.mockResolvedValue({ success: true });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("deleting a gift from its card", () => {
  it("asks the server to delete it, and reports it gone", async () => {
    pressDelete();

    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
    expect(deleteGift).toHaveBeenCalledWith(GIFT.id);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the reason when the server refuses, and does not report it gone", async () => {
    deleteGift.mockResolvedValue({ error: REFUSAL });
    pressDelete();

    expect((await screen.findByRole("alert")).textContent).toBe(REFUSAL);
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("is shown as it was again after a refusal: not dimmed, and its menu closed", async () => {
    deleteGift.mockResolvedValue({ error: REFUSAL });
    const view = pressDelete();
    await screen.findByRole("alert");

    expect((view.container.firstChild as HTMLElement).className).not.toContain("opacity-50");
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  });

  it("clears an earlier reason when deleting is tried again", async () => {
    deleteGift.mockResolvedValueOnce({ error: REFUSAL });
    const view = pressDelete();
    await screen.findByRole("alert");

    fireEvent.click(view.container.querySelector("button")!);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does nothing when the person answers no", () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    pressDelete();

    expect(deleteGift).not.toHaveBeenCalled();
  });
});
