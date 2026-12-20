export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const absSec = Math.floor(Math.abs(diffMs) / 1000);
  if (absSec < 60) return 'just now';
  const min = Math.floor(absSec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function formatSlaRemaining(slaDueAt: string, isTerminal: boolean): {
  label: string;
  breached: boolean;
  urgent: boolean;
} {
  if (isTerminal) {
    return { label: 'Completed', breached: false, urgent: false };
  }
  const diffMs = new Date(slaDueAt).getTime() - Date.now();
  const absMin = Math.floor(Math.abs(diffMs) / 60000);
  const hrs = Math.floor(absMin / 60);
  const mins = absMin % 60;

  if (diffMs < 0) {
    const overdue = hrs > 0 ? `${hrs}h ${mins}m overdue` : `${mins}m overdue`;
    return { label: overdue, breached: true, urgent: true };
  }
  const left = hrs > 0 ? `${hrs}h ${mins}m left` : `${mins}m left`;
  return { label: left, breached: false, urgent: hrs < 3 };
}

export function initials(name: string): string {
  return name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}
