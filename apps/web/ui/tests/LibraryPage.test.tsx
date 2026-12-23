import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FolderDialogs } from "@/library/FolderDialogs";
import { LibraryProvider } from "@/library/LibraryProvider";
import LibraryPage from "@/pages/LibraryPage";
import { folderService } from "@/service/folders.service";
import { listLibraryItems } from "@/service/library.service";
import type { LibraryItem, ReadingFolder } from "@/types/library";

vi.mock("@/service/library.service");
vi.mock("@/service/folders.service");

const items = ["A", "B"].map((title, i) => ({
  title, id: title, domain: "example.com", type: "article", state: "finished",
  createdAt: "2026-01-0" + (i + 1), lastOpenedAt: null, readingProgress: 100,
} satisfies LibraryItem));
const folders = ["Research", "School"].map(name => ({
  name, id: name, readingIds: ["A"], color: "teal", createdAt: "", updatedAt: "",
} satisfies ReadingFolder));

function open(path = "/library?view=folders") {
  render(<MemoryRouter initialEntries={[path]}><LibraryProvider><FolderDialogs><LibraryPage /></FolderDialogs></LibraryProvider></MemoryRouter>);
}

beforeEach(() => {
  vi.mocked(listLibraryItems).mockResolvedValue(items);
  vi.mocked(folderService.list).mockResolvedValue(folders);
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("keeps the Library heading, totals and folder action across views", async () => {
  open("/library");
  const totals = await screen.findByText("2 folders · 2 readings");
  const title = screen.getByRole("heading", { name: "Library", level: 1 });
  const create = screen.getByRole("button", { name: "New folder" });
  expect(screen.getByRole("link", { name: "By status" })).toHaveAttribute("aria-current", "page");
  fireEvent.click(screen.getByRole("link", { name: "By folder" }));
  expect(screen.getByRole("link", { name: "By folder" })).toHaveAttribute("aria-current", "page");
  expect(title).toBeVisible();
  expect(totals).toBeVisible();
  expect(create).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Reading folders" })).toBeNull();
  expect(screen.getByRole("heading", { name: "My folders", level: 2 })).toBeVisible();
});

it("shows the favicon beside the title without displaying the domain", async () => {
  open("/library");
  const title = await screen.findByRole("heading", { name: "A" });
  expect(title.querySelector("img")).toHaveAttribute("src", "https://example.com/favicon.ico");
  expect(screen.queryAllByText("example.com")).toHaveLength(0);
});

it("opens the original article separately from the reader, even if the favicon fails", async () => {
  const url = "https://example.com/story?q=1";
  vi.mocked(listLibraryItems).mockResolvedValue([
    { ...items[0], url },
    { ...items[1], url: "javascript:alert(1)" },
  ]);
  open("/library");
  const source = await screen.findByRole("link", { name: /Open original article/ });
  expect(source).toHaveAttribute("href", url);
  expect(source).toHaveAttribute("target", "_blank");
  expect(source).toHaveAttribute("rel", "noopener noreferrer");
  fireEvent.error(source.querySelector("img")!);
  expect(source.querySelector("svg")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "A" })).toHaveAttribute("href", "/library/read/A");
});

it("positions the reader turtle at the saved reading percentage", async () => {
  vi.mocked(listLibraryItems).mockResolvedValue([{ ...items[0], state: "reading", readingProgress: 37 }]);
  open("/library");
  const bar = await screen.findByRole("progressbar", { name: "Reading progress for A" });
  const turtle = bar.parentElement?.querySelector("svg.progress-turtle");
  expect(turtle).toHaveStyle({ left: "37%" });
  expect(turtle).toHaveAttribute("aria-hidden", "true");
});

it.each(["/library", "/library?view=folders&folder=unfiled"])("shows total time for Read Later and remaining time for Reading in %s", async path => {
  vi.mocked(folderService.list).mockResolvedValue([]);
  vi.mocked(listLibraryItems).mockResolvedValue([
    { ...items[0], state: "not_started", estimatedReadingMinutes: 2 },
    { ...items[1], estimatedReadingMinutes: 2, estimatedRemainingMinutes: 3 },
    { ...items[0], id: "D", state: "reading", readingProgress: 60, estimatedReadingMinutes: 10, estimatedRemainingMinutes: 4 },
    { ...items[0], id: "C", state: "not_started", estimatedReadingMinutes: null },
  ]);
  open(path);
  expect(await screen.findByText("2 min read")).toBeVisible();
  expect(screen.getByText("4 min left")).toBeVisible();
  expect(screen.queryByText(/0 min read|3 min left/)).toBeNull();
});

it.each(["unfiled", "Research"])("labels every reading by status in %s", async folder => {
  vi.mocked(listLibraryItems).mockResolvedValue([
    { ...items[0], state: "reading", readingProgress: 0 },
    items[1],
    { ...items[0], id: "C", title: "C", state: "not_started", readingProgress: 0 },
  ]);
  vi.mocked(folderService.list).mockResolvedValue(folder === "unfiled" ? [] : [
    { ...folders[0], readingIds: ["A", "B", "C"] },
  ]);
  open("/library?view=folders&folder=" + folder);
  expect(await screen.findByText("In progress")).toHaveAttribute("data-state", "reading");
  expect(screen.getByText("Finished")).toHaveAttribute("data-state", "finished");
  expect(screen.getByText("Read Later")).toHaveAttribute("data-state", "not_started");
});

