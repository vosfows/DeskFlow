import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { createDatabase, type DbClient, type SqlParam } from './db.js';
import {
  canTransition,
  STATUS_META,
  STATUS_TRANSITIONS,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type AgentWorkload,
  type BootstrapPayload,
  type DashboardAnalytics,
  type DashboardStats,
  type PaginatedTicketsResponse,
  type Queue,
  type Ticket,
  type TicketActivity,
  type TicketComment,
  type TicketDetail,
  type TicketPriority,
  type TicketStatus,
  type User,
  type UserRole,
} from '../shared/types.js';

const createTicketSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(200),
  description: z.string().trim().min(5, 'Description must be at least 5 characters').max(5000),
  queueId: z.string().min(1),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  requesterId: z.string().min(1),
  assigneeId: z.string().nullable().optional(),
  location: z.string().trim().max(120).optional().default(''),
  tags: z.array(z.string().trim().min(1).max(32)).max(8).optional().default([]),
});

const updateTicketSchema = z.object({
  actorId: z.string().min(1),
  title: z.string().trim().min(3).max(200).optional(),
  description: z.string().trim().min(5).max(5000).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  queueId: z.string().min(1).optional(),
  assigneeId: z.string().nullable().optional(),
  location: z.string().trim().max(120).optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(8).optional(),
});

const transitionSchema = z.object({
  toStatus: z.enum([
    'new',
    'triaged',
    'in_progress',
    'waiting_on_requester',
    'resolved',
    'closed',
  ]),
  actorId: z.string().min(1),
  note: z.string().trim().max(2000).optional(),
  isInternalNote: z.boolean().optional().default(false),
});

const createCommentSchema = z.object({
  authorId: z.string().min(1),
  body: z.string().trim().min(1, 'Comment cannot be empty').max(4000),
  isInternal: z.boolean().optional().default(false),
});

const createQueueSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().min(2).max(200),
  slaHours: z.number().int().min(1).max(720).default(24),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#2563eb'),
});

interface RawTicketRow {
  id: string;
  ticket_key: string;
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  queue_id: string;
  queue_name: string;
  queue_color: string;
  requester_id: string;
  requester_name: string;
  requester_department: string;
  assignee_id: string | null;
  assignee_name: string | null;
  assignee_avatar_color: string | null;
  location: string;
  tags_json: string;
  sla_due_at: string;
  resolved_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
  comment_count: number | string;
}

function mapTicket(row: RawTicketRow): Ticket {
  const isTerminal = STATUS_META[row.status].isTerminal;
  const isSlaBreached =
    !isTerminal && new Date(row.sla_due_at).getTime() < Date.now();
  let tags: string[] = [];
  try {
    tags = JSON.parse(row.tags_json || '[]');
  } catch {
    tags = [];
  }

  return {
    id: row.id,
    ticketKey: row.ticket_key,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    queueId: row.queue_id,
    queueName: row.queue_name,
    queueColor: row.queue_color,
    requesterId: row.requester_id,
    requesterName: row.requester_name,
    requesterDepartment: row.requester_department,
    assigneeId: row.assignee_id,
    assigneeName: row.assignee_name,
    assigneeAvatarColor: row.assignee_avatar_color,
    location: row.location,
    tags,
    slaDueAt: row.sla_due_at,
    isSlaBreached,
    resolvedAt: row.resolved_at,
    closedAt: row.closed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    commentCount: Number(row.comment_count ?? 0),
  };
}

const TICKET_BASE_SELECT = `
  SELECT
    t.id,
    t.ticket_key,
    t.title,
    t.description,
    t.status,
    t.priority,
    t.queue_id,
    q.name AS queue_name,
    q.color AS queue_color,
    t.requester_id,
    req.name AS requester_name,
    req.department AS requester_department,
    t.assignee_id,
    asg.name AS assignee_name,
    asg.avatar_color AS assignee_avatar_color,
    t.location,
    t.tags_json,
    t.sla_due_at,
    t.resolved_at,
    t.closed_at,
    t.created_at,
    t.updated_at,
    (SELECT COUNT(*) FROM ticket_comments c WHERE c.ticket_id = t.id) AS comment_count
  FROM tickets t
  JOIN queues q ON q.id = t.queue_id
  JOIN users req ON req.id = t.requester_id
  LEFT JOIN users asg ON asg.id = t.assignee_id
`;

