import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import apiApp from '../api/src/index';
import type {
  D1DatabaseLike,
  D1PreparedStatementLike,
  D1QueryResult,
  KVNamespaceLike,
  R2BucketLike,
  R2ObjectLike,
  SqlParam,
} from '../api/src/db/client';
import { ADMIN_PERMISSIONS, type Env } from '../api/src/types';

function createD1Adapter(sqlite: DatabaseSync): D1DatabaseLike {
  const wrapStmt = (query: string, bound: SqlParam[] = []): D1PreparedStatementLike => ({
    bind(...values: SqlParam[]) {
      return wrapStmt(query, values);
    },
    async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
      const stmt = sqlite.prepare(query);
      const row = stmt.get(...(bound as SQLInputValue[])) as Record<string, unknown> | undefined;
      if (!row) return null;
      if (colName) return (row[colName] ?? null) as T | null;
      return row as T;
    },
    async all<T = Record<string, unknown>>(): Promise<D1QueryResult<T>> {
      const stmt = sqlite.prepare(query);
      const results = stmt.all(...(bound as SQLInputValue[])) as T[];
      return { results, success: true, meta: { changes: 0 } };
    },
    async run(): Promise<D1QueryResult<never>> {
      const stmt = sqlite.prepare(query);
      const info = stmt.run(...(bound as SQLInputValue[]));
      return {
        results: [],
        success: true,
        meta: {
          changes: Number(info.changes ?? 0),
          last_row_id: Number(info.lastInsertRowid ?? 0),
        },
      };
    },
  });

  return {
    prepare(query: string) {
      return wrapStmt(query, []);
    },
    async batch<T = Record<string, unknown>>(statements: D1PreparedStatementLike[]) {
      sqlite.exec('BEGIN IMMEDIATE;');
      try {
        const results: D1QueryResult<T>[] = [];
        for (const s of statements) {
          results.push((await s.run()) as unknown as D1QueryResult<T>);
        }
        sqlite.exec('COMMIT;');
        return results;
      } catch (err) {
        sqlite.exec('ROLLBACK;');
        throw err;
      }
    },
  };
}

function createMemoryR2(): R2BucketLike {
  const objects = new Map<string, { bytes: Uint8Array; contentType?: string }>();
  return {
    async put(key, value, options) {
      const bytes =
        typeof value === 'string'
          ? new TextEncoder().encode(value)
          : value instanceof Uint8Array
            ? new Uint8Array(value)
            : new Uint8Array(value);
      objects.set(key, { bytes, contentType: options?.httpMetadata?.contentType });
    },
    async get(key): Promise<R2ObjectLike | null> {
      const item = objects.get(key);
      if (!item) return null;
      return {
        key,
        size: item.bytes.byteLength,
        httpMetadata: { contentType: item.contentType },
        async arrayBuffer(): Promise<ArrayBuffer> {
          return item.bytes.buffer.slice(
            item.bytes.byteOffset,
            item.bytes.byteOffset + item.bytes.byteLength
          ) as ArrayBuffer;
        },
      };
    },
    async delete(key) {
      objects.delete(key);
    },
  };
}

function createMemoryKV(): KVNamespaceLike {
  const store = new Map<string, string>();
  return {
    async get(key) {
      return store.get(key) ?? null;
    },
    async put(key, value) {
      store.set(key, value);
    },
    async delete(key) {
      store.delete(key);
    },
  };
}

function applyAllMigrations(sqlite: DatabaseSync): string[] {
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS _local_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
  `);

  const migrationsDir = path.resolve(process.cwd(), 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const done = sqlite.prepare('SELECT name FROM _local_migrations WHERE name = ?').get(file);
    if (!done) {
      sqlite.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf-8'));
      sqlite.prepare('INSERT INTO _local_migrations (name) VALUES (?)').run(file);
    }
  }
  return files;
}

function makeTestEnv(sqlite: DatabaseSync): Env {
  return {
    DB: createD1Adapter(sqlite),
    R2: createMemoryR2(),
    KV: createMemoryKV(),
    APP_ORIGIN: 'http://localhost:3000',
    SESSION_PEPPER: 'test-session-pepper-32-chars-minimum-entropy',
    OTP_PEPPER: 'test-otp-pepper-32-chars-minimum-entropy',
    R2_SIGNED_URL_SECRET: 'test-r2-secret-32-chars-minimum-entropy',
    ENVIRONMENT: 'development',
    PAYMENT_ENABLED: 'false',
  };
}

class TestClient {
  private cookies = new Map<string, string>();
  private env: Env;
  private ip: string;

  constructor(env: Env, ip = '127.0.0.10') {
    this.env = env;
    this.ip = ip;
  }

  private captureCookies(headers: Headers) {
    const rawList =
      typeof (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie === 'function'
        ? (headers as unknown as { getSetCookie: () => string[] }).getSetCookie()
        : headers.get('set-cookie')
          ? [headers.get('set-cookie')!]
          : [];

    for (const raw of rawList) {
      const firstPart = raw.split(';')[0] ?? '';
      const eqIdx = firstPart.indexOf('=');
      if (eqIdx > 0) {
        const name = firstPart.slice(0, eqIdx).trim();
        const val = firstPart.slice(eqIdx + 1).trim();
        if (!val || val === 'deleted') {
          this.cookies.delete(name);
        } else {
          this.cookies.set(name, val);
        }
      }
    }
  }

  async fetch(pathname: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('Origin', 'http://localhost:3000');
    headers.set('CF-Connecting-IP', this.ip);
    if (this.cookies.size > 0) {
      headers.set(
        'Cookie',
        Array.from(this.cookies.entries())
          .map(([k, v]) => `${k}=${v}`)
          .join('; ')
      );
    }

    const req = new Request(`http://localhost:3000${pathname}`, {
      ...init,
      headers,
    });
    const res = await apiApp.fetch(req, this.env);
    this.captureCookies(res.headers);
    return res;
  }

  async json(pathname: string, method = 'GET', body?: unknown): Promise<{ status: number; data: Record<string, unknown> }> {
    const headers: Record<string, string> = {};
    let serialized: string | undefined;
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      serialized = JSON.stringify(body);
    }
    const res = await this.fetch(pathname, { method, headers, body: serialized });
    const text = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      data = { raw: text };
    }
    return { status: res.status, data };
  }

  async solveBotChallenge(): Promise<{ captcha_token: string; pow_nonce: string }> {
    const chRes = await this.json('/api/v1/security/challenge', 'GET');
    assert.equal(chRes.status, 200);
    const token = String(chRes.data.challengeToken ?? '');
    const salt = String(chRes.data.powSalt ?? '');
    const prefix = String(chRes.data.powPrefix ?? '000');

    let nonce = 0;
    while (true) {
      const digest = crypto
        .createHash('sha256')
        .update(`${salt}:${nonce}`)
        .digest('hex');
      if (digest.startsWith(prefix)) break;
      nonce += 1;
    }

    // Security middleware enforces >=450ms elapsed between challenge issuance and submit
    await new Promise((resolve) => setTimeout(resolve, 480));
    return {
      captcha_token: token,
      pow_nonce: String(nonce),
    };
  }
}

