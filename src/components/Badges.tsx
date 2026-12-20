import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Flame,
  Minus,
} from 'lucide-react';
import {
  STATUS_META,
  type TicketPriority,
  type TicketStatus,
} from '../../shared/types';
import { formatSlaRemaining, initials } from '../utils/format';

const STATUS_STYLES: Record<TicketStatus, string> = {
  new: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  triaged: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
  in_progress: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  waiting_on_requester: 'bg-purple-50 text-purple-700 ring-purple-600/20',
  resolved: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  closed: 'bg-slate-100 text-slate-600 ring-slate-500/20',
};

const STATUS_DOTS: Record<TicketStatus, string> = {
  new: 'bg-sky-500',
  triaged: 'bg-indigo-500',
  in_progress: 'bg-amber-500',
  waiting_on_requester: 'bg-purple-500',
  resolved: 'bg-emerald-500',
  closed: 'bg-slate-400',
};

export function StatusBadge({
  status,
  compact = false,
}: {
  status: TicketStatus;
  compact?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_STYLES[status]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOTS[status]}`} />
      {compact ? STATUS_META[status].shortLabel : STATUS_META[status].label}
    </span>
  );
}

const PRIORITY_CONFIG: Record<
  TicketPriority,
  { label: string; className: string; Icon: typeof Flame }
> = {
  urgent: {
    label: 'Urgent',
    className: 'bg-rose-50 text-rose-700 ring-rose-600/20',
    Icon: Flame,
  },
  high: {
    label: 'High',
    className: 'bg-orange-50 text-orange-700 ring-orange-600/20',
    Icon: ArrowUp,
  },
  medium: {
    label: 'Medium',
    className: 'bg-slate-100 text-slate-700 ring-slate-500/20',
    Icon: Minus,
  },
  low: {
    label: 'Low',
    className: 'bg-slate-50 text-slate-500 ring-slate-400/20',
    Icon: ArrowDown,
  },
};

export function PriorityBadge({ priority }: { priority: TicketPriority }) {
  const { label, className, Icon } = PRIORITY_CONFIG[priority];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${className}`}
    >
      <Icon className="h-3 w-3" />
      {label}
    </span>
  );
}

export function SlaBadge({
  slaDueAt,
  status,
}: {
  slaDueAt: string;
  status: TicketStatus;
}) {
  const isTerminal = STATUS_META[status].isTerminal;
  const { label, breached, urgent } = formatSlaRemaining(slaDueAt, isTerminal);

  if (isTerminal) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
        <CheckCircle2 className="h-3.5 w-3.5" />
        {label}
      </span>
    );
  }

  if (breached) {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-1.5 py-0.5 text-xs font-medium text-rose-700">
        <AlertCircle className="h-3.5 w-3.5" />
        {label}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 text-xs ${
        urgent ? 'font-medium text-amber-700' : 'text-slate-500'
      }`}
    >
      <Clock className="h-3.5 w-3.5" />
      {label}
    </span>
  );
}

export function Avatar({
  name,
  color,
  size = 'sm',
}: {
  name: string;
  color: string;
  size?: 'xs' | 'sm' | 'md';
}) {
  const sizeClass =
    size === 'xs'
      ? 'h-5 w-5 text-[10px]'
      : size === 'md'
        ? 'h-8 w-8 text-xs'
        : 'h-6 w-6 text-[11px]';

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${sizeClass}`}
      style={{ backgroundColor: color }}
      title={name}
    >
      {initials(name)}
    </span>
  );
}