it("counts each reading once and only searches named folders", async () => {
  open();
  expect(await screen.findByText("2 folders · 2 readings")).toBeVisible();
  expect(screen.getAllByText("1 reading · 1 finished")).toHaveLength(2);
  fireEvent.click(screen.getByText("Grid"));
  fireEvent.click(screen.getByText("List"));
  expect(screen.getByText("List")).toHaveAttribute("aria-pressed", "true");
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "unknown" } });
  expect(screen.getByText("No folders match your search.")).toBeVisible();
  fireEvent.click(screen.getByText("Unfiled readings"));
  expect(screen.getByText("B")).toBeVisible();
  expect(screen.queryByText("A")).toBeNull();
  fireEvent.click(screen.getByText("Back to all folders"));
  fireEvent.click(screen.getByText("School"));
  expect(screen.getByText("A")).toBeVisible();
});

it("keeps sorting on the status board when folders fail", async () => {
  vi.mocked(folderService.list).mockRejectedValue(new Error());
  open("/library");
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getAllByRole("combobox")).toHaveLength(1);
  fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "oldest" } });
  expect(screen.getAllByRole("link", { name: /^[AB]$/ })[0]).toHaveTextContent("A");
});

it("returns from a missing folder and refreshes memberships on focus", async () => {
  vi.mocked(listLibraryItems).mockResolvedValueOnce(items.slice(0, 1));
  open("/library?view=folders&folder=gone");
  expect(await screen.findByText("My folders")).toBeVisible();
  expect(screen.queryByText("Unfiled readings")).toBeNull();
  fireEvent.focus(window);
  expect(await screen.findByText("Unfiled readings")).toBeVisible();
});

it("validates names and retains selections across pages, search and failed saves", async () => {
  vi.mocked(listLibraryItems).mockResolvedValue(Array.from({ length: 11 }, (_, i) => ({
    ...items[0], id: String(i), title: "Reading " + i,
  })));
  vi.mocked(folderService.create).mockRejectedValueOnce(new TypeError()).mockResolvedValue({ ...folders[0], id: "Work", name: "Work", readingIds: ["0", "10"] });
  open();
  fireEvent.click(await screen.findByText("New folder"));
  const input = await screen.findByLabelText("Folder name");
  const submit = screen.getByText("Create folder");
  fireEvent.change(input, { target: { value: "  " } });
  expect(submit).toBeDisabled();
  fireEvent.change(input, { target: { value: " school " } });
  expect(submit).toBeDisabled();
  fireEvent.change(input, { target: { value: " Work " } });
  fireEvent.click(screen.getByLabelText("Reading 0"));
  fireEvent.click(screen.getByText("Next"));
  fireEvent.click(screen.getByLabelText("Reading 10"));
  fireEvent.change(screen.getByLabelText("Search your library"), { target: { value: "Reading 0" } });
  expect(screen.getByLabelText("Reading 0")).toBeChecked();
  fireEvent.click(submit);
  expect(await screen.findByRole("alert")).toHaveTextContent("Check your connection");
  expect(folderService.create).toHaveBeenCalledWith("Work", ["0", "10"]);
  expect(input).toHaveValue(" Work ");
  fireEvent.click(submit);
  expect(await screen.findByText("My folders")).toBeVisible();
});

it("opens an empty folder and saves new membership", async () => {
  vi.mocked(folderService.list).mockResolvedValue([{ ...folders[0], readingIds: [] }]);
  vi.mocked(folderService.manageReadings).mockResolvedValue({ id: "Research", readingIds: ["A"] });
  open("/library?view=folders&folder=Research");
  expect(await screen.findByText("No readings yet.")).toBeVisible();
  expect(screen.getByText("0 readings · 0 finished")).toBeVisible();
  expect(screen.queryByLabelText("Sort")).toBeNull();
  fireEvent.click(screen.getByText("Add readings"));
  fireEvent.click(await screen.findByLabelText("A"));
  fireEvent.click(screen.getByText("Save changes"));
  expect(await screen.findByRole("link", { name: "A" })).toBeVisible();
  expect(screen.getByLabelText("Sort")).toBeVisible();
  expect(folderService.manageReadings).toHaveBeenCalledWith("Research", ["A"]);
});

