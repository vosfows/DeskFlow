import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Clock,
  History,
  Lock,
  MapPin,
  MessageSquare,
  Send,
  Tag,
  UserPlus,
  X,
} from 'lucide-react';
import {
  STATUS_META,
  TICKET_PRIORITIES,
  type Queue,
  type TicketDetail,
  type TicketPriority,
  type TicketStatus,
  type User,
} from '../../shared/types';
import { formatRelativeTime } from '../utils/format';
import { Avatar, PriorityBadge, SlaBadge, StatusBadge } from './Badges';
import { Dropdown, type DropdownOption } from './Dropdown';

interface TicketDetailPanelProps {
  ticket: TicketDetail;
  queues: Queue[];
  users: User[];
  currentUser: User;
  onClose: () => void;
  onUpdateField: (patch: {
    priority?: TicketPriority;
    queueId?: string;
    assigneeId?: string | null;
  }) => Promise<void>;
  onTransition: (toStatus: TicketStatus) => Promise<void>;
  onAddComment: (body: string, isInternal: boolean) => Promise<void>;
}

const TRANSITION_BUTTON_STYLES: Record<TicketStatus, string> = {
  new: 'border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100',
  triaged: 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100',
  in_progress: 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100',
  waiting_on_requester:
    'border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100',
  resolved:
    'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs',
  closed: 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200',
};

const PRIORITY_DOT_HEX: Record<TicketPriority, string> = {
  urgent: '#e11d48',
  high: '#ea580c',
  medium: '#64748b',
  low: '#94a3b8',
};

function transitionLabel(from: TicketStatus, to: TicketStatus): string {
  if ((from === 'resolved' || from === 'closed') && to === 'in_progress') {
    return 'Reopen Ticket';
  }
  if (to === 'triaged') return 'Mark Triaged';
  if (to === 'in_progress') return 'Start Work';
  if (to === 'waiting_on_requester') return 'Wait on Staff';
  if (to === 'resolved') return 'Resolve';
  if (to === 'closed') return 'Close';
  return STATUS_META[to].label;
}

