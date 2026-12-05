// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { taggableOccasions } from "@/lib/occasions/taggable";
import { IDS, SAM, world } from "@/lib/mobile/test-shopping";
import { ItemOccasionPicker } from "./ItemOccasionPicker";

/**
 * The boxes an item form offers for what the item is for. The picker holds nothing itself: it draws the choices and
 * the ticks it is given, and hands back the ticks as they would be after a click. These render the real component with
 * what the test world offers Sam: his own birthday (no row yet) and Christmas 2026 (a date of Rivera Family).
 */

const CHOICES = taggableOccasions(world().upcoming, SAM);
const box = (name: RegExp) => screen.getByRole("checkbox", { name }) as HTMLInputElement;

afterEach(cleanup);

describe("ItemOccasionPicker", () => {
  it("offers each choice as a box, with its date and a group date's group", () => {
    render(<ItemOccasionPicker choices={CHOICES} tickedKeys={[]} onChange={vi.fn()} />);

    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    expect(box(/^Sam Rivera's Birthday/).closest("label")?.textContent).toBe("Sam Rivera's BirthdayNovember 30th");
    expect(box(/^Christmas 2026/).closest("label")?.textContent).toBe("Christmas 2026December 25th · Rivera Family");
  });

  it("shows ticked exactly the choices whose keys it is given", () => {
    render(<ItemOccasionPicker choices={CHOICES} tickedKeys={[IDS.xmas]} onChange={vi.fn()} />);

    expect(box(/^Christmas 2026/).checked).toBe(true);
    expect(box(/^Sam Rivera's Birthday/).checked).toBe(false);
  });

  it("hands back the ticks with the clicked choice added, in the order the choices are offered", () => {
    const onChange = vi.fn();
    render(<ItemOccasionPicker choices={CHOICES} tickedKeys={[IDS.xmas]} onChange={onChange} />);

    fireEvent.click(box(/^Sam Rivera's Birthday/));

    expect(onChange).toHaveBeenCalledWith(["birthday", IDS.xmas]);
  });

  it("hands back the ticks without a ticked choice that is clicked", () => {
    const onChange = vi.fn();
    render(<ItemOccasionPicker choices={CHOICES} tickedKeys={["birthday", IDS.xmas]} onChange={onChange} />);

    fireEvent.click(box(/^Christmas 2026/));

    expect(onChange).toHaveBeenCalledWith(["birthday"]);
  });

  it("says they are loading while the choices are not known, and offers no box", () => {
    render(<ItemOccasionPicker choices={null} tickedKeys={[]} onChange={vi.fn()} />);

    expect(screen.getByText("Loading your dates…")).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("says where to add a date when there is nothing to choose from", () => {
    render(<ItemOccasionPicker choices={[]} tickedKeys={[]} onChange={vi.fn()} />);

    expect(
      screen.getByText("No dates coming up. Add your birthday in your profile, or a date to one of your groups.")
    ).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("says so when the choices could not be loaded, and that the item can still be saved", () => {
    render(<ItemOccasionPicker choices={null} failed tickedKeys={[]} onChange={vi.fn()} />);

    expect(
      screen.getByText("Couldn't load your dates. You can still save, and tag this item from your wishlist.")
    ).toBeTruthy();
    expect(screen.queryByText("Loading your dates…")).toBeNull();
  });
});