function makeValid1x1Png(): Uint8Array<ArrayBuffer> {
  // Valid minimal PNG signature + IHDR chunk (1x1 RGBA) + IDAT + IEND
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, // PNG signature
    0x00, 0x00, 0x00, 0x0d, // IHDR length = 13
    0x49, 0x48, 0x44, 0x52, // "IHDR"
    0x00, 0x00, 0x00, 0x01, // width = 1
    0x00, 0x00, 0x00, 0x01, // height = 1
    0x08, 0x06, 0x00, 0x00, 0x00, // bit depth, color type, compression, filter, interlace
    0x1f, 0x15, 0xc4, 0x89, // CRC
    0x00, 0x00, 0x00, 0x0a, // IDAT length
    0x49, 0x44, 0x41, 0x54, // "IDAT"
    0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01,
    0x0d, 0x0a, 0x2d, 0xb4,
    0x00, 0x00, 0x00, 0x00, // IEND length
    0x49, 0x45, 0x4e, 0x44, // "IEND"
    0xae, 0x42, 0x60, 0x82,
  ]);
}

function makeMinimalPdf(): Uint8Array<ArrayBuffer> {
  const raw = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
  return new Uint8Array(raw);
}

test('Migrations 0001..0009 apply cleanly and preserve pre-existing local SQLite data non-destructively', () => {
  const mem = new DatabaseSync(':memory:');
  const files = applyAllMigrations(mem);
  assert.ok(files.includes('0008_platform_reconstruction.sql'));
  assert.ok(files.includes('0009_visual_appearance_controls.sql'));

  const tables = mem
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
    .all()
    .map((r) => String((r as { name: string }).name));

  for (const required of [
    'admin_permissions',
    'salon_memberships',
    'media_assets',
    'media_chunks',
    'user_addresses',
    'saved_salons',
    'order_status_events',
    'shiraz_neighborhoods',
    'site_branding_assets',
  ]) {
    assert.ok(tables.includes(required), `Missing required table ${required}`);
  }

  // Test non-destructive migration path against a temporary copy of .local-dev DB if it exists
  const localDbPath = path.resolve(process.cwd(), '.local-dev', 'arayeshgahyar.sqlite');
  if (fs.existsSync(localDbPath)) {
    const tmpCopy = path.join(os.tmpdir(), `ay-migration-check-${Date.now()}.sqlite`);
    fs.copyFileSync(localDbPath, tmpCopy);
    try {
      const copied = new DatabaseSync(tmpCopy);
      const hasSalons = Boolean(
        copied.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='salons'`).get()
      );
      const beforeSalons = hasSalons
        ? (copied.prepare(`SELECT COUNT(*) AS cnt FROM salons`).get() as { cnt: number }).cnt
        : 0;
      applyAllMigrations(copied);
      const afterSalons = (copied.prepare(`SELECT COUNT(*) AS cnt FROM salons`).get() as { cnt: number }).cnt;
      assert.equal(afterSalons, beforeSalons);
      copied.close();
    } finally {
      if (fs.existsSync(tmpCopy)) fs.unlinkSync(tmpCopy);
    }
  }
  mem.close();
});

test('End-to-end RBAC, Media, Multi-Salon Isolation, Concurrency Booking, Stock Guard, Order Lifecycle & Archive', async () => {
  const sqlite = new DatabaseSync(':memory:');
  applyAllMigrations(sqlite);
  const env = makeTestEnv(sqlite);

  const anon = new TestClient(env, '127.0.0.10');
  const owner = new TestClient(env, '127.0.0.11');
  const limitedAdmin = new TestClient(env, '127.0.0.12');
  const salonOwnerClient = new TestClient(env, '127.0.0.13');
  const barberClient = new TestClient(env, '127.0.0.14');
  const customer = new TestClient(env, '127.0.0.15');

  // 1. Unauthenticated guards
  for (const endpoint of [
    '/api/v1/owner/dashboard',
    '/api/v1/admin/dashboard',
    '/api/v1/barber/dashboard',
  ]) {
    const r = await anon.json(endpoint, 'GET');
    assert.equal(r.status, 401, `Expected 401 on ${endpoint}`);
  }
  const unauthUpload = await anon.fetch('/api/v1/media/upload', { method: 'POST' });
  assert.equal(unauthUpload.status, 401);

  // 2. Owner bootstrap + granular Admin RBAC
  const ownerChallenge = await owner.solveBotChallenge();
  const bootRes = await owner.json('/api/v1/auth/bootstrap-owner', 'POST', {
    full_name: 'مالک سامانه',
    email: 'owner@arayeshgahyar.ir',
    phone: '09170000001',
    password: 'OwnerStrongPassword!123',
    accept_policies: true,
    ...ownerChallenge,
  });
  assert.equal(bootRes.status, 201);

  const createAdminRes = await owner.json('/api/v1/owner/admins', 'POST', {
    full_name: 'مدیر محدود',
    email: 'limited.admin@arayeshgahyar.ir',
    phone: '09170000002',
    password: 'AdminPassword!123',
    permissions: ['salons.view', 'salons.create', 'salons.edit', 'salons.archive'],
  });
  assert.equal(createAdminRes.status, 201);

  const adminChallenge = await limitedAdmin.solveBotChallenge();
  const adminLogin = await limitedAdmin.json('/api/v1/auth/login', 'POST', {
    email: 'limited.admin@arayeshgahyar.ir',
    password: 'AdminPassword!123',
    accept_policies: true,
    ...adminChallenge,
  });
  assert.equal(adminLogin.status, 200);

  // Admin cannot access Owner routes or ungranted product/settings permissions
  assert.equal((await limitedAdmin.json('/api/v1/owner/dashboard', 'GET')).status, 403);
  assert.equal(
    (
      await limitedAdmin.json('/api/v1/admin/products', 'POST', {
        name: 'شامپو تست',
        price: 120000,
      })
    ).status,
    403
  );
  assert.equal(
    (
      await limitedAdmin.json('/api/v1/admin/settings', 'PUT', {
        platformName: 'هک',
      })
    ).status,
    403
  );

  // 3. Register users (salon owner, barber, customer)
  const regSalonOwnerCh = await salonOwnerClient.solveBotChallenge();
  const regSalonOwner = await salonOwnerClient.json('/api/v1/auth/register', 'POST', {
    full_name: 'آرش مدیر سالن',
    email: 'salon.owner@arayeshgahyar.ir',
    phone: '09170000003',
    password: 'Password!123',
    accept_policies: true,
    ...regSalonOwnerCh,
  });
  assert.equal(regSalonOwner.status, 201);
  const salonOwnerUserId = String((regSalonOwner.data.user as { id: string }).id);

  const regBarberCh = await barberClient.solveBotChallenge();
  const regBarber = await barberClient.json('/api/v1/auth/register', 'POST', {
    full_name: 'سهراب آرایشگر',
    email: 'barber1@arayeshgahyar.ir',
    phone: '09170000004',
    password: 'Password!123',
    accept_policies: true,
    ...regBarberCh,
  });
  assert.equal(regBarber.status, 201);
  const barberUserId = String((regBarber.data.user as { id: string }).id);

  const regCustomerCh = await customer.solveBotChallenge();
  const regCustomer = await customer.json('/api/v1/auth/register', 'POST', {
    full_name: 'کیان مشتری',
    email: 'customer@arayeshgahyar.ir',
    phone: '09170000005',
    password: 'Password!123',
    accept_policies: true,
    ...regCustomerCh,
  });
  assert.equal(regCustomer.status, 201);

  // 4. Owner creates Salon A with an owner (salons.create alone cannot assign ownership); limited admin creates Salon B
  const createSalonA = await owner.json('/api/v1/admin/salons', 'POST', {
    name: 'آرایشگاه آلفا شیراز',
    neighborhood: 'معالی‌آباد',
    address: 'بلوار معالی‌آباد، نبش کوچه ۵',
    lat: 29.662,
    lng: 52.478,
    basePrice: 220000,
    ownerUserId: salonOwnerUserId,
  });
  assert.equal(createSalonA.status, 201);
  const salonAId = String(createSalonA.data.id);

  const createSalonB = await limitedAdmin.json('/api/v1/admin/salons', 'POST', {
    name: 'آرایشگاه بتا شیراز',
    neighborhood: 'عفیف‌آباد',
    address: 'خیابان عفیف‌آباد، پلاک ۱۲',
    lat: 29.619,
    lng: 52.502,
    basePrice: 190000,
  });
  assert.equal(createSalonB.status, 201);
  const salonBId = String(createSalonB.data.id);

  // 5. Media upload (valid PNG + reject spoofed signature) + Private partner document isolation
  const badForm = new FormData();
  badForm.set('entityType', 'salon_logo');
  badForm.set('entityId', salonAId);
  badForm.set('file', new File(['not-a-real-png'], 'fake.png', { type: 'image/png' }));
  const badUploadRes = await limitedAdmin.fetch('/api/v1/media/upload', { method: 'POST', body: badForm });
  assert.equal(badUploadRes.status, 400);
  const badUploadJson = (await badUploadRes.json()) as { error?: string };
  assert.equal(badUploadJson.error, 'invalid_file_signature');

  const validPng = makeValid1x1Png();
  const logoForm = new FormData();
  logoForm.set('entityType', 'salon_logo');
  logoForm.set('entityId', salonAId);
  logoForm.set('altText', 'لوگوی سالن آلفا');
  logoForm.set('file', new File([validPng], 'logo.png', { type: 'image/png' }));
  const logoUploadRes = await limitedAdmin.fetch('/api/v1/media/upload', { method: 'POST', body: logoForm });
  assert.equal(logoUploadRes.status, 201);
  const logoData = (await logoUploadRes.json()) as { id: string; url: string; width: number; height: number };
  assert.equal(logoData.width, 1);
  assert.equal(logoData.height, 1);

  const publicMediaRes = await anon.fetch(logoData.url);
  assert.equal(publicMediaRes.status, 200);
  const servedBytes = new Uint8Array(await publicMediaRes.arrayBuffer());
  assert.deepEqual(servedBytes, validPng);

  // Private partner application doc must remain isolated from unauthenticated/customer downloads
  const partnerCh = await salonOwnerClient.solveBotChallenge();
  const partnerRes = await salonOwnerClient.json('/api/v1/partner-applications', 'POST', {
    salonName: 'سالن مدارک تست',
    ownerName: 'آرش مدیر سالن',
    phone: '09170000003',
    neighborhood: 'معالی‌آباد',
    address: 'بلوار معالی‌آباد پلاک ۳۳',
    genderTarget: 'men',
    ...partnerCh,
  });
  assert.equal(partnerRes.status, 201);
  const appId = String(partnerRes.data.id);
  const uploadToken = String(partnerRes.data.uploadToken);

  const docForm = new FormData();
  docForm.set('docType', 'license');
  docForm.set('uploadToken', uploadToken);
  docForm.set('file', new File([makeMinimalPdf()], 'license.pdf', { type: 'application/pdf' }));
  const docUpload = await salonOwnerClient.fetch(`/api/v1/partner-applications/${appId}/documents`, {
    method: 'POST',
    body: docForm,
  });
  assert.equal(docUpload.status, 201);

  const ownerDashWithDocs = await owner.json('/api/v1/admin/dashboard', 'GET');
  assert.equal(ownerDashWithDocs.status, 200);
  const docsList = ownerDashWithDocs.data.partnerDocuments as { id: string; signedUrl: string }[];
  assert.ok(docsList.length >= 1);
  const signedDocUrl = docsList[0].signedUrl;

  assert.equal((await anon.fetch(signedDocUrl)).status, 401);
  assert.equal((await customer.fetch(signedDocUrl)).status, 403);
  assert.equal((await owner.fetch(signedDocUrl)).status, 200);

  // 6. Salon Owner assigns barber to Salon A; Barber is isolated to Salon A & blocked from manager routes
  const assignBarberRes = await salonOwnerClient.json('/api/v1/barber/team/barbers', 'POST', {
    userId: barberUserId,
    role: 'barber',
    specialty: 'فید کلاسیک',
    experienceYears: 5,
  });
  assert.equal(assignBarberRes.status, 201);
  const barberProfileId = String(assignBarberRes.data.barberId);

  const barberDashA = await barberClient.json(`/api/v1/barber/dashboard?salonId=${salonAId}`, 'GET');
  assert.equal(barberDashA.status, 200);
  assert.equal((barberDashA.data.membershipRole as { isManager: boolean }).isManager, false);

  // Cross-salon isolation: barber has NO membership on Salon B -> 403
  const barberDashB = await barberClient.json(`/api/v1/barber/dashboard?salonId=${salonBId}`, 'GET');
  assert.equal(barberDashB.status, 403);

  // Manager-only endpoints rejected for non-manager barber
  const barberWorkingHoursDenied = await barberClient.json('/api/v1/barber/working-hours', 'PUT', {
    days: [{ weekday: 0, openTime: '09:00', closeTime: '21:00', isClosed: false }],
  });
  assert.equal(barberWorkingHoursDenied.status, 403);

  const barberProfileDenied = await barberClient.json('/api/v1/barber/profile', 'PUT', {
    name: 'تغییر غیرمجاز',
  });
  assert.equal(barberProfileDenied.status, 403);

  // Salon owner updates 7-day working hours & creates 2 future slots for the assigned barber
  const workingHoursOk = await salonOwnerClient.json('/api/v1/barber/working-hours', 'PUT', {
    days: [0, 1, 2, 3, 4, 5, 6].map((w) => ({
      weekday: w,
      openTime: '09:30',
      closeTime: '22:00',
      isClosed: w === 6,
    })),
  });
  assert.equal(workingHoursOk.status, 200);

  const slot1Time = new Date(Date.now() + 24 * 3600_000).toISOString();
  const slot2Time = new Date(Date.now() + 48 * 3600_000).toISOString();
  const slot1Res = await salonOwnerClient.json('/api/v1/barber/slots', 'POST', {
    barberId: barberProfileId,
    startAt: slot1Time,
    durationMins: 45,
  });
  const slot2Res = await salonOwnerClient.json('/api/v1/barber/slots', 'POST', {
    barberId: barberProfileId,
    startAt: slot2Time,
    durationMins: 45,
  });
  assert.equal(slot1Res.status, 201);
  assert.equal(slot2Res.status, 201);
  const slot1Id = String(slot1Res.data.id);
  const slot2Id = String(slot2Res.data.id);

  const defaultServiceId = String((barberDashA.data.services as { id: string }[])[0].id);

  // 7. Booking concurrency / double-booking guard & customer reschedule + profile/saved/addresses CRUD
  const book1Ch = await customer.solveBotChallenge();
  const book1 = await customer.json('/api/v1/bookings', 'POST', {
    salonId: salonAId,
    barberId: barberProfileId,
    slotId: slot1Id,
    serviceIds: [defaultServiceId],
    customerName: 'کیان مشتری',
    customerPhone: '09170000005',
    ...book1Ch,
  });
  assert.equal(book1.status, 201);
  const appointmentId = String((book1.data.appointment as { id: string }).id);

  // Duplicate booking on slot1 must fail cleanly with 409 SLOT_UNAVAILABLE
  const bookDupCh = await salonOwnerClient.solveBotChallenge();
  const bookDup = await salonOwnerClient.json('/api/v1/bookings', 'POST', {
    salonId: salonAId,
    barberId: barberProfileId,
    slotId: slot1Id,
    serviceIds: [defaultServiceId],
    customerName: 'کاربر همزمان',
    customerPhone: '09170000009',
    ...bookDupCh,
  });
  assert.equal(bookDup.status, 409);
  assert.equal(bookDup.data.error, 'SLOT_UNAVAILABLE');

  // Customer reschedules to slot2 -> succeeds and releases slot1 back to available
  const resched = await customer.json(`/api/v1/my/bookings/${appointmentId}/reschedule`, 'POST', {
    slotId: slot2Id,
  });
  assert.equal(resched.status, 200);

  const slotsAfterResched = await customer.json(`/api/v1/salons/${salonAId}/slots`, 'GET');
  assert.equal(slotsAfterResched.status, 200);
  const availableSlotIds = (slotsAfterResched.data.slots as { id: string }[]).map((s) => s.id);
  assert.ok(availableSlotIds.includes(slot1Id), 'Original slot must be freed after reschedule');
  assert.ok(!availableSlotIds.includes(slot2Id), 'New slot must be marked booked');

  // Customer profile update, saved salons, saved addresses CRUD
  assert.equal(
    (
      await customer.json('/api/v1/my/profile', 'PATCH', {
        full_name: 'کیان شیرازی',
        phone: '09170000005',
      })
    ).status,
    200
  );
  assert.equal((await customer.json(`/api/v1/my/saved-salons/${salonAId}`, 'POST')).status, 201);
  const savedRes = await customer.json('/api/v1/my/saved-salons', 'GET');
  assert.equal((savedRes.data.savedSalons as unknown[]).length, 1);

  const addrCreate = await customer.json('/api/v1/my/addresses', 'POST', {
    title: 'منزل',
    recipientName: 'کیان شیرازی',
    phone: '09170000005',
    neighborhood: 'معالی‌آباد',
    fullAddress: 'بلوار معالی‌آباد، کوچه ۱۲، پلاک ۴',
    postalCode: '7188812345',
    isDefault: true,
  });
  assert.equal(addrCreate.status, 201);
  const addressId = String(addrCreate.data.id);
  assert.equal(
    (await customer.json(`/api/v1/my/addresses/${addressId}`, 'PATCH', { title: 'محل کار' })).status,
    200
  );
  assert.equal((await customer.json('/api/v1/my/addresses', 'GET')).status, 200);
  assert.equal((await customer.json(`/api/v1/my/addresses/${addressId}`, 'DELETE')).status, 200);

  // 8. Discounted pricing, atomic stock decrement, oversell guard & full order lifecycle
  const prodCreate = await owner.json('/api/v1/admin/products', 'POST', {
    name: 'ماسک مو کراتین آلفا',
    sku: 'ALPHA-MASK-01',
    price: 200_000,
    discountPrice: 150_000,
    stockQty: 3,
    supplyType: 'partner',
    sellerSalonId: salonAId,
  });
  assert.equal(prodCreate.status, 201);
  const productId = String(prodCreate.data.id);

  const bootPublic = await anon.json('/api/v1/bootstrap', 'GET');
  assert.equal(bootPublic.status, 200);
  const listedProduct = (bootPublic.data.products as Record<string, unknown>[]).find(
    (p) => p.dbId === productId
  );
  assert.ok(listedProduct);
  assert.equal(listedProduct.price, 150_000);
  assert.equal(listedProduct.originalPrice, 200_000);
  assert.equal(listedProduct.discountPercent, 25);

  // Checkout qty 2 (with pickup to avoid courier fee) -> stock drops 3 -> 1
  const co1Ch = await customer.solveBotChallenge();
  const co1 = await customer.json('/api/v1/orders/checkout', 'POST', {
    productId,
    quantity: 2,
    customerName: 'کیان شیرازی',
    customerPhone: '09170000005',
    deliveryMethod: 'salon_pickup',
    deliveryAddress: 'تحویل حضوری در سالن آلفا',
    ...co1Ch,
  });
  assert.equal(co1.status, 201);
  assert.equal(co1.data.totalAmount, 300_000);
  const firstOrderCode = String(co1.data.orderCode);

  // Oversell attempt: qty 2 when only 1 left -> 409 insufficient_stock, stock stays 1
  const coOversellCh = await customer.solveBotChallenge();
  const coOversell = await customer.json('/api/v1/orders/checkout', 'POST', {
    productId,
    quantity: 2,
    customerName: 'کیان شیرازی',
    customerPhone: '09170000005',
    deliveryMethod: 'salon_pickup',
    ...coOversellCh,
  });
  assert.equal(coOversell.status, 409);
  assert.equal(coOversell.data.error, 'insufficient_stock');
  const stockAfterFail = (
    sqlite.prepare(`SELECT stock_qty FROM products WHERE id = ?`).get(productId) as { stock_qty: number }
  ).stock_qty;
  assert.equal(stockAfterFail, 1);

  // Pre-ship cancel restores stock (1 -> 3)
  const myOrders1 = await customer.json('/api/v1/my/orders', 'GET');
  const firstOrderId = String(
    (myOrders1.data.orders as { id: string; order_code: string }[]).find((o) => o.order_code === firstOrderCode)!.id
  );
  const cancelRes = await customer.json(`/api/v1/my/orders/${firstOrderId}/cancel`, 'POST');
  assert.equal(cancelRes.status, 200);
  const stockAfterCancel = (
    sqlite.prepare(`SELECT stock_qty FROM products WHERE id = ?`).get(productId) as { stock_qty: number }
  ).stock_qty;
  assert.equal(stockAfterCancel, 3);

  // Place new order of qty 1, advance lifecycle confirmed -> preparing -> shipped with post tracking code
  const co2Ch = await customer.solveBotChallenge();
  const co2 = await customer.json('/api/v1/orders/checkout', 'POST', {
    productId,
    quantity: 1,
    customerName: 'کیان شیرازی',
    customerPhone: '09170000005',
    deliveryMethod: 'city_courier',
    deliveryAddress: 'شیراز، معالی‌آباد، کوچه ۱۲',
    ...co2Ch,
  });
  assert.equal(co2.status, 201);
  const secondOrderCode = String(co2.data.orderCode);
  const myOrders2 = await customer.json('/api/v1/my/orders', 'GET');
  const secondOrderId = String(
    (myOrders2.data.orders as { id: string; order_code: string }[]).find((o) => o.order_code === secondOrderCode)!.id
  );

  // Seller canceling without rejectionReason must return 400
  const badCancelBySeller = await salonOwnerClient.json(`/api/v1/barber/orders/${secondOrderId}/status`, 'PATCH', {
    status: 'canceled',
  });
  assert.equal(badCancelBySeller.status, 400);

  assert.equal(
    (
      await salonOwnerClient.json(`/api/v1/barber/orders/${secondOrderId}/status`, 'PATCH', {
        status: 'confirmed',
      })
    ).status,
    200
  );
  assert.equal(
    (
      await salonOwnerClient.json(`/api/v1/barber/orders/${secondOrderId}/status`, 'PATCH', {
        status: 'preparing',
      })
    ).status,
    200
  );
  assert.equal(
    (
      await salonOwnerClient.json(`/api/v1/barber/orders/${secondOrderId}/status`, 'PATCH', {
        status: 'shipped',
        trackingCodePost: 'POST-SHZ-987654',
        trackingNote: 'تحویل پیک شد',
      })
    ).status,
    200
  );

  // Customer cannot cancel after shipped
  const postShipCancel = await customer.json(`/api/v1/my/orders/${secondOrderId}/cancel`, 'POST');
  assert.equal(postShipCancel.status, 400);
  assert.equal(postShipCancel.data.error, 'cannot_cancel_after_shipped');

  // Order detail returns full tracking code & order_status_events timeline
  const orderDetail = await customer.json(`/api/v1/my/orders/${secondOrderId}`, 'GET');
  assert.equal(orderDetail.status, 200);
  assert.equal((orderDetail.data.order as { tracking_code_post: string }).tracking_code_post, 'POST-SHZ-987654');
  const events = orderDetail.data.events as { to_status: string }[];
  assert.deepEqual(
    events.map((e) => e.to_status),
    ['pending', 'confirmed', 'preparing', 'shipped']
  );

  // 9. Archive salon removes it from public listings & blocks new bookings while preserving customer history
  assert.equal((await limitedAdmin.json(`/api/v1/admin/salons/${salonAId}/archive`, 'POST')).status, 200);

  const publicSalonsArchived = await anon.json('/api/v1/salons', 'GET');
  assert.ok(
    !(publicSalonsArchived.data.data as { id: string }[]).some((s) => s.id === salonAId),
    'Archived salon must be excluded from public /salons'
  );
  const bootArchived = await anon.json('/api/v1/bootstrap', 'GET');
  assert.ok(
    !(bootArchived.data.salons as { dbId: string }[]).some((s) => s.dbId === salonAId),
    'Archived salon must be excluded from /bootstrap'
  );

  // Customer historical bookings remain intact
  const customerHistory = await customer.json('/api/v1/my/bookings', 'GET');
  assert.equal(customerHistory.status, 200);
  assert.ok(
    (customerHistory.data.appointments as { id: string }[]).some((a) => a.id === appointmentId),
    'Customer booking history must remain intact when salon is archived'
  );

  // New booking on archived salon rejected
  const bookArchivedCh = await customer.solveBotChallenge();
  const bookArchived = await customer.json('/api/v1/bookings', 'POST', {
    salonId: salonAId,
    barberId: barberProfileId,
    slotId: slot1Id,
    serviceIds: [defaultServiceId],
    customerName: 'کیان شیرازی',
    customerPhone: '09170000005',
    ...bookArchivedCh,
  });
  assert.equal(bookArchived.status, 404);

  // Restore salon makes it visible again
  assert.equal((await limitedAdmin.json(`/api/v1/admin/salons/${salonAId}/restore`, 'POST')).status, 200);
  const publicSalonsRestored = await anon.json('/api/v1/salons', 'GET');
  assert.ok(
    (publicSalonsRestored.data.data as { id: string }[]).some((s) => s.id === salonAId),
    'Restored salon must reappear in /salons'
  );

  // 10. Official Turnstile-only challenge config, global branding logo RBAC, and full appearance customization
  const chConfig = await anon.json('/api/v1/security/challenge', 'GET');
  assert.equal(chConfig.status, 200);
  assert.equal(chConfig.data.mode, 'turnstile');
  assert.equal(chConfig.data.turnstileSiteKey, '0x4AAAAAAGyij5MlJMhNwZa6');
  assert.equal(chConfig.data.policyVersion, '2026-12-v3');

  // Production environment omits PoW fields and strictly serves official Turnstile config
  const prodEnv: Env = {
    ...env,
    ENVIRONMENT: 'production',
    TURNSTILE_SITE_KEY: '0x4AAAAAAGyij5MlJMhNwZa6',
  };
  const prodAnon = new TestClient(prodEnv, '127.0.0.22');
  const prodCh = await prodAnon.json('/api/v1/security/challenge', 'GET');
  assert.equal(prodCh.status, 200);
  assert.equal(prodCh.data.mode, 'turnstile');
  assert.equal(prodCh.data.turnstileSiteKey, '0x4AAAAAAGyij5MlJMhNwZa6');
  assert.equal(prodCh.data.powSalt, undefined);

  // Limited admin (without settings.manage) cannot upload global logo or reset appearance
  const unauthBrandLogo = new FormData();
  unauthBrandLogo.set('file', new File([validPng], 'site-logo.png', { type: 'image/png' }));
  assert.equal(
    (await limitedAdmin.fetch('/api/v1/media/branding/logo', { method: 'POST', body: unauthBrandLogo })).status,
    403
  );
  assert.equal((await limitedAdmin.json('/api/v1/admin/settings/appearance', 'DELETE')).status, 403);

  // Owner uploads global site logo and updates full visual appearance + Telegram bot URL
  const ownerBrandLogo = new FormData();
  ownerBrandLogo.set('file', new File([validPng], 'site-logo.png', { type: 'image/png' }));
  const brandUploadRes = await owner.fetch('/api/v1/media/branding/logo', {
    method: 'POST',
    body: ownerBrandLogo,
  });
  assert.equal(brandUploadRes.status, 201);
  const brandUploadData = (await brandUploadRes.json()) as { siteLogoUrl: string };
  assert.ok(brandUploadData.siteLogoUrl.startsWith('/api/v1/media/branding/'));

  const servedBrandLogo = await anon.fetch(brandUploadData.siteLogoUrl);
  assert.equal(servedBrandLogo.status, 200);
  assert.deepEqual(new Uint8Array(await servedBrandLogo.arrayBuffer()), validPng);

  const settingsUpdate = await owner.json('/api/v1/admin/settings', 'PUT', {
    platformName: 'آرایشگاه‌یار اختصاصی',
    cityLabel: 'شیراز مرکزی',
    storeBotHandle: 'https://t.me/CustomArayeshBot',
    instagramHandle: '',
    appearance: {
      buttonThemePreset: 'classic_emerald',
      themeColors: {
        light: {
          primary: '#0055aa',
          secondary: '#8a6408',
          background: '#e3edf7',
          card: '#ffffff',
          text: '#102a43',
          button: '#007a8a',
        },
        dark: {
          primary: '#19e6e6',
          secondary: '#e5c158',
          background: '#06090e',
          card: '#111b26',
          text: '#eef3f8',
          button: '#00b8c8',
        },
      },
      showAmbientGlow: false,
      hideSiteLogo: false,
      brandTagline: 'تجربه لوکس نوبت‌دهی',
      heroTitle: 'تیتر آزمایشی صفحه اصلی',
      showTestimonials: false,
      showInstagram: false,
      storeTelegramPaymentLabel: 'پرداخت فوری محصول در ربات تلگرام',
      testimonials: [
        {
          id: 't-custom',
          author: 'سعید کریمی',
          neighborhood: 'قدوسی غربی',
          text: 'بسیار منظم و حرفه‌ای بود.',
        },
      ],
    },
  });
  assert.equal(settingsUpdate.status, 200);

  const bootUpdated = await anon.json('/api/v1/bootstrap', 'GET');
  assert.equal(bootUpdated.status, 200);
  const siteSettings = bootUpdated.data.siteSettings as Record<string, unknown>;
  assert.equal(siteSettings.siteLogoUrl, brandUploadData.siteLogoUrl);
  assert.equal(siteSettings.storeBotHandle, 'https://t.me/CustomArayeshBot');
  assert.equal(siteSettings.instagramHandle, '');
  const appearance = siteSettings.appearance as Record<string, unknown>;
  assert.equal(appearance.buttonThemePreset, 'classic_emerald');
  assert.equal(appearance.showAmbientGlow, false);
  assert.equal(appearance.showTestimonials, false);
  assert.equal(appearance.storeTelegramPaymentLabel, 'پرداخت فوری محصول در ربات تلگرام');
  const savedThemeColors = appearance.themeColors as {
    light: Record<string, string>;
    dark: Record<string, string>;
  };
  assert.equal(savedThemeColors.light.primary, '#0055aa');
  assert.equal(savedThemeColors.light.button, '#007a8a');
  assert.equal(savedThemeColors.dark.button, '#00b8c8');

  // Invalid / unreadable theme colors are rejected server-side, even for owner
  for (const themeColors of [
    { light: { primary: 'blue' } },
    { light: { text: '#ffffff', background: '#e3edf7', card: '#ffffff' } },
  ]) {
    const invalid = await owner.json('/api/v1/admin/settings', 'PUT', {
      appearance: { themeColors },
    });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.data.error, 'invalid_theme_color');
  }

  // Appearance is owner-only: a regular admin with settings.manage cannot
  // change theme colors, reset appearance, or touch the site logo.
  const settingsAdmin = new TestClient(env, '127.0.0.25');
  assert.equal(
    (
      await owner.json('/api/v1/owner/admins', 'POST', {
        full_name: 'مدیر ظاهر',
        email: 'visual.admin@arayeshgahyar.ir',
        phone: '09170000099',
        password: 'VisualAdminPass123!',
        permissions: ['settings.manage'],
      })
    ).status,
    201
  );
  const vCh = await settingsAdmin.solveBotChallenge();
  assert.equal(
    (
      await settingsAdmin.json('/api/v1/auth/login', 'POST', {
        email: 'visual.admin@arayeshgahyar.ir',
        password: 'VisualAdminPass123!',
        accept_policies: true,
        ...vCh,
      })
    ).status,
    200
  );

  // Even a full-permission executive admin (مدیر کل) cannot change appearance.
  const superAdmin = new TestClient(env, '127.0.0.26');
  assert.equal(
    (
      await owner.json('/api/v1/owner/admins', 'POST', {
        full_name: 'مدیر کل اجرایی',
        email: 'super.admin@arayeshgahyar.ir',
        phone: '09170000098',
        password: 'SuperAdminPass123!',
        permissions: [...ADMIN_PERMISSIONS],
      })
    ).status,
    201
  );
  const sCh = await superAdmin.solveBotChallenge();
  assert.equal(
    (
      await superAdmin.json('/api/v1/auth/login', 'POST', {
        email: 'super.admin@arayeshgahyar.ir',
        password: 'SuperAdminPass123!',
        accept_policies: true,
        ...sCh,
      })
    ).status,
    200
  );

  for (const adminClient of [settingsAdmin, superAdmin, limitedAdmin]) {
    const attempt = await adminClient.json('/api/v1/admin/settings', 'PUT', {
      appearance: { themeColors: { light: { primary: '#0055aa' } } },
    });
    assert.equal(attempt.status, 403);
    if (adminClient !== limitedAdmin) assert.equal(attempt.data.error, 'owner_only');
    assert.equal((await adminClient.json('/api/v1/admin/settings/appearance', 'DELETE')).status, 403);
    assert.equal((await adminClient.json('/api/v1/media/branding/logo', 'DELETE')).status, 403);
    const logoAttempt = new FormData();
    logoAttempt.set('file', new File([validPng], 'site-logo.png', { type: 'image/png' }));
    assert.equal(
      (await adminClient.fetch('/api/v1/media/branding/logo', { method: 'POST', body: logoAttempt })).status,
      403
    );
  }

  // Admin attempts changed nothing; owner reset restores factory defaults.
  const bootBeforeReset = await anon.json('/api/v1/bootstrap', 'GET');
  const beforeReset = bootBeforeReset.data.siteSettings as Record<string, unknown>;
  assert.equal(
    ((beforeReset.appearance as Record<string, unknown>).themeColors as { light: Record<string, string> })
      .light.primary,
    '#0055aa'
  );
  assert.equal((await owner.json('/api/v1/admin/settings/appearance', 'DELETE')).status, 200);
  const bootReset = await anon.json('/api/v1/bootstrap', 'GET');
  const resetSettings = bootReset.data.siteSettings as Record<string, unknown>;
  assert.equal(resetSettings.siteLogoUrl, '');
  const resetAppearance = resetSettings.appearance as Record<string, unknown>;
  assert.equal(resetAppearance.buttonThemePreset, 'luxury_gold');
  const resetColors = resetAppearance.themeColors as {
    light: Record<string, string>;
    dark: Record<string, string>;
  };
  assert.equal(resetColors.light.background, '#dfe9f3');
  assert.equal(resetColors.light.primary, '#005a8f');
  assert.equal(resetColors.dark.primary, '#19e6e6');

  // Appearance changes and reset are recorded in the audit log.
  const auditRows = sqlite
    .prepare(
      `SELECT action, metadata_json FROM audit_logs
       WHERE action IN ('SITE_SETTINGS_UPDATED', 'SITE_APPEARANCE_RESET')`
    )
    .all() as { action: string; metadata_json: string }[];
  assert.ok(auditRows.some((r) => r.action === 'SITE_APPEARANCE_RESET'));
  assert.ok(
    auditRows.some(
      (r) => r.action === 'SITE_SETTINGS_UPDATED' && r.metadata_json.includes('themeColors')
    )
  );

  sqlite.close();
});

test('Email OTP second factor: enable, challenge, wrong/replayed code, login', async () => {
  const sqlite = new DatabaseSync(':memory:');
  applyAllMigrations(sqlite);
  const env = makeTestEnv(sqlite);
  const client = new TestClient(env, '127.0.0.30');
  const reg = await client.json('/api/v1/auth/register', 'POST', {
    full_name: 'کاربر کد ایمیل',
    email: 'otp2fa@arayeshgahyar.ir',
    phone: '09170000030',
    password: 'StrongPass123',
    accept_policies: true,
    ...(await client.solveBotChallenge()),
  });
  assert.equal(reg.status, 201);
  sqlite.prepare(`UPDATE users SET email_verified_at = ? WHERE email = ?`)
    .run(new Date().toISOString(), 'otp2fa@arayeshgahyar.ir');

  const reqEnable = await client.json('/api/v1/auth/2fa/email-otp/request-enable', 'POST', {});
  assert.equal(reqEnable.status, 200);
  const enableCode = String(reqEnable.data.devOtpHint ?? '');
  assert.match(enableCode, /^\d{6}$/);
  const wrong = await client.json('/api/v1/auth/2fa/email-otp/enable', 'POST', { code: '000000' === enableCode ? '111111' : '000000' });
  assert.equal(wrong.status, 400);
  const enable = await client.json('/api/v1/auth/2fa/email-otp/enable', 'POST', { code: enableCode });
  assert.equal(enable.status, 200);
  // Email-code-only accounts get backup codes too (previously empty).
  const issuedBackup = enable.data.recoveryCodes as string[];
  assert.equal(issuedBackup.length, 8);
  const viewBackup = await client.json('/api/v1/auth/2fa/recovery-codes/view', 'POST', { password: 'StrongPass123' });
  assert.equal(viewBackup.status, 200);
  assert.deepEqual((viewBackup.data.codes as Array<{ code: string }>).map((c) => c.code).sort(), [...issuedBackup].sort());
  // Regeneration works with an emailed code requested from this section.
  const reqRecovery = await client.json('/api/v1/auth/2fa/recovery-codes/request-code', 'POST', {});
  assert.equal(reqRecovery.status, 200);
  const recoveryCode = String(reqRecovery.data.devOtpHint ?? '');
  assert.match(recoveryCode, /^\d{6}$/);
  const regenBackup = await client.json('/api/v1/auth/2fa/recovery-codes/regenerate', 'POST', {
    password: 'StrongPass123', code: recoveryCode,
  });
  assert.equal(regenBackup.status, 200);
  assert.equal((regenBackup.data.codes as unknown[]).length, 8);
  // Passwordless (Google) accounts reauthenticate with the code alone.
  const savedHash = (sqlite.prepare(`SELECT password_hash FROM users WHERE email = ?`).get('otp2fa@arayeshgahyar.ir') as { password_hash: string }).password_hash;
  sqlite.prepare(`UPDATE users SET password_hash = NULL WHERE email = ?`).run('otp2fa@arayeshgahyar.ir');
  const reqRecovery2 = await client.json('/api/v1/auth/2fa/recovery-codes/request-code', 'POST', {});
  assert.equal(reqRecovery2.status, 200);
  const viewNoPassword = await client.json('/api/v1/auth/2fa/recovery-codes/view', 'POST', {
    code: String(reqRecovery2.data.devOtpHint ?? ''),
  });
  assert.equal(viewNoPassword.status, 200);
  assert.equal((viewNoPassword.data.codes as unknown[]).length, 8);
  const reqRecovery3 = await client.json('/api/v1/auth/2fa/recovery-codes/request-code', 'POST', {});
  assert.equal(reqRecovery3.status, 200);
  const regenNoPassword = await client.json('/api/v1/auth/2fa/recovery-codes/regenerate', 'POST', {
    code: String(reqRecovery3.data.devOtpHint ?? ''),
  });
  assert.equal(regenNoPassword.status, 200);
  assert.equal((regenNoPassword.data.codes as unknown[]).length, 8);
  sqlite.prepare(`UPDATE users SET password_hash = ? WHERE email = ?`).run(savedHash, 'otp2fa@arayeshgahyar.ir');
  // Replayed enable code must not work again.
  const replay = await client.json('/api/v1/auth/2fa/email-otp/enable', 'POST', { code: enableCode });
  assert.equal(replay.status, 400);

  const fresh = new TestClient(env, '127.0.0.31');
  const login = await fresh.json('/api/v1/auth/login', 'POST', {
    email: 'otp2fa@arayeshgahyar.ir',
    password: 'StrongPass123',
    accept_policies: true,
    ...(await fresh.solveBotChallenge()),
  });
  assert.equal(login.status, 200);
  assert.equal(login.data.requires2FA, true);
  const twoFactor = login.data.twoFactor as { methods: { totp: boolean; emailOtp: boolean }; maskedEmail: string };
  assert.equal(twoFactor.methods.emailOtp, true);
  assert.equal(twoFactor.methods.totp, false);
  assert.ok(twoFactor.maskedEmail.includes('@'));
  const challengeToken = String(login.data.challengeToken);

  const reqLogin = await fresh.json('/api/v1/auth/2fa/email-otp/request-login', 'POST', { challengeToken });
  assert.equal(reqLogin.status, 200);
  const loginCode = String(reqLogin.data.devOtpHint ?? '');
  assert.match(loginCode, /^\d{6}$/);
  const badVerify = await fresh.json('/api/v1/auth/2fa/verify-login', 'POST', {
    challengeToken, code: '000000' === loginCode ? '111111' : '000000', method: 'email_otp',
  });
  assert.equal(badVerify.status, 401);
  const verify = await fresh.json('/api/v1/auth/2fa/verify-login', 'POST', {
    challengeToken, code: loginCode, method: 'email_otp',
  });
  assert.equal(verify.status, 200);
  assert.equal((verify.data.user as { otp_2fa_enabled: boolean }).otp_2fa_enabled, true);
  // Challenge is single-use.
  const again = await fresh.json('/api/v1/auth/2fa/verify-login', 'POST', {
    challengeToken, code: loginCode, method: 'email_otp',
  });
  assert.notEqual(again.status, 200);
  sqlite.close();
});

test('OTP switch auto-enables with authenticator app and toggles safely', async () => {
  const sqlite = new DatabaseSync(':memory:');
  applyAllMigrations(sqlite);
  const env = makeTestEnv(sqlite);
  const client = new TestClient(env, '127.0.0.32');
  const reg = await client.json('/api/v1/auth/register', 'POST', {
    full_name: 'کاربر سوئیچ OTP',
    email: 'otpswitch@arayeshgahyar.ir',
    phone: '09170000032',
    password: 'StrongPass123!',
    accept_policies: true,
    ...(await client.solveBotChallenge()),
  });
  assert.equal(reg.status, 201);
  sqlite.prepare(`UPDATE users SET email_verified_at = ? WHERE email = ?`)
    .run(new Date().toISOString(), 'otpswitch@arayeshgahyar.ir');

  // Without the app, the switch cannot bypass mailbox proof.
  const directOn = await client.json('/api/v1/auth/2fa/email-otp/switch', 'POST', { enabled: true });
  assert.equal(directOn.status, 400);

  const setup = await client.json('/api/v1/auth/2fa/setup', 'POST', {});
  assert.equal(setup.status, 200);
  const secret = String(setup.data.secret ?? '');
  assert.ok(secret.length >= 16);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0; let value = 0; const bytes: number[] = [];
  for (const ch of secret.replace(/=+$/, '')) {
    value = (value << 5) | alphabet.indexOf(ch); bits += 5;
    if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = crypto.createHmac('sha1', Buffer.from(bytes)).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const code = String(((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000)).padStart(6, '0');

  const enable = await client.json('/api/v1/auth/2fa/enable', 'POST', { code });
  assert.equal(enable.status, 200);
  assert.equal(enable.data.emailOtpAutoEnabled, true);
  assert.equal(enable.data.emailOtpEnabled, true);
  const row = sqlite.prepare(`SELECT totp_enabled, otp_2fa_enabled FROM users WHERE email = ?`)
    .get('otpswitch@arayeshgahyar.ir') as { totp_enabled: number; otp_2fa_enabled: number };
  assert.deepEqual({ ...row }, { totp_enabled: 1, otp_2fa_enabled: 1 });

  const off = await client.json('/api/v1/auth/2fa/email-otp/switch', 'POST', { enabled: false });
  assert.equal(off.status, 200);
  assert.equal(off.data.otp_2fa_enabled, false);
  const on = await client.json('/api/v1/auth/2fa/email-otp/switch', 'POST', { enabled: true });
  assert.equal(on.status, 200);
  assert.equal(on.data.otp_2fa_enabled, true);

  // Backup codes: encrypted in the database, viewable with the password,
  // used state visible, and regenerable automatically.
  const issued = enable.data.recoveryCodes as string[];
  assert.equal(issued.length, 8);
  const stored = sqlite.prepare(`SELECT code_hash, code_enc, used_at FROM totp_recovery_codes ORDER BY created_at, id`)
    .all() as Array<{ code_hash: string; code_enc: string | null; used_at: string | null }>;
  assert.equal(stored.length, 8);
  for (const r of stored) {
    assert.ok(r.code_enc && r.code_enc.includes(':'));
    for (const plain of issued) assert.ok(!r.code_enc!.includes(plain));
  }
  const badView = await client.json('/api/v1/auth/2fa/recovery-codes/view', 'POST', { password: 'StrongPass123!x' });
  assert.equal(badView.status, 401);
  sqlite.prepare(`UPDATE totp_recovery_codes SET used_at = ? WHERE code_enc = ?`)
    .run(new Date().toISOString(), stored[0].code_enc);
  const view = await client.json('/api/v1/auth/2fa/recovery-codes/view', 'POST', { password: 'StrongPass123!' });
  assert.equal(view.status, 200);
  const viewed = view.data.codes as Array<{ code: string; used: boolean }>;
  assert.equal(viewed.length, 8);
  assert.equal(viewed.filter((c) => c.used).length, 1);
  assert.deepEqual(viewed.map((c) => c.code).sort(), [...issued].sort());

  const regen = await client.json('/api/v1/auth/2fa/recovery-codes/regenerate', 'POST', {
    password: 'StrongPass123!', code,
  });
  assert.equal(regen.status, 200);
  const freshCodes = regen.data.codes as Array<{ code: string; used: boolean }>;
  assert.equal(freshCodes.length, 8);
  assert.ok(freshCodes.every((c) => !c.used));
  const after = sqlite.prepare(`SELECT COUNT(*) AS n FROM totp_recovery_codes WHERE code_enc IS NOT NULL AND used_at IS NULL`)
    .get() as { n: number };
  assert.equal(after.n, 8);
  sqlite.close();
});
