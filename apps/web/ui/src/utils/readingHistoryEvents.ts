export const readingHistoryChanged = "quiescent:reading-history-changed";

export function notifyReadingHistoryChanged() {
  window.dispatchEvent(new Event(readingHistoryChanged));
}
