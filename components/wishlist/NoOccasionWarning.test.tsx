// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { NoOccasionWarning } from "./NoOccasionWarning";

/**
 * The question an item form asks before saving an item that is tagged for no occasion. It decides nothing: it shows
 * the question and reports which answer was given.
 */

afterEach(cleanup);

const open = () => {
  const onChoose = vi.fn();
  const onSaveAnyway = vi.fn();
  render(<NoOccasionWarning saveAnyway="Add anyway" onChoose={onChoose} onSaveAnyway={onSaveAnyway} />);
  return { onChoose, onSaveAnyway };
};

describe("NoOccasionWarning", () => {
  it("is a question in front of the page, named by its heading and described by its sentence", () => {
    open();

    const dialog = screen.getByRole("alertdialog", { name: "No occasion picked" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    const described = document.getElementById(dialog.getAttribute("aria-describedby") ?? "");
    expect(described?.textContent).toMatch(/holiday or occasion/);
  });

  it("starts on the answer that changes nothing", () => {
    open();

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Pick one" }));
  });

  it("reports the choice to go back and pick one, and saves nothing", () => {
    const { onChoose, onSaveAnyway } = open();

    fireEvent.click(screen.getByRole("button", { name: "Pick one" }));

    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onSaveAnyway).not.toHaveBeenCalled();
  });

  it("reports the choice to save as it is, under the words it was given", () => {
    const { onChoose, onSaveAnyway } = open();

    fireEvent.click(screen.getByRole("button", { name: "Add anyway" }));

    expect(onSaveAnyway).toHaveBeenCalledTimes(1);
    expect(onChoose).not.toHaveBeenCalled();
  });

  it("takes Escape as going back, never as saving", () => {
    const { onChoose, onSaveAnyway } = open();

    fireEvent.keyDown(screen.getByRole("button", { name: "Pick one" }), { key: "Escape" });

    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onSaveAnyway).not.toHaveBeenCalled();
  });
});
