export const ANNOTATION_COLORS = [
  { name: "Yellow", value: "#F5C842" },
  { name: "Green", value: "#5FC28A" },
  { name: "Orange", value: "#F59E4C" },
  { name: "Coral", value: "#F27A7A" },
  { name: "Pink", value: "#F28DC6" },
  { name: "Lavender", value: "#B69CF2" },
  { name: "Blue", value: "#6AAEF2" },
  { name: "Teal", value: "#4FC9C4" },
  { name: "Lime", value: "#B8DB5A" },
  { name: "Gray", value: "#B8C0CC" },
] as const;

export type AnnotationAction = "highlight" | "note";
export type AnnotationColors = Record<AnnotationAction, string>;

export const DEFAULT_ANNOTATION_COLORS: AnnotationColors = { highlight: "#F5C842", note: "#5FC28A" };

function storageKey(userId: string) {
  return `reader:annotation-colors:v1:${encodeURIComponent(userId)}`;
}

function isPaletteColor(value: unknown): value is string {
  return typeof value === "string" && ANNOTATION_COLORS.some((color) => color.value === value);
}

export function readAnnotationColors(userId: string): AnnotationColors {
  try {
    const entry = window.localStorage.getItem(storageKey(userId));
    if (entry === null) return DEFAULT_ANNOTATION_COLORS;
    const value: unknown = JSON.parse(entry);
    if (!value || typeof value !== "object") return DEFAULT_ANNOTATION_COLORS;
    const { highlight, note } = value as Record<string, unknown>;
    return {
      highlight: isPaletteColor(highlight) ? highlight : DEFAULT_ANNOTATION_COLORS.highlight,
      note: isPaletteColor(note) ? note : DEFAULT_ANNOTATION_COLORS.note,
    };
  } catch {
    return DEFAULT_ANNOTATION_COLORS;
  }
}

export function storeAnnotationColors(userId: string, colors: AnnotationColors) {
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(colors));
  } catch {
    // The chosen colors still apply for this visit when browser storage is unavailable.
  }
}