export function TicketDetailPanel({
  ticket,
  queues,
  users,
  currentUser,
  onClose,
  onUpdateField,
  onTransition,
  onAddComment,
}: TicketDetailPanelProps) {
  const [activeTab, setActiveTab] = useState<'comments' | 'activity'>('comments');
  const [commentBody, setCommentBody] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canTriage = currentUser.role !== 'staff';
  const agents = users.filter((u) => u.role !== 'staff');

  const queueOptions: Array<DropdownOption<string>> = queues.map((q) => ({
    value: q.id,
    label: q.name,
    dotColor: q.color,
    sublabel: `${q.slaHours}h SLA`,
  }));

  const priorityOptions: Array<DropdownOption<TicketPriority>> =
    TICKET_PRIORITIES.map((p) => ({
      value: p,
      label: p.charAt(0).toUpperCase() + p.slice(1),
      dotColor: PRIORITY_DOT_HEX[p],
    }));

  const assigneeOptions: Array<DropdownOption<string>> = [
    { value: '', label: 'Unassigned', dotColor: '#f43f5e' },
    ...agents.map((a) => ({
      value: a.id,
      label: a.name,
      sublabel: a.department,
      icon: <Avatar name={a.name} color={a.avatarColor} size="xs" />,
    })),
  ];

  async function handleCommentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!commentBody.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await onAddComment(commentBody.trim(), canTriage && isInternal);
      setCommentBody('');
      setIsInternal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post comment');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSafeAction(fn: () => Promise<void>) {
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1.5px]"
      />

      {/* Animated Slide-Over Panel */}
      <motion.aside
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', stiffness: 360, damping: 36 }}
        className="relative z-10 flex h-full w-full max-w-[560px] flex-col border-l border-slate-200 bg-white shadow-2xl"
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold text-slate-500">
              {ticket.ticketKey}
            </span>
            <StatusBadge status={ticket.status} />
            <PriorityBadge priority={ticket.priority} />
          </div>
          <button
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close ticket detail"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {error && (
            <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <h2 className="text-base font-bold leading-snug text-slate-900 sm:text-lg">
            {ticket.title}
          </h2>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span>
              Requested by{' '}
              <strong className="font-semibold text-slate-800">
                {ticket.requesterName}
              </strong>{' '}
              · {ticket.requesterDepartment}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {formatRelativeTime(ticket.createdAt)}
            </span>
            <SlaBadge slaDueAt={ticket.slaDueAt} status={ticket.status} />
          </div>

          {/* Status Workflow Action Bar */}
          {canTriage && ticket.allowedTransitions.length > 0 && (
            <div className="mt-4 rounded-2xl border border-slate-200/90 bg-slate-50/80 p-3.5">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-1">
                <span className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                  Status Workflow
                </span>
                <span className="text-[11px] text-slate-400">
                  {STATUS_META[ticket.status].description}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {ticket.allowedTransitions.map((nextStatus) => (
                  <motion.button
                    key={nextStatus}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => handleSafeAction(() => onTransition(nextStatus))}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${TRANSITION_BUTTON_STYLES[nextStatus]}`}
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                    {transitionLabel(ticket.status, nextStatus)}
                  </motion.button>
                ))}
              </div>
            </div>
          )}

          {/* Description */}
          <div className="mt-4 rounded-2xl border border-slate-200/90 bg-white p-4">
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
              {ticket.description}
            </p>
            {(ticket.location || ticket.tags.length > 0) && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                {ticket.location && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">
                    <MapPin className="h-3 w-3 text-slate-400" />
                    {ticket.location}
                  </span>
                )}
                {ticket.tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-50/80 px-2.5 py-1 font-medium text-indigo-700"
                  >
                    <Tag className="h-3 w-3" />
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Triage Controls with Custom Dropdowns */}
          <div className="mt-4 grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/90 bg-slate-50/60 p-3.5 sm:grid-cols-3">
            <div>
              {canTriage ? (
                <Dropdown
                  label="Queue"
                  options={queueOptions}
                  value={ticket.queueId}
                  onChange={(val) =>
                    handleSafeAction(() => onUpdateField({ queueId: val }))
                  }
                />
              ) : (
                <>
                  <span className="block text-[11px] font-medium text-slate-500">
                    Queue
                  </span>
                  <div className="mt-1.5 text-xs font-semibold text-slate-800">
                    {ticket.queueName}
                  </div>
                </>
              )}
            </div>

            <div>
              {canTriage ? (
                <Dropdown
                  label="Priority"
                  options={priorityOptions}
                  value={ticket.priority}
                  onChange={(val) =>
                    handleSafeAction(() => onUpdateField({ priority: val }))
                  }
                />
              ) : (
                <>
                  <span className="block text-[11px] font-medium text-slate-500">
                    Priority
                  </span>
                  <div className="mt-1.5 text-xs font-semibold capitalize text-slate-800">
                    {ticket.priority}
                  </div>
                </>
              )}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-500">
                  Assignee
                </span>
                {canTriage && ticket.assigneeId !== currentUser.id && (
                  <button
                    onClick={() =>
                      handleSafeAction(() =>
                        onUpdateField({ assigneeId: currentUser.id })
                      )
                    }
                    className="inline-flex cursor-pointer items-center gap-0.5 text-[10px] font-semibold text-indigo-600 hover:text-indigo-800"
                  >
                    <UserPlus className="h-3 w-3" />
                    Me
                  </button>
                )}
              </div>
              {canTriage ? (
                <Dropdown
                  options={assigneeOptions}
                  value={ticket.assigneeId ?? ''}
                  align="right"
                  onChange={(val) =>
                    handleSafeAction(() =>
                      onUpdateField({ assigneeId: val ? val : null })
                    )
                  }
                />
              ) : (
                <div className="mt-1.5 text-xs font-semibold text-slate-800">
                  {ticket.assigneeName ?? 'Unassigned'}
                </div>
              )}
            </div>
          </div>

          {/* Conversation / Audit Tabs */}
          <div className="mt-5">
            <div className="flex items-center gap-5 border-b border-slate-200">
              {(
                [
                  {
                    id: 'comments',
                    label: `Conversation (${ticket.comments.length})`,
                    Icon: MessageSquare,
                  },
                  {
                    id: 'activity',
                    label: `Audit Timeline (${ticket.activities.length})`,
                    Icon: History,
                  },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    onClick={() => setActiveTab(id)}
                    className={`relative flex cursor-pointer items-center gap-1.5 pb-2.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'text-indigo-700'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                    {active && (
                      <motion.span
                        layoutId="detailTabUnderline"
                        className="absolute right-0 bottom-0 left-0 h-0.5 rounded-full bg-indigo-600"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {activeTab === 'comments' ? (
              <div className="mt-3.5 space-y-3">
                {ticket.comments.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">
                    No replies yet. Add an update below.
                  </p>
                ) : (
                  ticket.comments.map((c) => (
                    <motion.div
                      key={c.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className={`rounded-2xl border p-3.5 ${
                        c.isInternal
                          ? 'border-amber-200 bg-amber-50/75'
                          : 'border-slate-200/90 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Avatar
                            name={c.authorName}
                            color={c.authorAvatarColor}
                            size="xs"
                          />
                          <span className="text-xs font-semibold text-slate-900">
                            {c.authorName}
                          </span>
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium capitalize text-slate-500">
                            {c.authorRole}
                          </span>
                          {c.isInternal && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                              <Lock className="h-2.5 w-2.5" />
                              Internal Note
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400">
                          {formatRelativeTime(c.createdAt)}
                        </span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                        {c.body}
                      </p>
                    </motion.div>
                  ))
                )}
              </div>
            ) : (
              <ol className="mt-4 space-y-3 border-l-2 border-slate-200 pl-4">
                {ticket.activities.map((a) => (
                  <li key={a.id} className="relative text-xs">
                    <span className="absolute -left-[23px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-indigo-400" />
                    <div className="text-slate-700">
                      <strong className="font-semibold text-slate-900">
                        {a.actorName}
                      </strong>{' '}
                      {describeActivity(a)}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {formatRelativeTime(a.createdAt)}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>

        {/* Reply Composer */}
        <form
          onSubmit={handleCommentSubmit}
          className={`border-t border-slate-200/80 p-4 transition-colors ${
            isInternal ? 'bg-amber-50/70' : 'bg-slate-50/80'
          }`}
        >
          {canTriage && (
            <div className="mb-2.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsInternal(false)}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                  !isInternal
                    ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Public Reply
              </button>
              <button
                type="button"
                onClick={() => setIsInternal(true)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                  isInternal
                    ? 'bg-amber-200/80 text-amber-950 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Lock className="h-3 w-3" />
                Internal Note
              </button>
            </div>
          )}
          <div className="flex gap-2">
            <textarea
              rows={2}
              value={commentBody}
              onChange={(e) => setCommentBody(e.target.value)}
              placeholder={
                isInternal
                  ? 'Write an internal note (hidden from staff requester)...'
                  : 'Write a reply to update the ticket...'
              }
              className="flex-1 resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
            />
            <motion.button
              whileTap={{ scale: 0.96 }}
              type="submit"
              disabled={submitting || !commentBody.trim()}
              className={`inline-flex cursor-pointer items-center gap-1.5 self-end rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                isInternal
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              <Send className="h-3.5 w-3.5" />
              {isInternal ? 'Save Note' : 'Send'}
            </motion.button>
          </div>
        </form>
      </motion.aside>
    </div>
  );
}

function describeActivity(a: TicketDetail['activities'][number]): string {
  switch (a.action) {
    case 'created':
      return 'reported this issue';
    case 'status_changed':
      return `moved status from ${a.oldValue} to ${a.newValue}`;
    case 'assigned':
      return `assigned ticket to ${a.newValue}`;
    case 'unassigned':
      return `unassigned ticket (was ${a.oldValue})`;
    case 'queue_changed':
      return `transferred queue from ${a.oldValue} to ${a.newValue}`;
    case 'priority_changed':
      return `changed priority from ${a.oldValue} to ${a.newValue}`;
    case 'internal_note':
      return 'added an internal note';
    case 'commented':
      return 'posted a reply';
    default:
      return a.field ? `updated ${a.field}` : a.action;
  }
}
