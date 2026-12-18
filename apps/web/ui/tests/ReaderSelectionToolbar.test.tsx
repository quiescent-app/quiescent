import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ReaderSelectionToolbar } from "../src/components/reader/ReaderSelectionToolbar";
import { DEFAULT_ANNOTATION_COLORS, readAnnotationColors, storeAnnotationColors } from "../src/utils/annotationColorStorage";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function renderToolbar(colors = DEFAULT_ANNOTATION_COLORS) {
  const onColorChange = vi.fn();
  render(
    <ReaderSelectionToolbar
      style={{}}
      colors={colors}
      disabled={false}
      onHighlight={vi.fn()}
      onAddNote={vi.fn()}
      onColorChange={onColorChange}
    />,
  );
  return onColorChange;
}

describe("ReaderSelectionToolbar", () => {
  it("lets the reader pick a highlight color or reset it to the default", () => {
    const onColorChange = renderToolbar({ highlight: "#6AAEF2", note: "#5FC28A" });

    fireEvent.click(screen.getByRole("button", { name: "Change highlight color" }));
    expect(screen.getByRole("button", { name: "Blue" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Coral" }));
    expect(onColorChange).toHaveBeenCalledWith("highlight", "#F27A7A");

    fireEvent.click(screen.getByRole("button", { name: "Default" }));
    expect(onColorChange).toHaveBeenCalledWith("highlight", "#F5C842");
  });

  it("warns when highlight and note share a color", () => {
    renderToolbar({ highlight: "#5FC28A", note: "#5FC28A" });
    fireEvent.click(screen.getByRole("button", { name: "Change note color" }));
    expect(screen.getByText("Highlight and note use the same color.")).toBeInTheDocument();
  });
});

describe("annotation color storage", () => {
  it("remembers each user's colors and ignores colors outside the palette", () => {
    storeAnnotationColors("user-1", { highlight: "#B69CF2", note: "#F28DC6" });
    expect(readAnnotationColors("user-1")).toEqual({ highlight: "#B69CF2", note: "#F28DC6" });
    expect(readAnnotationColors("user-2")).toEqual(DEFAULT_ANNOTATION_COLORS);

    window.localStorage.setItem("reader:annotation-colors:v1:user-3", JSON.stringify({ highlight: "red" }));
    expect(readAnnotationColors("user-3")).toEqual(DEFAULT_ANNOTATION_COLORS);
  });
});
