import { useState } from 'react';
import { motion } from 'framer-motion';
import { X } from 'lucide-react';
import {
  TICKET_PRIORITIES,
  type Queue,
  type TicketPriority,
  type User,
} from '../../shared/types';
import { Avatar } from './Badges';
import { Dropdown, type DropdownOption } from './Dropdown';

interface NewTicketModalProps {
  queues: Queue[];
  users: User[];
  currentUser: User;
  defaultQueueId?: string;
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    description: string;
    queueId: string;
    priority: TicketPriority;
    requesterId: string;
    assigneeId?: string | null;
    location: string;
    tags: string[];
  }) => Promise<void>;
}

const PRIORITY_DOT_HEX: Record<TicketPriority, string> = {
  urgent: '#e11d48',
  high: '#ea580c',
  medium: '#64748b',
  low: '#94a3b8',
};

export function NewTicketModal({
  queues,
  users,
  currentUser,
  defaultQueueId,
  onClose,
  onSubmit,
}: NewTicketModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [queueId, setQueueId] = useState(defaultQueueId || queues[0]?.id || '');
  const [priority, setPriority] = useState<TicketPriority>('medium');
  const [location, setLocation] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [assigneeId, setAssigneeId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canAssign = currentUser.role !== 'staff';
  const agents = users.filter((u) => u.role !== 'staff');

  const queueOptions: Array<DropdownOption<string>> = queues.map((q) => ({
    value: q.id,
    label: q.name,
    sublabel: `${q.slaHours}h SLA`,
    dotColor: q.color,
  }));

  const priorityOptions: Array<DropdownOption<TicketPriority>> =
    TICKET_PRIORITIES.map((p) => ({
      value: p,
      label: p.charAt(0).toUpperCase() + p.slice(1),
      dotColor: PRIORITY_DOT_HEX[p],
    }));

  const assigneeOptions: Array<DropdownOption<string>> = [
    { value: '', label: 'Leave Unassigned', dotColor: '#94a3b8' },
    ...agents.map((a) => ({
      value: a.id,
      label: a.name,
      sublabel: a.department,
      icon: <Avatar name={a.name} color={a.avatarColor} size="xs" />,
    })),
  ];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);

      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        queueId,
        priority,
        requesterId: currentUser.id,
        assigneeId: canAssign && assigneeId ? assigneeId : null,
        location: location.trim(),
        tags,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create ticket');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Report Staff Issue
            </h2>
            <p className="text-xs text-slate-500">
              Submitting as {currentUser.name} ({currentUser.department})
            </p>
          </div>
          <button
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Issue Summary *
            </label>
            <input
              type="text"
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Printer on Floor 3 jammed with error E-04"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Dropdown
              label="Queue *"
              options={queueOptions}
              value={queueId}
              size="md"
              onChange={setQueueId}
            />
            <Dropdown
              label="Priority"
              options={priorityOptions}
              value={priority}
              size="md"
              onChange={setPriority}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Location / Desk
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., HQ Floor 3, Remote"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
              />
            </div>

            {canAssign ? (
              <Dropdown
                label="Initial Assignee"
                options={assigneeOptions}
                value={assigneeId}
                size="md"
                onChange={setAssigneeId}
              />
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Tags (comma-separated)
                </label>
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="printer, hardware"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                />
              </div>
            )}
          </div>

          {canAssign && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Tags (comma-separated)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="vpn, hardware, urgent"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Description *
            </label>
            <textarea
              required
              minLength={5}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what happened, any error messages, and how it's affecting your work..."
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <motion.button
              whileTap={{ scale: 0.97 }}
              type="submit"
              disabled={submitting}
              className="cursor-pointer rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit Ticket'}
            </motion.button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
