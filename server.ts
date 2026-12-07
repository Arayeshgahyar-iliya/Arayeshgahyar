import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { createServer as createViteServer } from 'vite';
import apiApp from './api/src/index';
import type {
  D1DatabaseLike,
  D1PreparedStatementLike,
  D1QueryResult,
  KVNamespaceLike,
  R2BucketLike,
  R2ObjectLike,
  SqlParam,
} from './api/src/db/client';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Ephemeral dev-only fallback pepper if .dev.vars / env is not configured
const DEV_FALLBACK_PEPPER =
  process.env.SESSION_PEPPER ||
  crypto.createHash('sha256').update(process.cwd() + ':ay-local-dev-pepper').digest('hex');

const LOCAL_DEV_DIR = path.resolve(process.cwd(), '.local-dev');
const SQLITE_PATH = path.join(LOCAL_DEV_DIR, 'arayeshgahyar.sqlite');
const R2_DIR = path.join(LOCAL_DEV_DIR, 'r2');

fs.mkdirSync(LOCAL_DEV_DIR, { recursive: true });
fs.mkdirSync(R2_DIR, { recursive: true });

function initSqliteDatabase(): DatabaseSync {
  const sqlite = new DatabaseSync(SQLITE_PATH);
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec('PRAGMA journal_mode = WAL;');
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS _local_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
  `);

  const migrationsDir = path.resolve(process.cwd(), 'migrations');
  if (fs.existsSync(migrationsDir)) {
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    for (const file of files) {
      const done = sqlite
        .prepare('SELECT name FROM _local_migrations WHERE name = ?')
        .get(file);
      if (!done) {
        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
        sqlite.exec(sql);
        sqlite.prepare('INSERT INTO _local_migrations (name) VALUES (?)').run(file);
      }
    }
  }

  // Apply dev seed only if salons table is empty in non-production
  if (!IS_PROD) {
    const countRow = sqlite.prepare('SELECT COUNT(*) AS cnt FROM salons').get() as { cnt: number };
    const seedPath = path.resolve(process.cwd(), 'seeds', 'dev_seed.sql');
    if (countRow.cnt === 0 && fs.existsSync(seedPath)) {
      sqlite.exec(fs.readFileSync(seedPath, 'utf-8'));
    }
  }

  return sqlite;
}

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

function createLocalR2Adapter(): R2BucketLike {
  const safePath = (key: string): string => {
    const clean = key.replace(/^\/+/, '');
    const resolved = path.resolve(R2_DIR, clean);
    if (!resolved.startsWith(R2_DIR + path.sep)) {
      throw new Error('Invalid R2 key path');
    }
    return resolved;
  };

  return {
    async put(key, value, options) {
      const target = safePath(key);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const buf =
        typeof value === 'string'
          ? Buffer.from(value, 'utf-8')
          : value instanceof Uint8Array
            ? Buffer.from(value)
            : Buffer.from(new Uint8Array(value));
      fs.writeFileSync(target, buf);
      if (options?.httpMetadata?.contentType) {
        fs.writeFileSync(`${target}.meta.json`, JSON.stringify({ contentType: options.httpMetadata.contentType }));
      }
    },
    async get(key): Promise<R2ObjectLike | null> {
      const target = safePath(key);
      if (!fs.existsSync(target)) return null;
      const data = fs.readFileSync(target);
      let contentType: string | undefined;
      if (fs.existsSync(`${target}.meta.json`)) {
        try {
          contentType = JSON.parse(fs.readFileSync(`${target}.meta.json`, 'utf-8')).contentType;
        } catch {
          contentType = undefined;
        }
      }
      return {
        key,
        size: data.byteLength,
        httpMetadata: { contentType },
        async arrayBuffer() {
          return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
        },
      };
    },
    async delete(key) {
      const target = safePath(key);
      if (fs.existsSync(target)) fs.unlinkSync(target);
      if (fs.existsSync(`${target}.meta.json`)) fs.unlinkSync(`${target}.meta.json`);
    },
  };
}

function createLocalKVAdapter(): KVNamespaceLike {
  const store = new Map<string, { value: string; expiresAt: number | null }>();
  return {
    async get(key) {
      const item = store.get(key);
      if (!item) return null;
      if (item.expiresAt && item.expiresAt <= Date.now()) {
        store.delete(key);
        return null;
      }
      return item.value;
    },
    async put(key, value, options) {
      store.set(key, {
        value,
        expiresAt: options?.expirationTtl ? Date.now() + options.expirationTtl * 1000 : null,
      });
    },
    async delete(key) {
      store.delete(key);
    },
  };
}

const MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

async function toWebRequest(req: http.IncomingMessage): Promise<Request> {
  const host = req.headers.host || `localhost:${PORT}`;
  const proto = (req.headers['x-forwarded-proto'] as string) || 'http';
  const url = `${proto}://${host}${req.url || '/'}`;

  const headers = new Headers();
  for (const [key, val] of Object.entries(req.headers)) {
    if (Array.isArray(val)) {
      val.forEach((v) => headers.append(key, v));
    } else if (typeof val === 'string') {
      headers.set(key, val);
    }
  }

  let body: BodyInit | undefined;
  if (req.method && !['GET', 'HEAD'].includes(req.method)) {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    if (chunks.length > 0) {
      body = Buffer.concat(chunks);
    }
  }

  return new Request(url, {
    method: req.method,
    headers,
    body,
  });
}

