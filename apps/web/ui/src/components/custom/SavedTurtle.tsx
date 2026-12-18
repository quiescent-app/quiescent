interface SavedTurtleProps {
  size: number;
  walking?: boolean;
  className?: string;
}

export function SavedTurtle({ size, walking = false, className }: SavedTurtleProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <g fill="var(--saved-turtle-shell)" stroke="currentColor" strokeLinejoin="round">
        {walking && (
          <g fill="var(--saved-turtle-feet)" strokeWidth="0.8">
            <ellipse cx="7" cy="16.4" rx="1.5" ry="1.15" />
            <ellipse cx="16.8" cy="16.4" rx="1.5" ry="1.15" />
          </g>
        )}
        <circle cx="3.6" cy="10" r="2.9" />
        <circle cx="2.9" cy="9.5" r="0.95" fill="currentColor" stroke="none" />
        <path d="M5 15C5.3 8 8.2 5.5 12 5.5S18.7 8 19 15Z" strokeWidth="1.1" />
        {walking ? (
          <path d="m9.6 10.6 1.2-2.08h2.4l1.2 2.08-1.2 2.08h-2.4Zm0 0H7.2L6 12.68l1.2 2.08m3.6-2.08-1.2 2.08m4.8-4.16h2.4l1.2 2.08-1.2 2.08m-3.6-2.08 1.2 2.08" fill="none" strokeWidth="0.75" />
        ) : (
          <path d="M14.4 10.6 13.2 12.68H10.8L9.6 10.6l1.2-2.08h2.4Z" fill="none" strokeWidth="0.9" />
        )}
        <rect x="4.2" y="14.2" width="15.3" height="2.2" rx="1.1" fill="var(--saved-turtle-feet)" strokeWidth="0.8" />
      </g>
    </svg>
  );
}
