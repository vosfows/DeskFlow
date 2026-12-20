import type {
  BootstrapPayload,
  DashboardAnalytics,
  PaginatedTicketsResponse,
  Queue,
  TicketDetail,
  TicketPriority,
  TicketStatus,
  UserRole,
} from '../shared/types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export function fetchBootstrap(): Promise<BootstrapPayload> {
  return request<BootstrapPayload>('/api/bootstrap');
}

export function fetchDashboard(): Promise<DashboardAnalytics> {
  return request<DashboardAnalytics>('/api/dashboard');
}

export interface TicketQueryParams {
  queueId?: string;
  status?: string;
  priority?: string;
  assigneeId?: string;
  requesterId?: string;
  search?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
}

export function fetchTickets(
  params: TicketQueryParams
): Promise<PaginatedTicketsResponse> {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '' && v !== 'all') {
      sp.set(k, String(v));
    }
  });
  const qs = sp.toString();
  return request<PaginatedTicketsResponse>(`/api/tickets${qs ? `?${qs}` : ''}`);
}

export function fetchTicketDetail(
  id: string,
  role: UserRole
): Promise<TicketDetail> {
  return request<TicketDetail>(`/api/tickets/${id}?role=${role}`);
}

export function createTicket(payload: {
  title: string;
  description: string;
  queueId: string;
  priority: TicketPriority;
  requesterId: string;
  assigneeId?: string | null;
  location?: string;
  tags?: string[];
}): Promise<TicketDetail> {
  return request<TicketDetail>('/api/tickets', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateTicket(
  id: string,
  payload: {
    actorId: string;
    title?: string;
    description?: string;
    priority?: TicketPriority;
    queueId?: string;
    assigneeId?: string | null;
    location?: string;
    tags?: string[];
  }
): Promise<TicketDetail> {
  return request<TicketDetail>(`/api/tickets/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function transitionTicket(
  id: string,
  payload: {
    toStatus: TicketStatus;
    actorId: string;
    note?: string;
    isInternalNote?: boolean;
  }
): Promise<TicketDetail> {
  return request<TicketDetail>(`/api/tickets/${id}/transition`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function addComment(
  id: string,
  payload: {
    authorId: string;
    body: string;
    isInternal: boolean;
  }
): Promise<TicketDetail> {
  return request<TicketDetail>(`/api/tickets/${id}/comments`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createQueue(payload: {
  name: string;
  description: string;
  slaHours: number;
  color: string;
}): Promise<Queue> {
  return request<Queue>('/api/queues', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
