import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp } from '../app.ts';
import type {
  BootstrapPayload,
  DashboardAnalytics,
  PaginatedTicketsResponse,
  TicketDetail,
} from '../../shared/types.ts';

let server: Server;
let baseUrl: string;

before(async () => {
  const { app } = createApp(':memory:');
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

async function api<T>(path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const res = await fetch(`${baseUrl}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const body = (await res.json()) as T;
  return { status: res.status, body };
}

describe('DeskFlow Ticketing API', () => {
  let createdTicketId: string;

  it('bootstraps seeded users, queues, and stats', async () => {
    const { status, body } = await api<BootstrapPayload>('/api/bootstrap');
    assert.equal(status, 200);
    assert.ok(body.users.length >= 6);
    assert.ok(body.queues.length >= 4);
    assert.equal(body.stats.total, 14);
    assert.ok(body.stats.unassigned >= 1);
  });

  it('returns dashboard analytics with queue health and agent workload', async () => {
    const { status, body } = await api<DashboardAnalytics>('/api/dashboard');
    assert.equal(status, 200);
    assert.equal(body.stats.total, 14);
    assert.equal(body.byStatus.length, 6);
    assert.equal(body.byPriority.length, 4);
    assert.equal(body.byQueue.length, 4);
    assert.ok(body.agentWorkload.length >= 4);
    assert.ok(body.urgentTickets.length >= 1);
    assert.ok(body.recentActivity.length >= 1);
  });

  it('creates a ticket with sequential key and audit trail', async () => {
    const { status, body } = await api<TicketDetail>('/api/tickets', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Docking station USB-C port dead',
        description: 'Monitor and Ethernet drop whenever USB-C cable is plugged into desk dock.',
        queueId: 'q-it',
        priority: 'high',
        requesterId: 'u-priya',
        location: 'HQ Floor 4, Desk 4A-02',
        tags: ['hardware', 'dock'],
      }),
    });

    assert.equal(status, 201);
    assert.equal(body.ticketKey, 'TCK-115');
    assert.equal(body.status, 'new');
    assert.equal(body.assigneeId, null);
    assert.equal(body.activities.length, 1);
    assert.equal(body.activities[0].action, 'created');
    createdTicketId = body.id;
  });

  it('enforces valid status workflow transitions and rejects invalid ones', async () => {
    // Invalid: new -> resolved directly
    const invalid = await api<{ error: string; allowedTransitions: string[] }>(
      `/api/tickets/${createdTicketId}/transition`,
      {
        method: 'POST',
        body: JSON.stringify({ toStatus: 'resolved', actorId: 'u-marcus' }),
      }
    );
    assert.equal(invalid.status, 400);
    assert.match(invalid.body.error, /Invalid status transition/);
    assert.deepEqual(invalid.body.allowedTransitions, ['triaged', 'in_progress', 'closed']);

    // Valid: new -> triaged -> in_progress -> resolved -> closed
    for (const next of ['triaged', 'in_progress', 'resolved', 'closed'] as const) {
      const res = await api<TicketDetail>(
        `/api/tickets/${createdTicketId}/transition`,
        {
          method: 'POST',
          body: JSON.stringify({ toStatus: next, actorId: 'u-marcus' }),
        }
      );
      assert.equal(res.status, 200);
      assert.equal(res.body.status, next);
      if (next === 'resolved') assert.ok(res.body.resolvedAt);
      if (next === 'closed') assert.ok(res.body.closedAt);
    }

    // Reopen: closed -> in_progress clears resolvedAt and closedAt
    const reopened = await api<TicketDetail>(
      `/api/tickets/${createdTicketId}/transition`,
      {
        method: 'POST',
        body: JSON.stringify({ toStatus: 'in_progress', actorId: 'u-marcus' }),
      }
    );
    assert.equal(reopened.status, 200);
    assert.equal(reopened.body.status, 'in_progress');
    assert.equal(reopened.body.resolvedAt, null);
    assert.equal(reopened.body.closedAt, null);
  });

  it('updates assignment, queue, and priority with full audit logging', async () => {
    const { status, body } = await api<TicketDetail>(
      `/api/tickets/${createdTicketId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          actorId: 'u-maya',
          assigneeId: 'u-marcus',
          queueId: 'q-facilities',
          priority: 'urgent',
        }),
      }
    );

    assert.equal(status, 200);
    assert.equal(body.assigneeId, 'u-marcus');
    assert.equal(body.queueId, 'q-facilities');
    assert.equal(body.priority, 'urgent');

    const actions = body.activities.map((a) => a.action);
    assert.ok(actions.includes('assigned'));
    assert.ok(actions.includes('queue_changed'));
    assert.ok(actions.includes('priority_changed'));
  });

  it('enforces internal note visibility and role permissions', async () => {
    // Staff cannot post internal notes
    const staffInternal = await api<{ error: string }>(
      `/api/tickets/${createdTicketId}/comments`,
      {
        method: 'POST',
        body: JSON.stringify({
          authorId: 'u-priya',
          body: 'Should not be allowed',
          isInternal: true,
        }),
      }
    );
    assert.equal(staffInternal.status, 403);

    // Agent posts internal note and public reply
    const noteRes = await api<TicketDetail>(
      `/api/tickets/${createdTicketId}/comments`,
      {
        method: 'POST',
        body: JSON.stringify({
          authorId: 'u-marcus',
          body: 'Internal check: spare dock available in storage closet B.',
          isInternal: true,
        }),
      }
    );
    assert.equal(noteRes.status, 201);

    const publicRes = await api<TicketDetail>(
      `/api/tickets/${createdTicketId}/comments`,
      {
        method: 'POST',
        body: JSON.stringify({
          authorId: 'u-marcus',
          body: 'We will swap your docking station at 2 PM.',
          isInternal: false,
        }),
      }
    );
    assert.equal(publicRes.status, 201);
    assert.equal(publicRes.body.comments.length, 2);

    // Staff view hides internal notes
    const staffView = await api<TicketDetail>(
      `/api/tickets/${createdTicketId}?role=staff`
    );
    assert.equal(staffView.status, 200);
    assert.equal(staffView.body.comments.length, 1);
    assert.equal(staffView.body.comments[0].isInternal, false);
  });

  it('filters and paginates tickets by queue, unassigned, and search query', async () => {
    const page1 = await api<PaginatedTicketsResponse>(
      '/api/tickets?page=1&pageSize=5'
    );
    assert.equal(page1.status, 200);
    assert.equal(page1.body.tickets.length, 5);
    assert.equal(page1.body.total, 15);
    assert.equal(page1.body.totalPages, 3);
    assert.equal(page1.body.page, 1);

    const page2 = await api<PaginatedTicketsResponse>(
      '/api/tickets?page=2&pageSize=5'
    );
    assert.equal(page2.status, 200);
    assert.equal(page2.body.tickets.length, 5);
    assert.notEqual(page1.body.tickets[0].id, page2.body.tickets[0].id);

    const unassigned = await api<PaginatedTicketsResponse>(
      '/api/tickets?assigneeId=unassigned&status=open'
    );
    assert.equal(unassigned.status, 200);
    assert.ok(unassigned.body.tickets.length >= 1);
    assert.ok(unassigned.body.tickets.every((t) => t.assigneeId === null));

    const search = await api<PaginatedTicketsResponse>(
      '/api/tickets?search=TCK-115'
    );
    assert.equal(search.status, 200);
    assert.equal(search.body.tickets.length, 1);
    assert.equal(search.body.tickets[0].ticketKey, 'TCK-115');
  });
});