it("confirms folder deletion and leaves its readings in the Library", async () => {
  vi.mocked(folderService.remove).mockResolvedValue({ id: folders[0].id });
  open();
  fireEvent.click(await screen.findByLabelText("Folder actions for Research"));
  fireEvent.click(await screen.findByText("Delete folder"));
  expect(await screen.findByText(/will stay in your Library/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Delete folder" }));
  expect(await screen.findByText("1 folder · 2 readings")).toBeVisible();
  expect(folderService.remove).toHaveBeenCalledWith("Research");
});

it("moves a reading into two folders and returns it to Unfiled on final removal", async () => {
  vi.mocked(folderService.list).mockResolvedValue(folders.map(folder => ({ ...folder, readingIds: [] })));
  vi.mocked(folderService.assign).mockImplementation(async (resourceId, folderIds) => ({ resourceId, folderIds }));
  open("/library");
  fireEvent.click(await screen.findByLabelText("Actions for A"));
  fireEvent.click(await screen.findByText("Move to folder…"));
  fireEvent.click(await screen.findByLabelText("Research"));
  fireEvent.click(screen.getByLabelText("School"));
  fireEvent.click(screen.getByText("Save"));
  await screen.findByRole("link", { name: "By folder" });
  fireEvent.click(screen.getByText("By folder"));
  expect(folderService.assign).toHaveBeenCalledWith("A", ["Research", "School"]);
  for (const folder of folders) {
    fireEvent.click(screen.getByText(folder.name));
    fireEvent.click(screen.getByLabelText("Actions for A"));
    fireEvent.click(await screen.findByText("Remove from this folder"));
    expect(await screen.findByText("No readings yet.")).toBeVisible();
    fireEvent.click(screen.getByText("Back to all folders"));
  }
  expect(folderService.assign).toHaveBeenLastCalledWith("A", []);
  fireEvent.click(screen.getByText("Unfiled readings"));
  expect(screen.getByText("2 readings · 2 finished")).toBeVisible();
});

it("opens the folder checklist with saved memberships and preselects the reading on creation", async () => {
  open("/library");
  fireEvent.click(await screen.findByLabelText("Actions for A"));
  fireEvent.click(await screen.findByText("Move to folder…"));
  expect(await screen.findByLabelText("Research")).toBeChecked();
  fireEvent.click(screen.getByText("New folder…"));
  expect(await screen.findByLabelText("A")).toBeChecked();
  expect(screen.getByLabelText("B")).not.toBeChecked();
});

it("updates the folder name and color across views without replacing its readings", async () => {
  const renamed = { ...folders[0], name: "Writing" };
  vi.mocked(folderService.update).mockResolvedValueOnce(renamed).mockResolvedValueOnce({ ...renamed, color: "heather" });
  open();
  fireEvent.click(await screen.findByLabelText("Folder actions for Research"));
  fireEvent.click(await screen.findByText("Rename folder"));
  fireEvent.change(await screen.findByLabelText("Folder name"), { target: { value: "  Writing " } });
  fireEvent.click(screen.getByText("Save changes"));
  fireEvent.click(await screen.findByLabelText("Folder actions for Writing"));
  expect(screen.getByText("School")).toBeInTheDocument();
  expect(folderService.update).toHaveBeenCalledWith("Research", { name: "Writing" });
  fireEvent.click(await screen.findByText("Change color"));
  fireEvent.click(await screen.findByLabelText("heather"));
  fireEvent.click(screen.getByText("Save changes"));
  const link = (await screen.findByText("Writing")).closest("a")!;
  expect(link.querySelector("svg")).toHaveAttribute("data-folder-color", "heather");
  expect(folderService.update).toHaveBeenCalledWith("Research", { color: "heather" });
});

it("distinguishes empty folders from populated ones in the list and picker", async () => {
  vi.mocked(folderService.list).mockResolvedValue([
    { ...folders[0], color: "celadon", readingIds: ["A", "B"] },
    { ...folders[1], color: "harbor", readingIds: [] },
  ]);
  vi.mocked(listLibraryItems).mockResolvedValue([items[0], { ...items[1], state: "reading" }]);
  open();
  const populated = (await screen.findByText("Research")).closest("a")!;
  const empty = screen.getByText("School").closest("a")!;
  expect(populated.querySelector("svg")).toHaveAttribute("data-filled", "true");
  expect(populated.querySelector(".folder-track > span")).toHaveStyle({ width: "50%" });
  expect(empty.querySelector("svg")).toHaveAttribute("data-filled", "false");
  expect(empty.querySelector(".folder-track")).toBeNull();
  expect(empty).toHaveTextContent("0 readings");
  fireEvent.click(populated);
  fireEvent.click(screen.getByLabelText("Actions for A"));
  fireEvent.click(await screen.findByText("Move to folder…"));
  const checked = (await screen.findByLabelText("Research")).closest("label")!;
  const unchecked = screen.getByLabelText("School").closest("label")!;
  expect(checked).toHaveTextContent("Research2");
  expect(unchecked).toHaveTextContent("School0");
  expect(checked.querySelector("svg")).toHaveAttribute("data-folder-color", "celadon");
  expect(unchecked.querySelector("svg")).toHaveAttribute("data-folder-color", "harbor");
  expect(checked.querySelector("svg")?.innerHTML).toBe(populated.querySelector("svg")!.innerHTML);
  expect(unchecked.querySelector("svg")?.innerHTML).toBe(empty.querySelector("svg")!.innerHTML);
});