async function main() {
  const sqlite = initSqliteDatabase();
  const db = createD1Adapter(sqlite);
  const r2 = createLocalR2Adapter();
  const kv = createLocalKVAdapter();

  const vite = !IS_PROD
    ? await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      })
    : null;

  const distDir = path.resolve(process.cwd(), 'dist');

  const server = http.createServer(async (req, res) => {
    const reqPath = (req.url || '/').split('?')[0];

    if (reqPath.startsWith('/api/')) {
      try {
        const webReq = await toWebRequest(req);
        const host = req.headers.host || `localhost:${PORT}`;
        const proto = (req.headers['x-forwarded-proto'] as string) || 'http';
        const env = {
          DB: db,
          R2: r2,
          KV: kv,
          APP_ORIGIN: process.env.APP_ORIGIN || `${proto}://${host}`,
          ENVIRONMENT: process.env.ENVIRONMENT || (IS_PROD ? 'production' : 'development'),
          SESSION_PEPPER: DEV_FALLBACK_PEPPER,
          OTP_PEPPER: process.env.OTP_PEPPER || DEV_FALLBACK_PEPPER,
          TOTP_ENCRYPTION_KEY: process.env.TOTP_ENCRYPTION_KEY || DEV_FALLBACK_PEPPER,
          R2_SIGNED_URL_SECRET: process.env.R2_SIGNED_URL_SECRET || DEV_FALLBACK_PEPPER,
          TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY,
          SMS_ENABLED: process.env.SMS_ENABLED || 'false',
          EMAIL_ENABLED: process.env.EMAIL_ENABLED || 'false',
          PAYMENT_ENABLED: process.env.PAYMENT_ENABLED || 'false',
          TELEGRAM_ENABLED: process.env.TELEGRAM_ENABLED || 'false',
          TELEGRAM_WEBHOOK_SECRET: process.env.TELEGRAM_WEBHOOK_SECRET,
        };

        const webRes = await apiApp.fetch(webReq, env);
        res.statusCode = webRes.status;
        webRes.headers.forEach((val, key) => {
          if (key.toLowerCase() === 'set-cookie') {
            const existing = res.getHeader('Set-Cookie');
            const list = Array.isArray(existing) ? existing : existing ? [String(existing)] : [];
            res.setHeader('Set-Cookie', [...list, val]);
          } else {
            res.setHeader(key, val);
          }
        });
        const arrBuf = await webRes.arrayBuffer();
        res.end(Buffer.from(arrBuf));
      } catch (err) {
        console.error('API bridge error:', err);
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'server_error' }));
      }
      return;
    }

    if (vite) {
      vite.middlewares(req, res, () => {
        res.statusCode = 404;
        res.end('Not found');
      });
      return;
    }

    // Production static serve from dist/
    const cleanRel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
    const candidate = path.resolve(distDir, cleanRel);
    const fileToServe =
      candidate.startsWith(distDir + path.sep) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()
        ? candidate
        : path.join(distDir, 'index.html');

    const ext = path.extname(fileToServe);
    res.setHeader('Content-Type', MIME_MAP[ext] || 'application/octet-stream');
    fs.createReadStream(fileToServe).pipe(res);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`ArayeshgahYar dev/API server listening on http://0.0.0.0:${PORT}`);
  });
}

main().catch((err) => {
  console.error('Server boot failed:', err);
  process.exit(1);
});
