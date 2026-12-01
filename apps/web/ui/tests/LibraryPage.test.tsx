import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import LibraryPage from "../src/pages/LibraryPage";
import { listLibraryItems } from "../src/service/library.service";

vi.mock("../src/service/library.service", () => ({ listLibraryItems: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("shows all three status columns when the Library is empty", async () => {
  vi.mocked(listLibraryItems).mockResolvedValueOnce([]);
  render(<LibraryPage />);

  const reading = await screen.findByRole("region", { name: "Reading" });
  expect(within(reading).getByText(/Nothing in progress/)).toBeVisible();
  const readLater = screen.getByRole("region", { name: "Read Later" });
  expect(within(readLater).getByText(/Nothing saved for later/)).toBeVisible();
  const finished = screen.getByRole("region", { name: "Finished" });
  expect(within(finished).getByText(/Nothing finished yet/)).toBeVisible();
  expect(screen.getAllByLabelText("0 items")).toHaveLength(3);
  for (const name of ["Sort", "Type", "Source"]) {
    expect(screen.getByRole("combobox", { name })).toBeVisible();
  }
});