async function getTicketDetail(
  db: DbClient,
  ticketId: string,
  viewerRole?: UserRole
): Promise<TicketDetail | null> {
  const row = await db.get<RawTicketRow>(
    `${TICKET_BASE_SELECT} WHERE t.id = $1`,
    [ticketId]
  );

  if (!row) return null;

  const ticket = mapTicket(row);

  const commentQuery =
    viewerRole === 'staff'
      ? `
        SELECT c.id, c.ticket_id, c.author_id, u.name AS author_name,
               u.role AS author_role, u.avatar_color AS author_avatar_color,
               c.body, c.is_internal, c.created_at
        FROM ticket_comments c
        JOIN users u ON u.id = c.author_id
        WHERE c.ticket_id = $1 AND c.is_internal = 0
        ORDER BY c.created_at ASC
      `
      : `
        SELECT c.id, c.ticket_id, c.author_id, u.name AS author_name,
               u.role AS author_role, u.avatar_color AS author_avatar_color,
               c.body, c.is_internal, c.created_at
        FROM ticket_comments c
        JOIN users u ON u.id = c.author_id
        WHERE c.ticket_id = $1
        ORDER BY c.created_at ASC
      `;

  const commentRows = await db.all<{
    id: string;
    ticket_id: string;
    author_id: string;
    author_name: string;
    author_role: UserRole;
    author_avatar_color: string;
    body: string;
    is_internal: number | boolean;
    created_at: string;
  }>(commentQuery, [ticketId]);

  const comments: TicketComment[] = commentRows.map((c) => ({
    id: c.id,
    ticketId: c.ticket_id,
    authorId: c.author_id,
    authorName: c.author_name,
    authorRole: c.author_role,
    authorAvatarColor: c.author_avatar_color,
    body: c.body,
    isInternal: Boolean(c.is_internal),
    createdAt: c.created_at,
  }));

  const activityRows = await db.all<{
    id: string;
    ticket_id: string;
    actor_id: string;
    actor_name: string;
    action: string;
    field: string | null;
    old_value: string | null;
    new_value: string | null;
    created_at: string;
  }>(
    `
      SELECT a.id, a.ticket_id, a.actor_id, u.name AS actor_name,
             a.action, a.field, a.old_value, a.new_value, a.created_at
      FROM ticket_activities a
      JOIN users u ON u.id = a.actor_id
      WHERE a.ticket_id = $1
      ORDER BY a.created_at ASC
    `,
    [ticketId]
  );

  const activities: TicketActivity[] = activityRows.map((a) => ({
    id: a.id,
    ticketId: a.ticket_id,
    actorId: a.actor_id,
    actorName: a.actor_name,
    action: a.action,
    field: a.field,
    oldValue: a.old_value,
    newValue: a.new_value,
    createdAt: a.created_at,
  }));

  return {
    ...ticket,
    comments,
    activities,
    allowedTransitions: STATUS_TRANSITIONS[ticket.status],
  };
}

