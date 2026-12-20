import { motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Inbox,
  Menu,
  Plus,
  ShieldAlert,
  UserX,
  Users,
} from 'lucide-react';
import {
  STATUS_META,
  type DashboardAnalytics,
  type TicketStatus,
  type User,
} from '../../shared/types';
import { formatRelativeTime } from '../utils/format';
import { Avatar, PriorityBadge, SlaBadge, StatusBadge } from './Badges';
import type { SmartView } from './Sidebar';

interface DashboardViewProps {
  analytics: DashboardAnalytics | null;
  loading: boolean;
  currentUser: User;
  onNavigateView: (view: SmartView) => void;
  onSelectTicket: (ticketId: string) => void;
  onOpenNewTicket: () => void;
  onOpenMobileMenu: () => void;
}

const STATUS_BAR_COLORS: Record<TicketStatus, string> = {
  new: 'bg-sky-500',
  triaged: 'bg-indigo-500',
  in_progress: 'bg-amber-500',
  waiting_on_requester: 'bg-purple-500',
  resolved: 'bg-emerald-500',
  closed: 'bg-slate-400',
};

const cardVariants = {
  hidden: { opacity: 0, y: 12 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.05, duration: 0.28, ease: [0.16, 1, 0.3, 1] as const },
  }),
};

