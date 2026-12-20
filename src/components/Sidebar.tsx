import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckSquare,
  Inbox,
  Layers,
  LayoutDashboard,
  Plus,
  Shield,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import type { DashboardStats, Queue, User } from '../../shared/types';
import { Avatar } from './Badges';
import { Dropdown, type DropdownOption } from './Dropdown';

export type SmartView =
  | 'dashboard'
  | 'open'
  | 'unassigned'
  | 'mine'
  | 'all'
  | `queue:${string}`;

interface SidebarProps {
  activeView: SmartView;
  onSelectView: (view: SmartView) => void;
  queues: Queue[];
  stats: DashboardStats;
  users: User[];
  currentUser: User;
  onSwitchUser: (user: User) => void;
  onOpenNewTicket: () => void;
  onOpenNewQueue: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeView,
  onSelectView,
  queues,
  stats,
  users,
  currentUser,
  onSwitchUser,
  onOpenNewTicket,
  onOpenNewQueue,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const isStaff = currentUser.role === 'staff';
  const isAdmin = currentUser.role === 'admin';

  const userOptions: Array<DropdownOption<string>> = users.map((u) => ({
    value: u.id,
    label: u.name,
    sublabel: u.department,
    badge: u.role,
    icon: <Avatar name={u.name} color={u.avatarColor} size="xs" />,
  }));

  function handleSelect(view: SmartView) {
    onSelectView(view);
    onCloseMobile();
  }

  const renderNavButton = (
    view: SmartView,
    icon: React.ReactNode,
    label: string,
    trailing?: React.ReactNode
  ) => {
    const active = activeView === view;
    return (
      <button
        key={view}
        onClick={() => handleSelect(view)}
        className={`relative flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
          active
            ? 'text-indigo-700'
            : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
        }`}
      >
        {active && (
          <motion.span
            layoutId="sidebarActivePill"
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="absolute inset-0 rounded-xl bg-indigo-50/95 ring-1 ring-indigo-200/70"
          />
        )}
        <span className="relative z-10 flex min-w-0 items-center gap-2.5">
          {icon}
          <span className="truncate">{label}</span>
        </span>
        {trailing && (
          <span className="relative z-10 flex shrink-0 items-center gap-1">
            {trailing}
          </span>
        )}
      </button>
    );
  };

  const sidebarContent = (
    <div className="flex h-full w-68 flex-col border-r border-slate-200/90 bg-white">
      {/* Brand */}
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/25">
            <CheckSquare className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight text-slate-900">
              DeskFlow
            </div>
            <div className="text-[11px] font-medium text-slate-400">
              Staff Issue Desk
            </div>
          </div>
        </div>
        <button
          onClick={onCloseMobile}
          className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:hidden"
          aria-label="Close menu"
        >
          <X className="h-4.5 w-4.5" />
        </button>
      </div>

      {/* Primary Action */}
      <div className="p-3.5">
        <motion.button
          whileHover={{ scale: 1.01 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => {
            onCloseMobile();
            onOpenNewTicket();
          }}
          className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-500/25 transition-all hover:from-indigo-700 hover:to-violet-700"
        >
          <Plus className="h-4 w-4" />
          Report Issue
        </motion.button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        <div className="space-y-1">
          <div className="px-3 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Workspace
          </div>

          {renderNavButton(
            'dashboard',
            <LayoutDashboard className="h-4 w-4 shrink-0" />,
            'Dashboard'
          )}

          {renderNavButton(
            'open',
            <Inbox className="h-4 w-4 shrink-0" />,
            'All Open',
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
              {stats.open}
            </span>
          )}

          {!isStaff &&
            renderNavButton(
              'unassigned',
              <UserX className="h-4 w-4 shrink-0" />,
              'Unassigned',
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  stats.unassigned > 0
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {stats.unassigned}
              </span>
            )}

          {renderNavButton(
            'mine',
            <UserCheck className="h-4 w-4 shrink-0" />,
            isStaff ? 'My Requests' : 'Assigned to Me'
          )}

          {renderNavButton(
            'all',
            <Layers className="h-4 w-4 shrink-0" />,
            'All Tickets',
            <span className="text-[11px] font-medium text-slate-400">
              {stats.total}
            </span>
          )}
        </div>

        {/* Queues */}
        <div className="space-y-1">
          <div className="flex items-center justify-between px-3 pb-1">
            <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Queues
            </span>
            {isAdmin && (
              <button
                onClick={() => {
                  onCloseMobile();
                  onOpenNewQueue();
                }}
                className="cursor-pointer rounded-md p-1 text-slate-400 transition-colors hover:bg-indigo-50 hover:text-indigo-600"
                title="Create new queue"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {queues.map((q) =>
            renderNavButton(
              `queue:${q.id}`,
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white"
                style={{ backgroundColor: q.color }}
              />,
              q.name,
              <>
                {(q.unassignedCount ?? 0) > 0 && !isStaff && (
                  <span
                    className="rounded-full bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-600"
                    title={`${q.unassignedCount} unassigned`}
                  >
                    {q.unassignedCount}
                  </span>
                )}
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  {q.openCount ?? 0}
                </span>
              </>
            )
          )}
        </div>
      </nav>

      {/* Active Persona Switcher */}
      <div className="border-t border-slate-100 bg-slate-50/70 p-3.5">
        <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
          <Shield className="h-3 w-3 text-indigo-500" />
          Acting As · {currentUser.role}
        </div>
        <Dropdown
          options={userOptions}
          value={currentUser.id}
          direction="up"
          size="sm"
          onChange={(id) => {
            const found = users.find((u) => u.id === id);
            if (found) onSwitchUser(found);
          }}
        />
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Docked Sidebar */}
      <aside className="hidden h-full shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobile Slide-Over Sidebar */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={onCloseMobile}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              className="relative z-10 h-full shadow-2xl"
            >
              {sidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
