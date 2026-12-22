import { Check, ChevronDown, Highlighter, MessageSquarePlus, type LucideIcon } from "lucide-react";
import { useState, type CSSProperties } from "react";

import {
  ANNOTATION_COLORS, DEFAULT_ANNOTATION_COLORS,
  type AnnotationAction, type AnnotationColors,
} from "@/utils/annotationColorStorage";

const ACTIONS: { action: AnnotationAction; label: string; icon: LucideIcon; pickerLabel: string }[] = [
  { action: "highlight", label: "Highlight", icon: Highlighter, pickerLabel: "Change highlight color" },
  { action: "note", label: "Add note", icon: MessageSquarePlus, pickerLabel: "Change note color" },
];

export function ReaderSelectionToolbar({ style, colors, disabled, onHighlight, onAddNote, onColorChange }: {
  style: CSSProperties;
  colors: AnnotationColors;
  disabled: boolean;
  onHighlight: () => void;
  onAddNote: () => void;
  onColorChange: (action: AnnotationAction, color: string) => void;
}) {
  const [picker, setPicker] = useState<AnnotationAction | null>(null);
  const sameColor = colors.highlight === colors.note;

  return (
    <div
      role="toolbar"
      aria-label="Text selection actions"
      className="reader-selection-toolbar q-selection-actions fixed z-50 flex -translate-x-1/2 items-center gap-0.5 rounded-lg bg-library-foreground p-1 text-library-background shadow-xl"
      style={style}
      onMouseDown={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === "Escape" && picker) {
          event.stopPropagation();
          setPicker(null);
        }
      }}
    >
      {ACTIONS.map(({ action, label, icon: Icon, pickerLabel }, index) => (
        <div key={action} className={`relative flex items-center ${index > 0 ? "border-l border-library-background/20 pl-0.5" : ""}`}>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm hover:bg-library-background/10 focus-visible:outline-2 focus-visible:outline-offset-2"
            disabled={disabled}
            onClick={action === "highlight" ? onHighlight : onAddNote}
          >
            <span className="flex flex-col items-center gap-0.5">
              <Icon aria-hidden="true" className="size-4" />
              <span aria-hidden="true" className="h-[3px] w-[17px] rounded-full" style={{ background: colors[action] }} />
            </span>
            {label}
          </button>
          <button
            type="button"
            aria-label={pickerLabel}
            aria-haspopup="dialog"
            aria-expanded={picker === action}
            className={`grid h-8 w-6 place-items-center rounded-md hover:bg-library-background/10 focus-visible:outline-2 focus-visible:outline-offset-2 ${picker === action ? "bg-library-background/15" : ""}`}
            onClick={() => setPicker((open) => open === action ? null : action)}
          >
            <ChevronDown aria-hidden="true" className="size-3.5" />
          </button>
          {picker === action && (
            <div
              role="dialog"
              aria-label={pickerLabel}
              className="reader-color-picker absolute left-0 top-full z-10 mt-2 w-max max-w-[18rem] rounded-lg border border-library-border bg-library-background p-3 text-library-foreground shadow-xl"
            >
              <div className="grid grid-cols-5 gap-2">
                {ANNOTATION_COLORS.map((color) => {
                  const selected = colors[action] === color.value;
                  return (
                    <button
                      key={color.value}
                      type="button"
                      aria-label={color.name}
                      aria-pressed={selected}
                      className={`grid size-[30px] place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 ${selected ? "ring-2 ring-library-foreground ring-offset-2 ring-offset-library-background" : ""}`}
                      style={{ background: color.value }}
                      onClick={() => onColorChange(action, color.value)}
                    >
                      {selected && <Check aria-hidden="true" className="size-4 text-[#1b2430]" />}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="mt-2 text-sm underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2"
                onClick={() => onColorChange(action, DEFAULT_ANNOTATION_COLORS[action])}
              >
                Default
              </button>
              {sameColor && <p role="status" className="mt-1 text-xs text-library-muted-foreground">Highlight and note use the same color.</p>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