export function DashboardView({
  analytics,
  loading,
  currentUser,
  onNavigateView,
  onSelectTicket,
  onOpenNewTicket,
  onOpenMobileMenu,
}: DashboardViewProps) {
  if (loading || !analytics) {
    return (
      <div className="flex h-full flex-1 items-center justify-center bg-slate-50/50 text-sm text-slate-400">
        Loading dashboard metrics...
      </div>
    );
  }

  const { stats, byStatus, byPriority, byQueue, agentWorkload, urgentTickets, recentActivity } =
    analytics;

  const resolvedRate =
    stats.total > 0
      ? Math.round(((stats.resolved + stats.closed) / stats.total) * 100)
      : 0;
  const slaOnTrackPct =
    stats.open > 0
      ? Math.max(0, Math.round(((stats.open - stats.slaBreached) / stats.open) * 100))
      : 100;

  const maxQueueTotal = Math.max(1, ...byQueue.map((q) => q.totalCount));

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col overflow-y-auto bg-slate-50/70">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-4 backdrop-blur-md sm:px-6">
        <div className="flex items-center gap-3">
          <button
            onClick={onOpenMobileMenu}
            className="cursor-pointer rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="h-4.5 w-4.5" />
          </button>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
              Operations Dashboard
            </h1>
            <p className="text-xs text-slate-500">
              Welcome back, {currentUser.name} · Live queue health, SLA tracking &amp; workload
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onNavigateView('open')}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50"
          >
            View All Tickets
            <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
          </button>
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={onOpenNewTicket}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Report Issue
          </motion.button>
        </div>
      </header>

      <div className="mx-auto w-full max-w-7xl space-y-6 p-4 sm:p-6">
        {/* KPI Cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <motion.button
            custom={0}
            initial="hidden"
            animate="visible"
            variants={cardVariants}
            whileHover={{ y: -2 }}
            onClick={() => onNavigateView('open')}
            className="group cursor-pointer rounded-2xl border border-slate-200/90 bg-white p-5 text-left shadow-2xs transition-shadow hover:shadow-md"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">
                Open Tickets
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 transition-colors group-hover:bg-indigo-600 group-hover:text-white">
                <Inbox className="h-4.5 w-4.5" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight text-slate-900">
                {stats.open}
              </span>
              <span className="text-xs font-medium text-slate-400">
                of {stats.total} total
              </span>
            </div>
            <div className="mt-2.5 flex items-center gap-1.5 text-xs text-emerald-600">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{resolvedRate}% overall resolution rate</span>
            </div>
          </motion.button>

          <motion.button
            custom={1}
            initial="hidden"
            animate="visible"
            variants={cardVariants}
            whileHover={{ y: -2 }}
            onClick={() =>
              onNavigateView(currentUser.role === 'staff' ? 'open' : 'unassigned')
            }
            className="group cursor-pointer rounded-2xl border border-slate-200/90 bg-white p-5 text-left shadow-2xs transition-shadow hover:shadow-md"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">
                Unassigned Queue
              </span>
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                  stats.unassigned > 0
                    ? 'bg-rose-50 text-rose-600 group-hover:bg-rose-600 group-hover:text-white'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                <UserX className="h-4.5 w-4.5" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight text-slate-900">
                {stats.unassigned}
              </span>
              <span className="text-xs font-medium text-slate-400">
                awaiting owner
              </span>
            </div>
            <div className="mt-2.5 text-xs text-slate-500">
              {stats.urgentOpen > 0 ? (
                <span className="font-medium text-rose-600">
                  {stats.urgentOpen} urgent open right now
                </span>
              ) : (
                'No urgent tickets waiting'
              )}
            </div>
          </motion.button>

          <motion.div
            custom={2}
            initial="hidden"
            animate="visible"
            variants={cardVariants}
            className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">
                In Progress
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <Clock className="h-4.5 w-4.5" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight text-slate-900">
                {stats.inProgress}
              </span>
              <span className="text-xs font-medium text-slate-400">
                actively worked
              </span>
            </div>
            <div className="mt-2.5 text-xs text-purple-600">
              {stats.waitingOnRequester} waiting on staff reply
            </div>
          </motion.div>

          <motion.div
            custom={3}
            initial="hidden"
            animate="visible"
            variants={cardVariants}
            className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">
                SLA Compliance
              </span>
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                  stats.slaBreached > 0
                    ? 'bg-rose-50 text-rose-600'
                    : 'bg-emerald-50 text-emerald-600'
                }`}
              >
                <ShieldAlert className="h-4.5 w-4.5" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight text-slate-900">
                {slaOnTrackPct}%
              </span>
              <span className="text-xs font-medium text-slate-400">on track</span>
            </div>
            <div className="mt-2.5 text-xs">
              {stats.slaBreached > 0 ? (
                <span className="inline-flex items-center gap-1 font-semibold text-rose-600">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {stats.slaBreached} ticket{stats.slaBreached > 1 ? 's' : ''}{' '}
                  overdue
                </span>
              ) : (
                <span className="text-emerald-600">All open tickets within SLA</span>
              )}
            </div>
          </motion.div>
        </section>

        {/* Middle Row: Queue Health + Status & Priority Breakdown */}
        <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Queue Workload */}
          <motion.div
            custom={4}
            initial="hidden"
            animate="visible"
            variants={cardVariants}
            className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs xl:col-span-7"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Queue Volume &amp; SLA Health
                </h2>
                <p className="text-xs text-slate-500">
                  Click a queue to inspect and triage its tickets
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                {byQueue.length} active queues
              </span>
            </div>

            <div className="mt-4 space-y-3">
              {byQueue.map((q) => {
                const openPct = Math.round((q.openCount / maxQueueTotal) * 100);
                return (
                  <button
                    key={q.queueId}
                    onClick={() => onNavigateView(`queue:${q.queueId}`)}
                    className="group block w-full cursor-pointer rounded-xl border border-slate-100 bg-slate-50/60 p-3.5 text-left transition-all hover:border-indigo-200 hover:bg-indigo-50/30"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: q.color }}
                        />
                        <span className="text-sm font-semibold text-slate-900 group-hover:text-indigo-700">
                          {q.name}
                        </span>
                        <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-slate-500 ring-1 ring-slate-200/80">
                          {q.slaHours}h SLA
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-xs">
                        {q.breachedCount > 0 && (
                          <span className="rounded-full bg-rose-50 px-2 py-0.5 font-semibold text-rose-700">
                            {q.breachedCount} overdue
                          </span>
                        )}
                        {q.unassignedCount > 0 && (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                            {q.unassignedCount} unassigned
                          </span>
                        )}
                        <span className="font-semibold text-slate-800">
                          {q.openCount} open
                        </span>
                        <span className="text-slate-400">/ {q.totalCount}</span>
                      </div>
                    </div>

                    <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200/70">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.max(openPct, q.openCount > 0 ? 8 : 0)}%` }}
                        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                        className="h-full rounded-full"
                        style={{ backgroundColor: q.color }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.div>

          {/* Status & Priority Mix */}
          <motion.div
            custom={5}
            initial="hidden"
            animate="visible"
            variants={cardVariants}
            className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs xl:col-span-5"
          >
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Status Distribution
              </h2>
              <p className="text-xs text-slate-500">
                All tickets across workflow stages
              </p>

              {/* Stacked Progress Bar */}
              <div className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                {byStatus.map((item) => {
                  const pct =
                    stats.total > 0 ? (item.count / stats.total) * 100 : 0;
                  if (pct === 0) return null;
                  return (
                    <motion.div
                      key={item.status}
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                      className={`h-full ${STATUS_BAR_COLORS[item.status]}`}
                      title={`${STATUS_META[item.status].label}: ${item.count}`}
                    />
                  );
                })}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5">
                {byStatus.map((item) => (
                  <div
                    key={item.status}
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${STATUS_BAR_COLORS[item.status]}`}
                      />
                      <span className="text-xs font-medium text-slate-700">
                        {STATUS_META[item.status].shortLabel}
                      </span>
                    </div>
                    <span className="text-xs font-bold text-slate-900">
                      {item.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-5 border-t border-slate-100 pt-4">
              <div className="text-xs font-semibold text-slate-700">
                Open Tickets by Priority
              </div>
              <div className="mt-2.5 grid grid-cols-4 gap-2">
                {byPriority.map((p) => (
                  <div
                    key={p.priority}
                    className="flex flex-col items-center rounded-xl border border-slate-100 bg-slate-50/70 py-2.5"
                  >
                    <PriorityBadge priority={p.priority} />
                    <span className="mt-1.5 text-base font-bold text-slate-900">
                      {p.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </section>

        {/* Bottom Row: Needs Attention + Agent Workload & Activity */}
        <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Needs Attention Table */}
          <motion.div
            custom={6}
            initial="hidden"
            animate="visible"
            variants={cardVariants}
            className="rounded-2xl border border-slate-200/90 bg-white shadow-2xs xl:col-span-7"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Needs Immediate Attention
                </h2>
                <p className="text-xs text-slate-500">
                  Overdue, urgent, high-priority, or unassigned open issues
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {urgentTickets.length === 0 ? (
                <div className="px-5 py-10 text-center text-xs text-slate-400">
                  All caught up — no urgent or overdue issues right now.
                </div>
              ) : (
                urgentTickets.map((t) => (
                  <div
                    key={t.id}
                    onClick={() => onSelectTicket(t.id)}
                    className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-indigo-50/40"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-500">
                          {t.ticketKey}
                        </span>
                        <PriorityBadge priority={t.priority} />
                        <StatusBadge status={t.status} compact />
                      </div>
                      <p className="mt-1 truncate text-sm font-semibold text-slate-900">
                        {t.title}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <SlaBadge slaDueAt={t.slaDueAt} status={t.status} />
                      <span className="text-[11px] text-slate-400">
                        {t.assigneeName ? t.assigneeName : 'Unassigned'}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </motion.div>

          {/* Right Column: Agent Workload + Recent Activity */}
          <div className="space-y-6 xl:col-span-5">
            <motion.div
              custom={7}
              initial="hidden"
              animate="visible"
              variants={cardVariants}
              className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs"
            >
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Agent Workload
                </h2>
              </div>
              <div className="mt-3.5 space-y-2.5">
                {agentWorkload.map((a) => (
                  <div
                    key={a.userId}
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar name={a.name} color={a.avatarColor} size="sm" />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-900">
                          {a.name}
                        </div>
                        <div className="truncate text-[11px] text-slate-400">
                          {a.department}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-xs">
                      <span className="rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                        {a.openCount} open
                      </span>
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                        {a.resolvedCount} done
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>

            <motion.div
              custom={8}
              initial="hidden"
              animate="visible"
              variants={cardVariants}
              className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs"
            >
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Recent Activity
                </h2>
              </div>
              <ol className="mt-3.5 space-y-2.5">
                {recentActivity.slice(0, 5).map((item) => (
                  <li
                    key={item.id}
                    onClick={() => onSelectTicket(item.ticketId)}
                    className="flex cursor-pointer items-start justify-between gap-2 rounded-lg p-1.5 text-xs transition-colors hover:bg-slate-50"
                  >
                    <div className="min-w-0 text-slate-600">
                      <strong className="font-semibold text-slate-900">
                        {item.actorName}
                      </strong>{' '}
                      {item.action.replace(/_/g, ' ')}{' '}
                      <span className="font-mono font-semibold text-indigo-600">
                        {item.ticketKey}
                      </span>
                    </div>
                    <span className="shrink-0 text-[11px] text-slate-400">
                      {formatRelativeTime(item.createdAt)}
                    </span>
                  </li>
                ))}
              </ol>
            </motion.div>
          </div>
        </section>
      </div>
    </div>
  );
}
