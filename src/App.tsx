import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import type {
  DashboardAnalytics,
  DashboardStats,
  Queue,
  Ticket,
  TicketDetail,
  TicketPriority,
  TicketStatus,
  User,
} from '../shared/types';
import {
  addComment,
  createQueue,
  createTicket,
  fetchBootstrap,
  fetchDashboard,
  fetchTicketDetail,
  fetchTickets,
  transitionTicket,
  updateTicket,
  type TicketQueryParams,
} from './api';
import { Sidebar, type SmartView } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { TicketList } from './components/TicketList';
import { TicketDetailPanel } from './components/TicketDetailPanel';
import { NewTicketModal } from './components/NewTicketModal';
import { NewQueueModal } from './components/NewQueueModal';

const EMPTY_STATS: DashboardStats = {
  total: 0,
  open: 0,
  unassigned: 0,
  inProgress: 0,
  waitingOnRequester: 0,
  resolved: 0,
  closed: 0,
  urgentOpen: 0,
  slaBreached: 0,
};

export function App() {
  const [users, setUsers] = useState<User[]>([]);
  const [queues, setQueues] = useState<Queue[]>([]);
  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  const [activeView, setActiveView] = useState<SmartView>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [sortBy, setSortBy] = useState('updated');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [totalTickets, setTotalTickets] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingTickets, setLoadingTickets] = useState(true);

  const [dashboardData, setDashboardData] = useState<DashboardAnalytics | null>(
    null
  );
  const [loadingDashboard, setLoadingDashboard] = useState(true);

  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<TicketDetail | null>(
    null
  );

  const [showNewTicket, setShowNewTicket] = useState(false);
  const [showNewQueue, setShowNewQueue] = useState(false);

  const loadBootstrap = useCallback(async () => {
    const data = await fetchBootstrap();
    setUsers(data.users);
    setQueues(data.queues);
    setStats(data.stats);
    setCurrentUser((prev) => {
      if (prev) return data.users.find((u) => u.id === prev.id) ?? data.users[0];
      return data.users[0] ?? null;
    });
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoadingDashboard(true);
    try {
      const data = await fetchDashboard();
      setDashboardData(data);
    } finally {
      setLoadingDashboard(false);
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
    loadDashboard();
  }, [loadBootstrap, loadDashboard]);

  const queryParams = useMemo<TicketQueryParams>(() => {
    const params: TicketQueryParams = {
      search,
      priority: priorityFilter,
      sort: sortBy,
      page,
      pageSize,
    };

    if (activeView === 'open') {
      params.status = statusFilter === 'all' ? 'open' : statusFilter;
    } else if (activeView === 'unassigned') {
      params.status = statusFilter === 'all' ? 'open' : statusFilter;
      params.assigneeId = 'unassigned';
    } else if (activeView === 'mine' && currentUser) {
      params.status = statusFilter;
      if (currentUser.role === 'staff') {
        params.requesterId = currentUser.id;
      } else {
        params.assigneeId = currentUser.id;
      }
    } else if (activeView.startsWith('queue:')) {
      params.queueId = activeView.replace('queue:', '');
      params.status = statusFilter;
    } else {
      params.status = statusFilter;
    }

    return params;
  }, [
    activeView,
    search,
    statusFilter,
    priorityFilter,
    sortBy,
    page,
    pageSize,
    currentUser,
  ]);

  const loadTickets = useCallback(async () => {
    setLoadingTickets(true);
    try {
      const data = await fetchTickets(queryParams);
      setTickets(data.tickets);
      setTotalTickets(data.total);
      setTotalPages(data.totalPages);
      if (data.page !== page) setPage(data.page);
    } finally {
      setLoadingTickets(false);
    }
  }, [queryParams, page]);

  useEffect(() => {
    if (currentUser && activeView !== 'dashboard') {
      loadTickets();
    }
  }, [currentUser, activeView, loadTickets]);

  const loadSelectedDetail = useCallback(
    async (id: string, role: User['role']) => {
      const detail = await fetchTicketDetail(id, role);
      setSelectedTicket(detail);
    },
    []
  );

  useEffect(() => {
    if (selectedTicketId && currentUser) {
      loadSelectedDetail(selectedTicketId, currentUser.role);
    } else {
      setSelectedTicket(null);
    }
  }, [selectedTicketId, currentUser, loadSelectedDetail]);

  async function refreshAll(updatedDetail?: TicketDetail) {
    if (updatedDetail) setSelectedTicket(updatedDetail);
    const jobs: Array<Promise<unknown>> = [loadBootstrap(), loadDashboard()];
    if (activeView !== 'dashboard') jobs.push(loadTickets());
    await Promise.all(jobs);
  }

  async function handleQuickClaim(ticketId: string) {
    if (!currentUser) return;
    const updated = await updateTicket(ticketId, {
      actorId: currentUser.id,
      assigneeId: currentUser.id,
    });
    if (selectedTicketId === ticketId) {
      setSelectedTicket(updated);
    }
    await refreshAll();
  }

  async function handleUpdateField(patch: {
    priority?: TicketPriority;
    queueId?: string;
    assigneeId?: string | null;
  }) {
    if (!selectedTicket || !currentUser) return;
    const updated = await updateTicket(selectedTicket.id, {
      actorId: currentUser.id,
      ...patch,
    });
    await refreshAll(updated);
  }

  async function handleTransition(toStatus: TicketStatus) {
    if (!selectedTicket || !currentUser) return;
    const updated = await transitionTicket(selectedTicket.id, {
      toStatus,
      actorId: currentUser.id,
    });
    await refreshAll(updated);
  }

  async function handleAddComment(body: string, isInternal: boolean) {
    if (!selectedTicket || !currentUser) return;
    const updated = await addComment(selectedTicket.id, {
      authorId: currentUser.id,
      body,
      isInternal,
    });
    await refreshAll(updated);
  }

  function handleNavigateView(v: SmartView) {
    setActiveView(v);
    setStatusFilter('all');
    setPage(1);
  }

  const viewMeta = useMemo(() => {
    if (activeView === 'open') {
      return {
        title: 'All Open Issues',
        subtitle: 'Active staff requests awaiting triage, action, or resolution',
      };
    }
    if (activeView === 'unassigned') {
      return {
        title: 'Unassigned Queue',
        subtitle: 'Open tickets waiting to be claimed or routed to an agent',
      };
    }
    if (activeView === 'mine') {
      return currentUser?.role === 'staff'
        ? {
            title: 'My Requests',
            subtitle: 'Issues you have submitted and their current status',
          }
        : {
            title: 'Assigned to Me',
            subtitle: 'Tickets currently owned by you',
          };
    }
    if (activeView.startsWith('queue:')) {
      const qId = activeView.replace('queue:', '');
      const q = queues.find((item) => item.id === qId);
      return {
        title: q?.name ?? 'Queue',
        subtitle: q
          ? `${q.description} · Target SLA: ${q.slaHours}h`
          : undefined,
      };
    }
    return {
      title: 'All Tickets',
      subtitle: 'Complete archive including resolved and closed issues',
    };
  }, [activeView, queues, currentUser]);

  if (!currentUser) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading DeskFlow...
      </div>
    );
  }

  const activeQueueId = activeView.startsWith('queue:')
    ? activeView.replace('queue:', '')
    : undefined;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-50">
      <Sidebar
        activeView={activeView}
        onSelectView={handleNavigateView}
        queues={queues}
        stats={stats}
        users={users}
        currentUser={currentUser}
        onSwitchUser={(u) => {
          setCurrentUser(u);
          if (u.role === 'staff' && activeView === 'unassigned') {
            setActiveView('open');
          }
          setPage(1);
        }}
        onOpenNewTicket={() => setShowNewTicket(true)}
        onOpenNewQueue={() => setShowNewQueue(true)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <main className="flex min-w-0 flex-1 overflow-hidden">
        {activeView === 'dashboard' ? (
          <DashboardView
            analytics={dashboardData}
            loading={loadingDashboard}
            currentUser={currentUser}
            onNavigateView={handleNavigateView}
            onSelectTicket={(id) => setSelectedTicketId(id)}
            onOpenNewTicket={() => setShowNewTicket(true)}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        ) : (
          <TicketList
            title={viewMeta.title}
            subtitle={viewMeta.subtitle}
            tickets={tickets}
            total={totalTickets}
            page={page}
            pageSize={pageSize}
            totalPages={totalPages}
            loading={loadingTickets}
            stats={stats}
            selectedTicketId={selectedTicketId}
            currentUser={currentUser}
            search={search}
            statusFilter={statusFilter}
            priorityFilter={priorityFilter}
            sortBy={sortBy}
            onSearchChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            onStatusFilterChange={(val) => {
              setStatusFilter(val);
              setPage(1);
            }}
            onPriorityFilterChange={(val) => {
              setPriorityFilter(val);
              setPage(1);
            }}
            onSortChange={(val) => {
              setSortBy(val);
              setPage(1);
            }}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            onSelectTicket={(id) => setSelectedTicketId(id)}
            onQuickClaim={handleQuickClaim}
            onQuickFilterUnassigned={
              currentUser.role !== 'staff'
                ? () => handleNavigateView('unassigned')
                : undefined
            }
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
        )}
      </main>

      <AnimatePresence>
        {selectedTicket && (
          <TicketDetailPanel
            key={selectedTicket.id}
            ticket={selectedTicket}
            queues={queues}
            users={users}
            currentUser={currentUser}
            onClose={() => setSelectedTicketId(null)}
            onUpdateField={handleUpdateField}
            onTransition={handleTransition}
            onAddComment={handleAddComment}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showNewTicket && (
          <NewTicketModal
            queues={queues}
            users={users}
            currentUser={currentUser}
            defaultQueueId={activeQueueId}
            onClose={() => setShowNewTicket(false)}
            onSubmit={async (payload) => {
              const created = await createTicket(payload);
              setSelectedTicketId(created.id);
              await refreshAll(created);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showNewQueue && (
          <NewQueueModal
            onClose={() => setShowNewQueue(false)}
            onSubmit={async (payload) => {
              const q = await createQueue(payload);
              await Promise.all([loadBootstrap(), loadDashboard()]);
              handleNavigateView(`queue:${q.id}`);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
export default App;
