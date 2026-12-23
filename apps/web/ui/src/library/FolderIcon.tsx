import type { FolderColor } from "@/types/library";

interface FolderIconProps {
  color?: FolderColor;
  filled?: boolean;
  className?: string;
}

export function FolderIcon({ color, filled = false, className }: FolderIconProps) {
  const back = "color-mix(in srgb, currentColor 18%, var(--q-surface))";
  const front = "color-mix(in srgb, currentColor 36%, var(--q-surface))";
  return (
    <svg aria-hidden="true" className={className} data-folder-color={color ?? "harbor"} data-filled={filled}
      viewBox="0 0 32 32" fill={back} stroke="currentColor" strokeWidth="1" strokeLinejoin="round" strokeLinecap="round">
      {!color ? (
        <>
          <path d="M1 18 6.5 8h19L31 18v8H1Z" />
          <path d="M1 18h9l2.5 3.5h7L22 18h9v8a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2Z" fill={front} />
        </>
      ) : (
        <>
          <path d="M1 24V9a2 2 0 0 1 2-2h8l3 3h14a2 2 0 0 1 2 2v12Z" />
          {filled && (
            <g fill="var(--q-surface)" strokeWidth=".7">
              <rect x="14" y="5" width="11" height="15" rx="1" transform="rotate(8 20 12)" />
              <g transform="rotate(-8 13 12)">
                <rect x="7" y="5" width="11" height="15" rx="1" />
                <path d="M10 10h5m-5 3h4" />
              </g>
            </g>
          )}
          <path d="M1 24 2 16q.3-2 2.5-2h25q2 0 1.6 2l-2.4 9q-.5 2-2.5 2H3q-2 0-2-3Z" fill={front} />
        </>
      )}
    </svg>
  );
}