async function logActivity(
  db: DbClient,
  ticketId: string,
  actorId: string,
  action: string,
  field: string | null,
  oldValue: string | null,
  newValue: string | null,
  createdAt: string
): Promise<void> {
  await db.run(
    `INSERT INTO ticket_activities (id, ticket_id, actor_id, action, field, old_value, new_value, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      crypto.randomUUID(),
      ticketId,
      actorId,
      action,
      field,
      oldValue,
      newValue,
      createdAt,
    ]
  );
}

async function fetchStats(db: DbClient, nowIso: string): Promise<DashboardStats> {
  const statsRow = await db.get<Record<string, number | string | null>>(
    `
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status NOT IN ('resolved', 'closed') THEN 1 ELSE 0 END) AS open,
        SUM(CASE WHEN status NOT IN ('resolved', 'closed') AND assignee_id IS NULL THEN 1 ELSE 0 END) AS unassigned,
        SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress,
        SUM(CASE WHEN status = 'waiting_on_requester' THEN 1 ELSE 0 END) AS waiting_on_requester,
        SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) AS resolved,
        SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) AS closed,
        SUM(CASE WHEN status NOT IN ('resolved', 'closed') AND priority = 'urgent' THEN 1 ELSE 0 END) AS urgent_open,
        SUM(CASE WHEN status NOT IN ('resolved', 'closed') AND sla_due_at < $1 THEN 1 ELSE 0 END) AS sla_breached
      FROM tickets
    `,
    [nowIso]
  );

  return {
    total: Number(statsRow?.total ?? 0),
    open: Number(statsRow?.open ?? 0),
    unassigned: Number(statsRow?.unassigned ?? 0),
    inProgress: Number(statsRow?.in_progress ?? 0),
    waitingOnRequester: Number(statsRow?.waiting_on_requester ?? 0),
    resolved: Number(statsRow?.resolved ?? 0),
    closed: Number(statsRow?.closed ?? 0),
    urgentOpen: Number(statsRow?.urgent_open ?? 0),
    slaBreached: Number(statsRow?.sla_breached ?? 0),
  };
}

export function createApp(dbPath?: string): {
  app: express.Express;
  db: DbClient;
} {
  const db = createDatabase(dbPath);
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.get('/api/health', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      await db.ensureReady();
      res.json({
        status: 'ok',
        dialect: db.dialect,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/bootstrap', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const userRows = await db.all<{
        id: string;
        name: string;
        email: string;
        role: UserRole;
        department: string;
        avatar_color: string;
      }>(
        'SELECT id, name, email, role, department, avatar_color FROM users ORDER BY role ASC, name ASC'
      );

      const users: User[] = userRows.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        department: u.department,
        avatarColor: u.avatar_color,
      }));

      const queueRows = await db.all<{
        id: string;
        slug: string;
        name: string;
        description: string;
        sla_hours: number | string;
        color: string;
        total_count: number | string;
        open_count: number | string | null;
        unassigned_count: number | string | null;
      }>(
        `
          SELECT
            q.id, q.slug, q.name, q.description, q.sla_hours, q.color,
            COUNT(t.id) AS total_count,
            SUM(CASE WHEN t.status NOT IN ('resolved', 'closed') THEN 1 ELSE 0 END) AS open_count,
            SUM(CASE WHEN t.status NOT IN ('resolved', 'closed') AND t.assignee_id IS NULL THEN 1 ELSE 0 END) AS unassigned_count
          FROM queues q
          LEFT JOIN tickets t ON t.queue_id = q.id
          GROUP BY q.id, q.slug, q.name, q.description, q.sla_hours, q.color
          ORDER BY q.name ASC
        `
      );

      const queues: Queue[] = queueRows.map((q) => ({
        id: q.id,
        slug: q.slug,
        name: q.name,
        description: q.description,
        slaHours: Number(q.sla_hours),
        color: q.color,
        totalCount: Number(q.total_count ?? 0),
        openCount: Number(q.open_count ?? 0),
        unassignedCount: Number(q.unassigned_count ?? 0),
      }));

      const stats = await fetchStats(db, new Date().toISOString());
      const payload: BootstrapPayload = { users, queues, stats };
      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/dashboard', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const nowIso = new Date().toISOString();
      const stats = await fetchStats(db, nowIso);

      const statusRows = await db.all<{ status: TicketStatus; count: number | string }>(
        'SELECT status, COUNT(*) AS count FROM tickets GROUP BY status'
      );
      const statusMap = new Map(statusRows.map((r) => [r.status, Number(r.count)]));
      const byStatus = TICKET_STATUSES.map((s) => ({
        status: s,
        count: statusMap.get(s) ?? 0,
      }));

      const priorityRows = await db.all<{ priority: TicketPriority; count: number | string }>(
        "SELECT priority, COUNT(*) AS count FROM tickets WHERE status NOT IN ('resolved', 'closed') GROUP BY priority"
      );
      const priorityMap = new Map(
        priorityRows.map((r) => [r.priority, Number(r.count)])
      );
      const byPriority = TICKET_PRIORITIES.map((p) => ({
        priority: p,
        count: priorityMap.get(p) ?? 0,
      }));

      const queueRows = await db.all<{
        queue_id: string;
        name: string;
        color: string;
        sla_hours: number | string;
        total_count: number | string;
        open_count: number | string | null;
        unassigned_count: number | string | null;
        breached_count: number | string | null;
      }>(
        `
          SELECT
            q.id AS queue_id,
            q.name,
            q.color,
            q.sla_hours,
            COUNT(t.id) AS total_count,
            SUM(CASE WHEN t.status NOT IN ('resolved', 'closed') THEN 1 ELSE 0 END) AS open_count,
            SUM(CASE WHEN t.status NOT IN ('resolved', 'closed') AND t.assignee_id IS NULL THEN 1 ELSE 0 END) AS unassigned_count,
            SUM(CASE WHEN t.status NOT IN ('resolved', 'closed') AND t.sla_due_at < $1 THEN 1 ELSE 0 END) AS breached_count
          FROM queues q
          LEFT JOIN tickets t ON t.queue_id = q.id
          GROUP BY q.id, q.name, q.color, q.sla_hours
          ORDER BY open_count DESC, q.name ASC
        `,
        [nowIso]
      );

      const byQueue = queueRows.map((q) => ({
        queueId: q.queue_id,
        name: q.name,
        color: q.color,
        slaHours: Number(q.sla_hours),
        totalCount: Number(q.total_count ?? 0),
        openCount: Number(q.open_count ?? 0),
        unassignedCount: Number(q.unassigned_count ?? 0),
        breachedCount: Number(q.breached_count ?? 0),
      }));

      const agentRows = await db.all<{
        user_id: string;
        name: string;
        department: string;
        avatar_color: string;
        open_count: number | string | null;
        in_progress_count: number | string | null;
        resolved_count: number | string | null;
      }>(
        `
          SELECT
            u.id AS user_id,
            u.name,
            u.department,
            u.avatar_color,
            SUM(CASE WHEN t.status NOT IN ('resolved', 'closed') THEN 1 ELSE 0 END) AS open_count,
            SUM(CASE WHEN t.status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress_count,
            SUM(CASE WHEN t.status IN ('resolved', 'closed') THEN 1 ELSE 0 END) AS resolved_count
          FROM users u
          LEFT JOIN tickets t ON t.assignee_id = u.id
          WHERE u.role IN ('agent', 'admin')
          GROUP BY u.id, u.name, u.department, u.avatar_color
          ORDER BY open_count DESC, u.name ASC
        `
      );

      const agentWorkload: AgentWorkload[] = agentRows.map((a) => ({
        userId: a.user_id,
        name: a.name,
        department: a.department,
        avatarColor: a.avatar_color,
        openCount: Number(a.open_count ?? 0),
        inProgressCount: Number(a.in_progress_count ?? 0),
        resolvedCount: Number(a.resolved_count ?? 0),
      }));

      const urgentRows = await db.all<RawTicketRow>(
        `
          ${TICKET_BASE_SELECT}
          WHERE t.status NOT IN ('resolved', 'closed')
            AND (t.priority IN ('urgent', 'high') OR t.assignee_id IS NULL OR t.sla_due_at < $1)
          ORDER BY
            CASE WHEN t.sla_due_at < $1 THEN 0 ELSE 1 END ASC,
            CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END ASC,
            t.created_at ASC
          LIMIT 6
        `,
        [nowIso]
      );

      const recentRows = await db.all<{
        id: string;
        ticket_id: string;
        actor_id: string;
        actor_name: string;
        action: string;
        field: string | null;
        old_value: string | null;
        new_value: string | null;
        created_at: string;
        ticket_key: string;
        ticket_title: string;
      }>(
        `
          SELECT
            a.id, a.ticket_id, a.actor_id, u.name AS actor_name,
            a.action, a.field, a.old_value, a.new_value, a.created_at,
            t.ticket_key, t.title AS ticket_title
          FROM ticket_activities a
          JOIN users u ON u.id = a.actor_id
          JOIN tickets t ON t.id = a.ticket_id
          ORDER BY a.created_at DESC
          LIMIT 8
        `
      );

      const analytics: DashboardAnalytics = {
        stats,
        byStatus,
        byPriority,
        byQueue,
        agentWorkload,
        urgentTickets: urgentRows.map(mapTicket),
        recentActivity: recentRows.map((r) => ({
          id: r.id,
          ticketId: r.ticket_id,
          actorId: r.actor_id,
          actorName: r.actor_name,
          action: r.action,
          field: r.field,
          oldValue: r.old_value,
          newValue: r.new_value,
          createdAt: r.created_at,
          ticketKey: r.ticket_key,
          ticketTitle: r.ticket_title,
        })),
      };

      res.json(analytics);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/queues', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createQueueSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid queue data', details: parsed.error.flatten() });
        return;
      }

      const { name, description, slaHours, color } = parsed.data;
      const slug = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const id = `q-${slug}-${crypto.randomBytes(2).toString('hex')}`;
      const uniqueSlug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;

      await db.run(
        'INSERT INTO queues (id, slug, name, description, sla_hours, color) VALUES ($1, $2, $3, $4, $5, $6)',
        [id, uniqueSlug, name, description, slaHours, color]
      );

      res.status(201).json({
        id,
        slug: uniqueSlug,
        name,
        description,
        slaHours,
        color,
        openCount: 0,
        unassignedCount: 0,
        totalCount: 0,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/tickets', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const {
        queueId,
        status,
        priority,
        assigneeId,
        requesterId,
        search,
        sort,
        page: pageParam,
        pageSize: pageSizeParam,
      } = req.query;

      const conditions: string[] = [];
      const params: SqlParam[] = [];
      const addParam = (val: SqlParam) => {
        params.push(val);
        return `$${params.length}`;
      };

      if (typeof queueId === 'string' && queueId && queueId !== 'all') {
        conditions.push(`t.queue_id = ${addParam(queueId)}`);
      }
      if (typeof status === 'string' && status && status !== 'all') {
        if (status === 'open') {
          conditions.push("t.status NOT IN ('resolved', 'closed')");
        } else {
          conditions.push(`t.status = ${addParam(status)}`);
        }
      }
      if (typeof priority === 'string' && priority && priority !== 'all') {
        conditions.push(`t.priority = ${addParam(priority)}`);
      }
      if (typeof assigneeId === 'string' && assigneeId && assigneeId !== 'all') {
        if (assigneeId === 'unassigned') {
          conditions.push('t.assignee_id IS NULL');
        } else {
          conditions.push(`t.assignee_id = ${addParam(assigneeId)}`);
        }
      }
      if (typeof requesterId === 'string' && requesterId && requesterId !== 'all') {
        conditions.push(`t.requester_id = ${addParam(requesterId)}`);
      }
      if (typeof search === 'string' && search.trim()) {
        const like = `%${search.trim().toLowerCase()}%`;
        const p = addParam(like);
        conditions.push(
          `(LOWER(t.ticket_key) LIKE ${p} OR LOWER(t.title) LIKE ${p} OR LOWER(t.description) LIKE ${p} OR LOWER(req.name) LIKE ${p} OR LOWER(t.location) LIKE ${p})`
        );
      }

      const whereClause =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      let orderClause = 'ORDER BY t.updated_at DESC';
      if (sort === 'priority') {
        orderClause = `
          ORDER BY
            CASE t.priority
              WHEN 'urgent' THEN 1
              WHEN 'high' THEN 2
              WHEN 'medium' THEN 3
              WHEN 'low' THEN 4
            END ASC,
            t.created_at ASC
        `;
      } else if (sort === 'sla') {
        orderClause = 'ORDER BY t.sla_due_at ASC';
      } else if (sort === 'newest') {
        orderClause = 'ORDER BY t.created_at DESC';
      } else if (sort === 'key') {
        orderClause = 'ORDER BY t.ticket_key DESC';
      }

      const countRow = await db.get<{ total: number | string }>(
        `SELECT COUNT(*) AS total FROM tickets t JOIN users req ON req.id = t.requester_id ${whereClause}`,
        params
      );
      const total = Number(countRow?.total ?? 0);

      const parsedPage = Math.max(1, Number(pageParam) || 1);
      const parsedPageSize = Math.min(50, Math.max(1, Number(pageSizeParam) || 10));
      const totalPages = Math.max(1, Math.ceil(total / parsedPageSize));
      const safePage = Math.min(parsedPage, totalPages);
      const offset = (safePage - 1) * parsedPageSize;

      const limitPlaceholder = `$${params.length + 1}`;
      const offsetPlaceholder = `$${params.length + 2}`;

      const rows = await db.all<RawTicketRow>(
        `${TICKET_BASE_SELECT} ${whereClause} ${orderClause} LIMIT ${limitPlaceholder} OFFSET ${offsetPlaceholder}`,
        [...params, parsedPageSize, offset]
      );

      const payload: PaginatedTicketsResponse = {
        tickets: rows.map(mapTicket),
        total,
        page: safePage,
        pageSize: parsedPageSize,
        totalPages,
      };
      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/tickets', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createTicketSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid ticket payload', details: parsed.error.flatten() });
        return;
      }

      const data = parsed.data;
      const queue = await db.get<{ id: string; name: string; sla_hours: number | string }>(
        'SELECT id, name, sla_hours FROM queues WHERE id = $1',
        [data.queueId]
      );
      if (!queue) {
        res.status(404).json({ error: 'Queue not found' });
        return;
      }

      const requester = await db.get<{ id: string; name: string }>(
        'SELECT id, name FROM users WHERE id = $1',
        [data.requesterId]
      );
      if (!requester) {
        res.status(404).json({ error: 'Requester not found' });
        return;
      }

      let assigneeName: string | null = null;
      if (data.assigneeId) {
        const assignee = await db.get<{ id: string; name: string }>(
          'SELECT id, name FROM users WHERE id = $1',
          [data.assigneeId]
        );
        if (!assignee) {
          res.status(404).json({ error: 'Assignee not found' });
          return;
        }
        assigneeName = assignee.name;
      }

      const seqRow = await db.get<{ next_num: number | string }>(
        'SELECT next_num FROM ticket_seq WHERE id = 1'
      );
      const nextNum = Number(seqRow?.next_num ?? 115);
      await db.run('UPDATE ticket_seq SET next_num = $1 WHERE id = 1', [
        nextNum + 1,
      ]);

      const id = `t-${nextNum}`;
      const ticketKey = `TCK-${nextNum}`;
      const now = new Date();
      const nowIso = now.toISOString();
      const slaDueIso = new Date(
        now.getTime() + Number(queue.sla_hours) * 3600 * 1000
      ).toISOString();

      await db.run(
        `
          INSERT INTO tickets (
            id, ticket_key, title, description, status, priority,
            queue_id, requester_id, assignee_id, location, tags_json,
            sla_due_at, resolved_at, closed_at, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, 'new', $5, $6, $7, $8, $9, $10, $11, NULL, NULL, $12, $13)
        `,
        [
          id,
          ticketKey,
          data.title,
          data.description,
          data.priority,
          data.queueId,
          data.requesterId,
          data.assigneeId ?? null,
          data.location,
          JSON.stringify(data.tags),
          slaDueIso,
          nowIso,
          nowIso,
        ]
      );

      await logActivity(db, id, data.requesterId, 'created', null, null, 'new', nowIso);
      if (assigneeName) {
        await logActivity(
          db,
          id,
          data.requesterId,
          'assigned',
          'assignee',
          null,
          assigneeName,
          nowIso
        );
      }

      const detail = await getTicketDetail(db, id);
      res.status(201).json(detail);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/tickets/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ticketId = String(req.params.id);
      const role = req.query.role as UserRole | undefined;
      const detail = await getTicketDetail(db, ticketId, role);
      if (!detail) {
        res.status(404).json({ error: 'Ticket not found' });
        return;
      }
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/tickets/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ticketId = String(req.params.id);
      const parsed = updateTicketSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid update payload', details: parsed.error.flatten() });
        return;
      }

      const existing = await db.get<Record<string, string | null>>(
        'SELECT * FROM tickets WHERE id = $1',
        [ticketId]
      );
      if (!existing) {
        res.status(404).json({ error: 'Ticket not found' });
        return;
      }

      const data = parsed.data;
      const nowIso = new Date().toISOString();
      const updates: string[] = [];
      const values: SqlParam[] = [];
      const addVal = (v: SqlParam) => {
        values.push(v);
        return `$${values.length}`;
      };

      if (data.title !== undefined && data.title !== existing.title) {
        updates.push(`title = ${addVal(data.title)}`);
        await logActivity(db, ticketId, data.actorId, 'updated', 'title', existing.title, data.title, nowIso);
      }
      if (data.description !== undefined && data.description !== existing.description) {
        updates.push(`description = ${addVal(data.description)}`);
        await logActivity(db, ticketId, data.actorId, 'updated', 'description', null, 'Updated description', nowIso);
      }
      if (data.priority !== undefined && data.priority !== existing.priority) {
        updates.push(`priority = ${addVal(data.priority)}`);
        await logActivity(db, ticketId, data.actorId, 'priority_changed', 'priority', existing.priority, data.priority, nowIso);
      }
      if (data.location !== undefined && data.location !== existing.location) {
        updates.push(`location = ${addVal(data.location)}`);
        await logActivity(db, ticketId, data.actorId, 'updated', 'location', existing.location, data.location, nowIso);
      }
      if (data.tags !== undefined) {
        const nextJson = JSON.stringify(data.tags);
        if (nextJson !== existing.tags_json) {
          updates.push(`tags_json = ${addVal(nextJson)}`);
        }
      }
      if (data.queueId !== undefined && data.queueId !== existing.queue_id) {
        const nextQueue = await db.get<{ id: string; name: string }>(
          'SELECT id, name FROM queues WHERE id = $1',
          [data.queueId]
        );
        if (!nextQueue) {
          res.status(404).json({ error: 'Target queue not found' });
          return;
        }
        const prevQueue = await db.get<{ name: string }>(
          'SELECT name FROM queues WHERE id = $1',
          [existing.queue_id]
        );
        updates.push(`queue_id = ${addVal(data.queueId)}`);
        await logActivity(
          db,
          ticketId,
          data.actorId,
          'queue_changed',
          'queue',
          prevQueue?.name ?? existing.queue_id,
          nextQueue.name,
          nowIso
        );
      }
      if (data.assigneeId !== undefined && data.assigneeId !== existing.assignee_id) {
        let nextAssigneeName: string | null = 'Unassigned';
        if (data.assigneeId !== null) {
          const nextUser = await db.get<{ id: string; name: string }>(
            'SELECT id, name FROM users WHERE id = $1',
            [data.assigneeId]
          );
          if (!nextUser) {
            res.status(404).json({ error: 'Target assignee not found' });
            return;
          }
          nextAssigneeName = nextUser.name;
        }
        let prevAssigneeName: string | null = 'Unassigned';
        if (existing.assignee_id) {
          const prevUser = await db.get<{ name: string }>(
            'SELECT name FROM users WHERE id = $1',
            [existing.assignee_id]
          );
          prevAssigneeName = prevUser?.name ?? existing.assignee_id;
        }
        updates.push(`assignee_id = ${addVal(data.assigneeId)}`);
        await logActivity(
          db,
          ticketId,
          data.actorId,
          data.assigneeId ? 'assigned' : 'unassigned',
          'assignee',
          prevAssigneeName,
          nextAssigneeName,
          nowIso
        );
      }

      if (updates.length > 0) {
        updates.push(`updated_at = ${addVal(nowIso)}`);
        const idPlaceholder = addVal(ticketId);
        await db.run(
          `UPDATE tickets SET ${updates.join(', ')} WHERE id = ${idPlaceholder}`,
          values
        );
      }

      const detail = await getTicketDetail(db, ticketId);
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/tickets/:id/transition', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ticketId = String(req.params.id);
      const parsed = transitionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid transition payload', details: parsed.error.flatten() });
        return;
      }

      const existing = await db.get<{
        id: string;
        status: TicketStatus;
        resolved_at: string | null;
        closed_at: string | null;
      }>('SELECT id, status, resolved_at, closed_at FROM tickets WHERE id = $1', [
        ticketId,
      ]);

      if (!existing) {
        res.status(404).json({ error: 'Ticket not found' });
        return;
      }

      const { toStatus, actorId, note, isInternalNote } = parsed.data;
      if (!canTransition(existing.status, toStatus)) {
        res.status(400).json({
          error: `Invalid status transition from "${existing.status}" to "${toStatus}"`,
          allowedTransitions: STATUS_TRANSITIONS[existing.status],
        });
        return;
      }

      const nowIso = new Date().toISOString();
      let resolvedAt = existing.resolved_at;
      let closedAt = existing.closed_at;

      if (toStatus === 'resolved') {
        resolvedAt = nowIso;
      } else if (toStatus === 'closed') {
        closedAt = nowIso;
        if (!resolvedAt) resolvedAt = nowIso;
      } else if (toStatus === 'in_progress') {
        closedAt = null;
        if (existing.status === 'resolved' || existing.status === 'closed') {
          resolvedAt = null;
        }
      }

      await db.run(
        `UPDATE tickets
         SET status = $1, resolved_at = $2, closed_at = $3, updated_at = $4
         WHERE id = $5`,
        [toStatus, resolvedAt, closedAt, nowIso, ticketId]
      );

      await logActivity(
        db,
        ticketId,
        actorId,
        'status_changed',
        'status',
        existing.status,
        toStatus,
        nowIso
      );

      if (note && note.length > 0) {
        await db.run(
          `INSERT INTO ticket_comments (id, ticket_id, author_id, body, is_internal, created_at)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            crypto.randomUUID(),
            ticketId,
            actorId,
            note,
            isInternalNote ? 1 : 0,
            nowIso,
          ]
        );
      }

      const detail = await getTicketDetail(db, ticketId);
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/tickets/:id/comments', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ticketId = String(req.params.id);
      const parsed = createCommentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid comment payload', details: parsed.error.flatten() });
        return;
      }

      const ticketExists = await db.get('SELECT id FROM tickets WHERE id = $1', [
        ticketId,
      ]);
      if (!ticketExists) {
        res.status(404).json({ error: 'Ticket not found' });
        return;
      }

      const author = await db.get<{ id: string; role: UserRole }>(
        'SELECT id, role FROM users WHERE id = $1',
        [parsed.data.authorId]
      );
      if (!author) {
        res.status(404).json({ error: 'Author not found' });
        return;
      }

      if (parsed.data.isInternal && author.role === 'staff') {
        res.status(403).json({ error: 'Staff requesters cannot post internal notes' });
        return;
      }

      const nowIso = new Date().toISOString();
      await db.run(
        `INSERT INTO ticket_comments (id, ticket_id, author_id, body, is_internal, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          crypto.randomUUID(),
          ticketId,
          parsed.data.authorId,
          parsed.data.body,
          parsed.data.isInternal ? 1 : 0,
          nowIso,
        ]
      );

      await db.run('UPDATE tickets SET updated_at = $1 WHERE id = $2', [
        nowIso,
        ticketId,
      ]);

      await logActivity(
        db,
        ticketId,
        parsed.data.authorId,
        parsed.data.isInternal ? 'internal_note' : 'commented',
        null,
        null,
        null,
        nowIso
      );

      const detail = await getTicketDetail(
        db,
        ticketId,
        author.role === 'staff' ? 'staff' : undefined
      );
      res.status(201).json(detail);
    } catch (err) {
      next(err);
    }
  });

  // Serve built frontend locally (on Vercel, CDN serves dist/ directly)
  if (!process.env.VERCEL) {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(path.join(distDir, 'index.html'))) {
      app.use(express.static(distDir));
      app.get('/{*splat}', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  // Global error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[DeskFlow API Error]', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Internal server error',
    });
  });

  return { app, db };
}
