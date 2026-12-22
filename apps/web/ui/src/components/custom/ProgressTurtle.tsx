export function ProgressTurtle({ progress }: { progress: number }) {
  return (
    <svg
      aria-hidden="true"
      className="progress-turtle"
      viewBox="0 0 20 14"
      style={{ left: `${progress}%` }}
    >
      <circle cx="3" cy="7.5" r="2.4" fill="var(--q-celadon)" stroke="var(--q-ink)" strokeWidth="1.1" />
      <circle cx="2.6" cy="7.3" r=".75" fill="var(--q-ink)" stroke="none" />
      <path d="M5.6 10.5A6.4 7 0 0 1 18.4 10.5Z" fill="var(--q-celadon)" stroke="var(--q-ink)" strokeWidth="1.2" />
      <path d="m12 5.6 1.9 1.1v2.2L12 10l-1.9-1.1V6.7z" fill="none" stroke="var(--q-ink)" strokeWidth="1" />
      <rect x="5" y="10" width="14" height="2.8" rx="1.4" fill="var(--q-harbor)" stroke="var(--q-ink)" strokeWidth="1" />
    </svg>
  );
}
