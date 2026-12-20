import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { neon } from '@neondatabase/serverless';

export type SqlParam = string | number | null;

export interface DbClient {
  readonly dialect: 'postgres' | 'sqlite';
  ensureReady(): Promise<void>;
  all<T = Record<string, unknown>>(
    sql: string,
    params?: SqlParam[]
  ): Promise<T[]>;
  get<T = Record<string, unknown>>(
    sql: string,
    params?: SqlParam[]
  ): Promise<T | undefined>;
  run(sql: string, params?: SqlParam[]): Promise<void>;
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL CHECK (role IN ('staff', 'agent', 'admin')),
    department TEXT NOT NULL,
    avatar_color TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS queues (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    sla_hours INTEGER NOT NULL DEFAULT 24,
    color TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ticket_seq (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    next_num INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS tickets (
    id TEXT PRIMARY KEY,
    ticket_key TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('new', 'triaged', 'in_progress', 'waiting_on_requester', 'resolved', 'closed')),
    priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
    queue_id TEXT NOT NULL REFERENCES queues(id),
    requester_id TEXT NOT NULL REFERENCES users(id),
    assignee_id TEXT REFERENCES users(id),
    location TEXT NOT NULL DEFAULT '',
    tags_json TEXT NOT NULL DEFAULT '[]',
    sla_due_at TEXT NOT NULL,
    resolved_at TEXT,
    closed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ticket_comments (
    id TEXT PRIMARY KEY,
    ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    author_id TEXT NOT NULL REFERENCES users(id),
    body TEXT NOT NULL,
    is_internal INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ticket_activities (
    id TEXT PRIMARY KEY,
    ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    actor_id TEXT NOT NULL REFERENCES users(id),
    action TEXT NOT NULL,
    field TEXT,
    old_value TEXT,
    new_value TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tickets_queue ON tickets(queue_id)`,
  `CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status)`,
  `CREATE INDEX IF NOT EXISTS idx_tickets_assignee ON tickets(assignee_id)`,
  `CREATE INDEX IF NOT EXISTS idx_tickets_updated ON tickets(updated_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_comments_ticket ON ticket_comments(ticket_id)`,
  `CREATE INDEX IF NOT EXISTS idx_activities_ticket ON ticket_activities(ticket_id)`,
];

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

function hoursFromNow(hours: number): string {
  return new Date(Date.now() + hours * 3600 * 1000).toISOString();
}

interface RawDbOps {
  get<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | undefined>;
  run(sql: string, params?: SqlParam[]): Promise<void>;
}

async function seedIfEmpty(db: RawDbOps): Promise<void> {
  const row = await db.get<{ count: number | string }>(
    'SELECT COUNT(*) AS count FROM users'
  );
  if (Number(row?.count ?? 0) > 0) return;

  const users = [
    ['u-maya', 'Maya Lin', 'maya.lin@company.internal', 'admin', 'Operations Lead', '#4f46e5'],
    ['u-marcus', 'Marcus Chen', 'marcus.chen@company.internal', 'agent', 'IT Support', '#0284c7'],
    ['u-elena', 'Elena Vance', 'elena.vance@company.internal', 'agent', 'Facilities', '#059669'],
    ['u-devon', 'Devon Brooks', 'devon.brooks@company.internal', 'agent', 'Security & Access', '#d97706'],
    ['u-priya', 'Priya Patel', 'priya.patel@company.internal', 'staff', 'Finance', '#7c3aed'],
    ['u-jordan', 'Jordan Alvarez', 'jordan.alvarez@company.internal', 'staff', 'Marketing', '#db2777'],
  ];
  for (const u of users) {
    await db.run(
      'INSERT INTO users (id, name, email, role, department, avatar_color) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING',
      u
    );
  }

  const queues = [
    ['q-it', 'it-support', 'IT Support', 'Laptops, VPN, software licenses, and network issues', 8, '#0284c7'],
    ['q-facilities', 'facilities', 'Facilities', 'Office HVAC, meeting rooms, desks, and building maintenance', 24, '#059669'],
    ['q-security', 'security-access', 'Security & Access', 'Badge access, SSO permissions, and security incidents', 4, '#dc2626'],
    ['q-hr', 'hr-ops', 'HR & Payroll', 'Onboarding equipment, payroll questions, and benefits', 24, '#7c3aed'],
  ];
  for (const q of queues) {
    await db.run(
      'INSERT INTO queues (id, slug, name, description, sla_hours, color) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING',
      q
    );
  }

  await db.run(
    'INSERT INTO ticket_seq (id, next_num) VALUES (1, 115) ON CONFLICT DO NOTHING'
  );

  const tickets = [
    {
      id: 't-101',
      key: 'TCK-101',
      title: 'VPN drops every 10 minutes on macOS 15.2',
      description:
        'Since updating my MacBook Pro yesterday evening, the corporate WireGuard VPN disconnects roughly every 10 minutes. Reconnecting works briefly, then drops again during ERP uploads.',
      status: 'in_progress',
      priority: 'urgent',
      queueId: 'q-it',
      requesterId: 'u-priya',
      assigneeId: 'u-marcus',
      location: 'HQ — Floor 4, Finance Wing',
      tags: ['vpn', 'macos', 'network'],
      slaDueAt: hoursFromNow(2),
      resolvedAt: null,
      closedAt: null,
      createdAt: hoursAgo(6),
      updatedAt: hoursAgo(1),
    },
    {
      id: 't-102',
      key: 'TCK-102',
      title: 'Badge reader at East Stairwell not unlocking',
      description:
        'Staff badges flash amber twice and do not release the magnetic lock on the 3rd-floor East Stairwell entrance. People have to walk around to the main lobby.',
      status: 'new',
      priority: 'urgent',
      queueId: 'q-security',
      requesterId: 'u-jordan',
      assigneeId: null,
      location: 'HQ — Floor 3, East Stairwell',
      tags: ['badge', 'physical-access'],
      slaDueAt: hoursAgo(1),
      resolvedAt: null,
      closedAt: null,
      createdAt: hoursAgo(5),
      updatedAt: hoursAgo(5),
    },
    {
      id: 't-103',
      key: 'TCK-103',
      title: 'Conference Room B projector has no HDMI signal',
      description:
        'We have a quarterly review in Room B at 3 PM. Plugging in three different laptops via the table HDMI cable shows "No Signal" on the ceiling projector.',
      status: 'triaged',
      priority: 'high',
      queueId: 'q-facilities',
      requesterId: 'u-jordan',
      assigneeId: 'u-elena',
      location: 'HQ — Floor 2, Room B',
      tags: ['av', 'meeting-room'],
      slaDueAt: hoursFromNow(18),
      resolvedAt: null,
      closedAt: null,
      createdAt: hoursAgo(4),
      updatedAt: hoursAgo(2),
    },
    {
      id: 't-104',
      key: 'TCK-104',
      title: 'Request Okta access to Tableau Finance workspace',
      description:
        'Need read/export permissions to the Q4 Budget & Variance Tableau workspace. Manager approval email has been forwarded to IT ops.',
      status: 'waiting_on_requester',
      priority: 'medium',
      queueId: 'q-security',
      requesterId: 'u-priya',
      assigneeId: 'u-devon',
      location: 'Remote',
      tags: ['okta', 'sso', 'tableau'],
      slaDueAt: hoursFromNow(6),
      resolvedAt: null,
      closedAt: null,
      createdAt: hoursAgo(14),
      updatedAt: hoursAgo(3),
    },
    {
      id: 't-105',
      key: 'TCK-105',
      title: 'New hire laptop & desk setup for Monday start',
      description:
        'Incoming Senior Designer starts Monday at 9 AM. Needs 16" MacBook Pro, 27" monitor, Figma Enterprise seat, and desk assignment near Brand team.',
      status: 'in_progress',
      priority: 'high',
      queueId: 'q-hr',
      requesterId: 'u-maya',
      assigneeId: 'u-marcus',
      location: 'HQ — Floor 2, Desk 2B-14',
      tags: ['onboarding', 'hardware'],
      slaDueAt: hoursFromNow(16),
      resolvedAt: null,
      closedAt: null,
      createdAt: hoursAgo(20),
      updatedAt: hoursAgo(4),
    },
    {
      id: 't-106',
      key: 'TCK-106',
      title: 'HVAC blowing cold air in North Pod workstations',
      description:
        'Thermostat in the North Pod reads 63°F all morning. Several team members are wearing coats at their desks.',
      status: 'new',
      priority: 'medium',
      queueId: 'q-facilities',
      requesterId: 'u-priya',
      assigneeId: null,
      location: 'HQ — Floor 4, North Pod',
      tags: ['hvac', 'comfort'],
      slaDueAt: hoursFromNow(22),
      resolvedAt: null,
      closedAt: null,
      createdAt: hoursAgo(2),
      updatedAt: hoursAgo(2),
    },
    {
      id: 't-107',
      key: 'TCK-107',
      title: 'Slack desktop notifications delayed by 5+ minutes',
      description:
        'Direct messages and channel mentions appear promptly on mobile, but the Windows desktop client lags by several minutes unless I click into the window.',
      status: 'new',
      priority: 'low',
      queueId: 'q-it',
      requesterId: 'u-jordan',
      assigneeId: null,
      location: 'HQ — Floor 2, Marketing',
      tags: ['slack', 'windows'],
      slaDueAt: hoursFromNow(7),
      resolvedAt: null,
      closedAt: null,
      createdAt: hoursAgo(1),
      updatedAt: hoursAgo(1),
    },
    {
      id: 't-108',
      key: 'TCK-108',
      title: 'Replace flickering LED panel above kitchen island',
      description:
        'The center ceiling panel above the 3rd-floor kitchenette flickers continuously and buzzes quietly.',
      status: 'resolved',
      priority: 'low',
      queueId: 'q-facilities',
      requesterId: 'u-maya',
      assigneeId: 'u-elena',
      location: 'HQ — Floor 3, Kitchenette',
      tags: ['lighting', 'maintenance'],
      slaDueAt: hoursAgo(12),
      resolvedAt: hoursAgo(6),
      closedAt: null,
      createdAt: hoursAgo(36),
      updatedAt: hoursAgo(6),
    },
    {
      id: 't-109',
      key: 'TCK-109',
      title: 'Phishing email reported from fake payroll domain',
      description:
        'Received an email claiming W-2 forms are ready at payroll-verify-portal.net. Forwarded headers to security; please check if others received it.',
      status: 'closed',
      priority: 'high',
      queueId: 'q-security',
      requesterId: 'u-priya',
      assigneeId: 'u-devon',
      location: 'HQ — Floor 4',
      tags: ['phishing', 'email-security'],
      slaDueAt: hoursAgo(40),
      resolvedAt: hoursAgo(42),
      closedAt: hoursAgo(30),
      createdAt: hoursAgo(44),
      updatedAt: hoursAgo(30),
    },
    {
      id: 't-110',
      key: 'TCK-110',
      title: 'Direct deposit bank account update stuck in pending',
      description:
        'Updated my routing number in the payroll portal three days ago, but the status still shows "Pending Verification" ahead of Friday payroll cutoff.',
      status: 'triaged',
      priority: 'high',
      queueId: 'q-hr',
      requesterId: 'u-jordan',
      assigneeId: 'u-maya',
      location: 'Remote',
      tags: ['payroll', 'urgent-cutoff'],
      slaDueAt: hoursFromNow(14),
      resolvedAt: null,
      closedAt: null,
      createdAt: hoursAgo(10),
      updatedAt: hoursAgo(5),
    },
    {
      id: 't-111',
      key: 'TCK-111',
      title: 'Standing desk motor unresponsive on Desk 4C-08',
      description:
        'Control pad displays E07 error and will not raise or lower. Unplugging for 5 minutes did not reset the controller.',
      status: 'new',
      priority: 'low',
      queueId: 'q-facilities',
      requesterId: 'u-priya',
      assigneeId: null,
      location: 'HQ — Floor 4, Desk 4C-08',
      tags: ['ergonomics', 'desk'],
      slaDueAt: hoursFromNow(20),
      resolvedAt: null,
      closedAt: null,
      createdAt: hoursAgo(3),
      updatedAt: hoursAgo(3),
    },
    {
      id: 't-112',
      key: 'TCK-112',
      title: 'Adobe Creative Cloud license expired mid-campaign',
      description:
        'Illustrator and Premiere Pro switched to read-only trial mode this morning. Need seat renewed before tomorrow afternoon client handoff.',
      status: 'in_progress',
      priority: 'high',
      queueId: 'q-it',
      requesterId: 'u-jordan',
      assigneeId: 'u-marcus',
      location: 'HQ — Floor 2, Marketing',
      tags: ['software', 'license'],
      slaDueAt: hoursFromNow(5),
      resolvedAt: null,
      closedAt: null,
      createdAt: hoursAgo(7),
      updatedAt: hoursAgo(2),
    },
    {
      id: 't-113',
      key: 'TCK-113',
      title: 'Request temporary contractor Wi-Fi voucher for audit team',
      description:
        'Three external auditors will be on-site Thursday and Friday in War Room A. Need isolated guest credentials with 48h expiry.',
      status: 'triaged',
      priority: 'medium',
      queueId: 'q-security',
      requesterId: 'u-priya',
      assigneeId: 'u-devon',
      location: 'HQ — Floor 4, War Room A',
      tags: ['wifi', 'guest-access'],
      slaDueAt: hoursFromNow(12),
      resolvedAt: null,
      closedAt: null,
      createdAt: hoursAgo(9),
      updatedAt: hoursAgo(4),
    },
    {
      id: 't-114',
      key: 'TCK-114',
      title: 'Update emergency contact and benefits beneficiary',
      description:
        'Unable to submit the updated beneficiary form in the HR self-service portal — button spins indefinitely after clicking Save.',
      status: 'resolved',
      priority: 'medium',
      queueId: 'q-hr',
      requesterId: 'u-jordan',
      assigneeId: 'u-maya',
      location: 'Remote',
      tags: ['benefits', 'portal'],
      slaDueAt: hoursAgo(4),
      resolvedAt: hoursAgo(8),
      closedAt: null,
      createdAt: hoursAgo(28),
      updatedAt: hoursAgo(8),
    },
  ];

  for (const t of tickets) {
    await db.run(
      `INSERT INTO tickets (
        id, ticket_key, title, description, status, priority,
        queue_id, requester_id, assignee_id, location, tags_json,
        sla_due_at, resolved_at, closed_at, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
      ON CONFLICT DO NOTHING`,
      [
        t.id,
        t.key,
        t.title,
        t.description,
        t.status,
        t.priority,
        t.queueId,
        t.requesterId,
        t.assigneeId,
        t.location,
        JSON.stringify(t.tags),
        t.slaDueAt,
        t.resolvedAt,
        t.closedAt,
        t.createdAt,
        t.updatedAt,
      ]
    );

    await db.run(
      `INSERT INTO ticket_activities (id, ticket_id, actor_id, action, field, old_value, new_value, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT DO NOTHING`,
      [crypto.randomUUID(), t.id, t.requesterId, 'created', null, null, t.status, t.createdAt]
    );
  }

  const seedActivities: SqlParam[][] = [
    [crypto.randomUUID(), 't-101', 'u-marcus', 'assigned', 'assignee', null, 'Marcus Chen', hoursAgo(5)],
    [crypto.randomUUID(), 't-101', 'u-marcus', 'status_changed', 'status', 'new', 'in_progress', hoursAgo(4)],
    [crypto.randomUUID(), 't-104', 'u-devon', 'status_changed', 'status', 'in_progress', 'waiting_on_requester', hoursAgo(3)],
    [crypto.randomUUID(), 't-108', 'u-elena', 'status_changed', 'status', 'in_progress', 'resolved', hoursAgo(6)],
  ];
  for (const a of seedActivities) {
    await db.run(
      `INSERT INTO ticket_activities (id, ticket_id, actor_id, action, field, old_value, new_value, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT DO NOTHING`,
      a
    );
  }

  const seedComments: SqlParam[][] = [
    [
      crypto.randomUUID(),
      't-101',
      'u-marcus',
      'Hi Priya — I pulled your VPN gateway logs and see repeated keepalive timeouts after the macOS 15.2 network extension update. Testing a profile patch on our staging Mac now.',
      0,
      hoursAgo(3),
    ],
    [
      crypto.randomUUID(),
      't-101',
      'u-marcus',
      'Internal note: Two other Finance laptops on 15.2 show the same MTU mismatch. If lowering MTU to 1280 fixes it, we should push an MDM profile update to all macOS 15.2 devices.',
      1,
      hoursAgo(2),
    ],
    [
      crypto.randomUUID(),
      't-101',
      'u-priya',
      'Thanks Marcus! Happy to test the patched profile whenever it is ready.',
      0,
      hoursAgo(1),
    ],
    [
      crypto.randomUUID(),
      't-104',
      'u-devon',
      'Can you confirm whether you need the Viewer role or Explorer (Can Publish) role in Tableau? Once confirmed I can provision the Okta group immediately.',
      0,
      hoursAgo(3),
    ],
    [
      crypto.randomUUID(),
      't-108',
      'u-elena',
      'Replaced the ballast and LED driver panel above the 3rd-floor island. Verified steady lighting with no hum.',
      0,
      hoursAgo(6),
    ],
  ];
  for (const c of seedComments) {
    await db.run(
      `INSERT INTO ticket_comments (id, ticket_id, author_id, body, is_internal, created_at)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
      c
    );
  }
}

function expandSqlForSqlite(
  sql: string,
  params: SqlParam[]
): { sql: string; params: SqlParam[] } {
  const expanded: SqlParam[] = [];
  const converted = sql.replace(/\$(\d+)/g, (_match, numStr: string) => {
    const idx = Number(numStr) - 1;
    expanded.push(params[idx] ?? null);
    return '?';
  });
  return { sql: converted, params: expanded };
}

class SqliteDbClient implements DbClient {
  readonly dialect = 'sqlite' as const;
  private db: DatabaseSync | null = null;
  private initPromise: Promise<void> | null = null;
  private readonly dbPath: string;

  constructor(dbPath?: string) {
    this.dbPath = dbPath ?? path.resolve(process.cwd(), 'data', 'ticketing.db');
  }

  ensureReady(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.initialize();
    }
    return this.initPromise;
  }

  private async initialize(): Promise<void> {
    const { DatabaseSync } = await import('node:sqlite');
    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    if (this.dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    for (const stmt of SCHEMA_STATEMENTS) {
      this.db.exec(stmt);
    }
    await seedIfEmpty({
      get: async <T,>(sql: string, params: SqlParam[] = []) => {
        const { sql: s, params: p } = expandSqlForSqlite(sql, params);
        return this.db!.prepare(s).get(...p) as unknown as T | undefined;
      },
      run: async (sql: string, params: SqlParam[] = []) => {
        const { sql: s, params: p } = expandSqlForSqlite(sql, params);
        this.db!.prepare(s).run(...p);
      },
    });
  }

  async all<T = Record<string, unknown>>(
    sql: string,
    params: SqlParam[] = []
  ): Promise<T[]> {
    await this.ensureReady();
    const { sql: s, params: p } = expandSqlForSqlite(sql, params);
    return this.db!.prepare(s).all(...p) as unknown as T[];
  }

  async get<T = Record<string, unknown>>(
    sql: string,
    params: SqlParam[] = []
  ): Promise<T | undefined> {
    await this.ensureReady();
    const { sql: s, params: p } = expandSqlForSqlite(sql, params);
    return this.db!.prepare(s).get(...p) as unknown as T | undefined;
  }

  async run(sql: string, params: SqlParam[] = []): Promise<void> {
    await this.ensureReady();
    const { sql: s, params: p } = expandSqlForSqlite(sql, params);
    this.db!.prepare(s).run(...p);
  }
}

class PostgresDbClient implements DbClient {
  readonly dialect = 'postgres' as const;
  private sqlClient: ReturnType<typeof neon> | null = null;
  private initPromise: Promise<void> | null = null;
  private readonly connectionString: string;

  constructor(connectionString: string) {
    this.connectionString = connectionString;
  }

  private getClient() {
    if (!this.sqlClient) {
      this.sqlClient = neon(this.connectionString);
    }
    return this.sqlClient;
  }

  ensureReady(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.initialize().catch((err) => {
        this.initPromise = null;
        throw err;
      });
    }
    return this.initPromise;
  }

  private async initialize(): Promise<void> {
    const client = this.getClient();
    for (const stmt of SCHEMA_STATEMENTS) {
      await client.query(stmt);
    }
    await seedIfEmpty({
      get: async <T,>(sql: string, params: SqlParam[] = []) => {
        const rows = (await client.query(sql, params)) as unknown as T[];
        return rows[0];
      },
      run: async (sql: string, params: SqlParam[] = []) => {
        await client.query(sql, params);
      },
    });
  }

  async all<T = Record<string, unknown>>(
    sql: string,
    params: SqlParam[] = []
  ): Promise<T[]> {
    await this.ensureReady();
    const rows = await this.getClient().query(sql, params);
    return rows as unknown as T[];
  }

  async get<T = Record<string, unknown>>(
    sql: string,
    params: SqlParam[] = []
  ): Promise<T | undefined> {
    const rows = await this.all<T>(sql, params);
    return rows[0];
  }

  async run(sql: string, params: SqlParam[] = []): Promise<void> {
    await this.ensureReady();
    await this.getClient().query(sql, params);
  }
}

export function createDatabase(dbPath?: string): DbClient {
  const databaseUrl =
    dbPath === ':memory:'
      ? undefined
      : process.env.DATABASE_URL || process.env.POSTGRES_URL;

  if (databaseUrl) {
    return new PostgresDbClient(databaseUrl);
  }
  return new SqliteDbClient(dbPath);
}
