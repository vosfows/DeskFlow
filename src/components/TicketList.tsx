import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Filter,
  Inbox,
  MapPin,
  Menu,
  MessageSquare,
  Search,
  SlidersHorizontal,
  UserPlus,
} from 'lucide-react';
import {
  STATUS_META,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type DashboardStats,
  type Ticket,
  type User,
} from '../../shared/types';
import { formatRelativeTime } from '../utils/format';
import { Avatar, PriorityBadge, SlaBadge, StatusBadge } from './Badges';
import { Dropdown, type DropdownOption } from './Dropdown';

interface TicketListProps {
  title: string;
  subtitle?: string;
  tickets: Ticket[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  loading: boolean;
  stats: DashboardStats;
  selectedTicketId: string | null;
  currentUser: User;
  search: string;
  statusFilter: string;
  priorityFilter: string;
  sortBy: string;
  onSearchChange: (val: string) => void;
  onStatusFilterChange: (val: string) => void;
  onPriorityFilterChange: (val: string) => void;
  onSortChange: (val: string) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onSelectTicket: (ticketId: string) => void;
  onQuickClaim: (ticketId: string) => void;
  onQuickFilterUnassigned?: () => void;
  onOpenMobileMenu: () => void;
}

const STATUS_DOT_HEX: Record<string, string> = {
  new: '#0ea5e9',
  triaged: '#6366f1',
  in_progress: '#f59e0b',
  waiting_on_requester: '#a855f7',
  resolved: '#10b981',
  closed: '#94a3b8',
};

const PRIORITY_DOT_HEX: Record<string, string> = {
  urgent: '#e11d48',
  high: '#ea580c',
  medium: '#64748b',
  low: '#94a3b8',
};

export function TicketList({
  title,
  subtitle,
  tickets,
  total,
  page,
  pageSize,
  totalPages,
  loading,
  stats,
  selectedTicketId,
  currentUser,
  search,
  statusFilter,
  priorityFilter,
  sortBy,
  onSearchChange,
  onStatusFilterChange,
  onPriorityFilterChange,
  onSortChange,
  onPageChange,
  onPageSizeChange,
  onSelectTicket,
  onQuickClaim,
  onQuickFilterUnassigned,
  onOpenMobileMenu,
}: TicketListProps) {
  const canTriage = currentUser.role !== 'staff';

  const statusOptions: Array<DropdownOption<string>> = [
    { value: 'all', label: 'All Statuses' },
    { value: 'open', label: 'Open Only', dotColor: '#4f46e5' },
    ...TICKET_STATUSES.map((s) => ({
      value: s,
      label: STATUS_META[s].label,
      dotColor: STATUS_DOT_HEX[s],
    })),
  ];

  const priorityOptions: Array<DropdownOption<string>> = [
    { value: 'all', label: 'All Priorities' },
    ...TICKET_PRIORITIES.map((p) => ({
      value: p,
      label: p.charAt(0).toUpperCase() + p.slice(1),
      dotColor: PRIORITY_DOT_HEX[p],
    })),
  ];

  const sortOptions: Array<DropdownOption<string>> = [
    { value: 'updated', label: 'Recently Updated' },
    { value: 'priority', label: 'Highest Priority' },
    { value: 'sla', label: 'SLA Due Soonest' },
    { value: 'newest', label: 'Newest Created' },
    { value: 'key', label: 'Ticket Key' },
  ];

  const pageSizeOptions: Array<DropdownOption<string>> = [
    { value: '5', label: '5 / page' },
    { value: '10', label: '10 / page' },
    { value: '20', label: '20 / page' },
  ];

  const startIdx = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIdx = Math.min(total, page * pageSize);

  const pageNumbers = Array.from({ length: totalPages }, (_, i) => i + 1);

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-slate-50/70">
      {/* Header + Filter Toolbar */}
      <header className="border-b border-slate-200/80 bg-white/95 px-4 py-4 backdrop-blur-md sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={onOpenMobileMenu}
              className="cursor-pointer rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                {title}
              </h1>
              {subtitle && (
                <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-xs">
              <span className="text-slate-500">Open</span>{' '}
              <span className="font-bold text-slate-900">{stats.open}</span>
            </div>
            <button
              onClick={onQuickFilterUnassigned}
              className="cursor-pointer rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-xs transition-colors hover:border-rose-200 hover:bg-rose-50"
            >
              <span className="text-slate-500">Unassigned</span>{' '}
              <span
                className={`font-bold ${
                  stats.unassigned > 0 ? 'text-rose-600' : 'text-slate-900'
                }`}
              >
                {stats.unassigned}
              </span>
            </button>
            {stats.slaBreached > 0 && (
              <div className="flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700">
                <AlertTriangle className="h-3.5 w-3.5" />
                {stats.slaBreached} Overdue
              </div>
            )}
          </div>
        </div>

        {/* Search + Custom Dropdown Filters */}
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[210px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search key (TCK-101), title, requester, or location..."
              className="w-full rounded-xl border border-slate-200/90 bg-slate-50/80 py-1.5 pr-3 pl-9 text-sm text-slate-800 placeholder:text-slate-400 transition-all focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
            />
          </div>

          <Dropdown
            options={statusOptions}
            value={statusFilter}
            onChange={onStatusFilterChange}
            leadingIcon={<Filter className="h-3.5 w-3.5" />}
            className="w-38 sm:w-42"
          />

          <Dropdown
            options={priorityOptions}
            value={priorityFilter}
            onChange={onPriorityFilterChange}
            leadingIcon={<SlidersHorizontal className="h-3.5 w-3.5" />}
            className="w-34 sm:w-38"
          />

          <Dropdown
            options={sortOptions}
            value={sortBy}
            onChange={onSortChange}
            leadingIcon={<ArrowUpDown className="h-3.5 w-3.5" />}
            align="right"
            className="w-40 sm:w-44"
          />
        </div>
      </header>

      {/* Paginated Table / Mobile Cards */}
      <div className="flex-1 overflow-auto p-4 sm:p-6">
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
          {loading ? (
            <div className="flex h-56 items-center justify-center text-sm text-slate-400">
              Loading tickets...
            </div>
          ) : tickets.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center px-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <Inbox className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-semibold text-slate-800">
                No tickets match your filters
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Try clearing a filter or switching queues.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Data Table (md+) */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                      <th className="py-3 pr-3 pl-5">Ticket</th>
                      <th className="px-3 py-3">Queue</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-3 py-3">Priority</th>
                      <th className="px-3 py-3">Assignee</th>
                      <th className="py-3 pr-5 pl-3 text-right">SLA / Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tickets.map((t, idx) => {
                      const selected = t.id === selectedTicketId;
                      return (
                        <motion.tr
                          key={t.id}
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            delay: idx * 0.025,
                            duration: 0.2,
                            ease: 'easeOut',
                          }}
                          onClick={() => onSelectTicket(t.id)}
                          className={`group cursor-pointer transition-colors ${
                            selected
                              ? 'bg-indigo-50/80'
                              : 'hover:bg-slate-50/90'
                          }`}
                        >
                          <td className="max-w-md py-3.5 pr-3 pl-5">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-slate-500">
                                {t.ticketKey}
                              </span>
                              {t.commentCount > 0 && (
                                <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                                  <MessageSquare className="h-2.5 w-2.5" />
                                  {t.commentCount}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 truncate text-sm font-semibold text-slate-900 group-hover:text-indigo-700">
                              {t.title}
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-400">
                              <span>{t.requesterName}</span>
                              {t.location && (
                                <span className="inline-flex items-center gap-0.5 truncate">
                                  · <MapPin className="h-3 w-3" /> {t.location}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-3 py-3.5 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100/90 px-2.5 py-1 text-xs font-medium text-slate-700">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: t.queueColor }}
                              />
                              {t.queueName}
                            </span>
                          </td>

                          <td className="px-3 py-3.5 whitespace-nowrap">
                            <StatusBadge status={t.status} compact />
                          </td>

                          <td className="px-3 py-3.5 whitespace-nowrap">
                            <PriorityBadge priority={t.priority} />
                          </td>

                          <td className="px-3 py-3.5 whitespace-nowrap">
                            {t.assigneeName && t.assigneeAvatarColor ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white py-0.5 pr-2.5 pl-1 text-xs font-medium text-slate-700">
                                <Avatar
                                  name={t.assigneeName}
                                  color={t.assigneeAvatarColor}
                                  size="xs"
                                />
                                {t.assigneeName}
                              </span>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                                  Unassigned
                                </span>
                                {canTriage && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onQuickClaim(t.id);
                                    }}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 transition-colors hover:bg-indigo-100"
                                  >
                                    <UserPlus className="h-3 w-3" />
                                    Claim
                                  </button>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 pr-5 pl-3 text-right whitespace-nowrap">
                            <div className="flex flex-col items-end gap-1">
                              <SlaBadge slaDueAt={t.slaDueAt} status={t.status} />
                              <span className="text-[11px] text-slate-400">
                                {formatRelativeTime(t.updatedAt)}
                              </span>
                            </div>
                          </td>
                        </motion.tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List (< md) */}
              <ul className="divide-y divide-slate-100 md:hidden">
                {tickets.map((t) => {
                  const selected = t.id === selectedTicketId;
                  return (
                    <li
                      key={t.id}
                      onClick={() => onSelectTicket(t.id)}
                      className={`cursor-pointer p-4 transition-colors ${
                        selected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-semibold text-slate-500">
                            {t.ticketKey}
                          </span>
                          <PriorityBadge priority={t.priority} />
                          <StatusBadge status={t.status} compact />
                        </div>
                        <SlaBadge slaDueAt={t.slaDueAt} status={t.status} />
                      </div>
                      <h3 className="mt-1.5 text-sm font-semibold text-slate-900">
                        {t.title}
                      </h3>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                        <span>
                          {t.queueName} · {t.requesterName}
                        </span>
                        {t.assigneeName ? (
                          <span className="font-medium text-slate-700">
                            {t.assigneeName}
                          </span>
                        ) : canTriage ? (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onQuickClaim(t.id);
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700"
                          >
                            <UserPlus className="h-3 w-3" />
                            Claim
                          </button>
                        ) : (
                          <span className="text-rose-600">Unassigned</span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {/* Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 bg-slate-50/60 px-4 py-3 sm:px-5">
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span>
                Showing{' '}
                <strong className="font-semibold text-slate-800">
                  {startIdx}–{endIdx}
                </strong>{' '}
                of{' '}
                <strong className="font-semibold text-slate-800">{total}</strong>{' '}
                tickets
              </span>
              <Dropdown
                options={pageSizeOptions}
                value={String(pageSize)}
                onChange={(val) => onPageSizeChange(Number(val))}
                direction="up"
                size="sm"
                className="w-28"
              />
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => onPageChange(page - 1)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>

              {pageNumbers.map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => onPageChange(num)}
                  className={`h-7 min-w-[28px] cursor-pointer rounded-lg px-2 text-xs font-semibold transition-all ${
                    num === page
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  {num}
                </button>
              ))}

              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => onPageChange(page + 1)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
