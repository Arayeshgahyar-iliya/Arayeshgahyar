/**
 * Structural interfaces matching Cloudflare D1, R2, and KV runtime APIs.
 * All database queries MUST go through prepared statements with `.bind(...)`.
 * Never concatenate untrusted inputs into SQL strings.
 */

export type SqlParam = string | number | null;

export interface D1ExecMeta {
  changes: number;
  last_row_id?: number;
  duration?: number;
}

export interface D1QueryResult<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: D1ExecMeta;
}

export interface D1PreparedStatementLike {
  bind(...values: SqlParam[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1QueryResult<T>>;
  run(): Promise<D1QueryResult<never>>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
  batch<T = Record<string, unknown>>(
    statements: D1PreparedStatementLike[]
  ): Promise<D1QueryResult<T>[]>;
}

export interface R2ObjectLike {
  key: string;
  size: number;
  httpMetadata?: { contentType?: string };
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface R2BucketLike {
  put(
    key: string,
    value: ArrayBuffer | Uint8Array | string,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectLike | null>;
  delete(key: string): Promise<void>;
}

export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

const CROCKFORD_BASE32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function newUlid(nowMs: number = Date.now()): string {
  let time = nowMs;
  const timeChars = new Array<string>(10);
  for (let i = 9; i >= 0; i--) {
    timeChars[i] = CROCKFORD_BASE32[time % 32];
    time = Math.floor(time / 32);
  }

  const randomBytes = new Uint8Array(16);
  crypto.getRandomValues(randomBytes);
  let randPart = '';
  for (let i = 0; i < 16; i++) {
    randPart += CROCKFORD_BASE32[randomBytes[i] % 32];
  }
  return `${timeChars.join('')}${randPart}`;
}

export function nowUtcIso(): string {
  return new Date().toISOString();
}
