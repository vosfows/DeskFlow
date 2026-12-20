export type UserRole = 'staff' | 'agent' | 'admin';

export type TicketStatus =
  | 'new'
  | 'triaged'
  | 'in_progress'
  | 'waiting_on_requester'
  | 'resolved'
  | 'closed';

export type TicketPriority = 'low' | 'medium' | 'high' | 'urgent';

export const TICKET_STATUSES: TicketStatus[] = [
  'new',
  'triaged',
  'in_progress',
  'waiting_on_requester',
  'resolved',
  'closed',
];

export const TICKET_PRIORITIES: TicketPriority[] = [
  'low',
  'medium',
  'high',
  'urgent',
];

export const STATUS_META: Record<
  TicketStatus,
  { label: string; shortLabel: string; description: string; isTerminal: boolean }
> = {
  new: {
    label: 'New',
    shortLabel: 'New',
    description: 'Submitted by staff and awaiting initial review.',
    isTerminal: false,
  },
  triaged: {
    label: 'Triaged',
    shortLabel: 'Triaged',
    description: 'Categorized, prioritized, and ready to be worked on.',
    isTerminal: false,
  },
  in_progress: {
    label: 'In Progress',
    shortLabel: 'In Progress',
    description: 'Actively being investigated or resolved by an agent.',
    isTerminal: false,
  },
  waiting_on_requester: {
    label: 'Waiting on Staff',
    shortLabel: 'Waiting',
    description: 'Paused pending additional details or confirmation from staff.',
    isTerminal: false,
  },
  resolved: {
    label: 'Resolved',
    shortLabel: 'Resolved',
    description: 'Fix applied; awaiting requester confirmation or auto-close.',
    isTerminal: true,
  },
  closed: {
    label: 'Closed',
    shortLabel: 'Closed',
    description: 'Completed and archived.',
    isTerminal: true,
  },
};

export const STATUS_TRANSITIONS: Record<TicketStatus, TicketStatus[]> = {
  new: ['triaged', 'in_progress', 'closed'],
  triaged: ['in_progress', 'waiting_on_requester', 'resolved', 'closed'],
  in_progress: ['waiting_on_requester', 'resolved', 'triaged'],
  waiting_on_requester: ['in_progress', 'resolved', 'closed'],
  resolved: ['closed', 'in_progress'],
  closed: ['in_progress'],
};

export function canTransition(from: TicketStatus, to: TicketStatus): boolean {
  return STATUS_TRANSITIONS[from].includes(to);
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  avatarColor: string;
}

export interface Queue {
  id: string;
  slug: string;
  name: string;
  description: string;
  slaHours: number;
  color: string;
  openCount?: number;
  unassignedCount?: number;
  totalCount?: number;
}

export interface Ticket {
  id: string;
  ticketKey: string;
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  queueId: string;
  queueName: string;
  queueColor: string;
  requesterId: string;
  requesterName: string;
  requesterDepartment: string;
  assigneeId: string | null;
  assigneeName: string | null;
  assigneeAvatarColor: string | null;
  location: string;
  tags: string[];
  slaDueAt: string;
  isSlaBreached: boolean;
  resolvedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  commentCount: number;
}

export interface TicketComment {
  id: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  authorAvatarColor: string;
  body: string;
  isInternal: boolean;
  createdAt: string;
}

export interface TicketActivity {
  id: string;
  ticketId: string;
  actorId: string;
  actorName: string;
  action: string;
  field: string | null;
  oldValue: string | null;
  newValue: string | null;
  createdAt: string;
}

export interface TicketDetail extends Ticket {
  comments: TicketComment[];
  activities: TicketActivity[];
  allowedTransitions: TicketStatus[];
}

export interface DashboardStats {
  total: number;
  open: number;
  unassigned: number;
  inProgress: number;
  waitingOnRequester: number;
  resolved: number;
  closed: number;
  urgentOpen: number;
  slaBreached: number;
}

export interface BootstrapPayload {
  users: User[];
  queues: Queue[];
  stats: DashboardStats;
}

export interface PaginatedTicketsResponse {
  tickets: Ticket[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface AgentWorkload {
  userId: string;
  name: string;
  department: string;
  avatarColor: string;
  openCount: number;
  inProgressCount: number;
  resolvedCount: number;
}

export interface DashboardAnalytics {
  stats: DashboardStats;
  byStatus: Array<{ status: TicketStatus; count: number }>;
  byPriority: Array<{ priority: TicketPriority; count: number }>;
  byQueue: Array<{
    queueId: string;
    name: string;
    color: string;
    slaHours: number;
    openCount: number;
    unassignedCount: number;
    breachedCount: number;
    totalCount: number;
  }>;
  agentWorkload: AgentWorkload[];
  urgentTickets: Ticket[];
  recentActivity: Array<
    TicketActivity & { ticketKey: string; ticketTitle: string }
  >;
}
