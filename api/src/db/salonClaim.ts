import { hashWithPepper } from '../auth';
import type { D1DatabaseLike } from './client';
import { newUlid, nowUtcIso } from './client';
import { normalizeDigits } from '../security';
import type { AuthUser, Env } from '../types';

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_BODY_LEN = 12;

function randomChars(len: number): string {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

export function generateRawClaimCode(): string {
  const raw = randomChars(CODE_BODY_LEN);
  return `AY-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export function normalizeClaimCode(input: unknown): string {
  const normalized = normalizeDigits(String(input ?? ''))
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const stripped =
    normalized.startsWith('AY') && (normalized.length === 10 || normalized.length === 14)
      ? normalized.slice(2)
      : normalized;
  if (stripped.length === 12) {
    return `AY-${stripped.slice(0, 4)}-${stripped.slice(4, 8)}-${stripped.slice(8, 12)}`;
  }
  if (stripped.length === 8) {
    return `AY-${stripped.slice(0, 4)}-${stripped.slice(4, 8)}`;
  }
  return '';
}

export function makeCodeHint(formattedCode: string): string {
  if (!formattedCode) return 'AY-••••-••••-••••';
  if (formattedCode.length >= 17) {
    return `AY-${formattedCode.slice(3, 5)}••-••••-••${formattedCode.slice(15, 17)}`;
  }
  if (formattedCode.length < 12) return 'AY-••••-••••';
  return `AY-${formattedCode.slice(3, 5)}••-••${formattedCode.slice(10, 12)}`;
}

export function maskPhone(phone: string): string {
  const p = normalizeDigits(phone).replace(/\s+/g, '');
  if (p.length < 7) return '';
  return `${p.slice(0, 4)}•••${p.slice(-3)}`;
}

function getPepper(env: Env): string {
  return env.SESSION_PEPPER;
}

const ensuredClaimTables = new WeakSet<object>();

export async function ensureSalonClaimCodesTable(db: D1DatabaseLike): Promise<void> {
  if (ensuredClaimTables.has(db)) return;
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS salon_claim_codes (
        id                  TEXT PRIMARY KEY,
        salon_id            TEXT NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
        code_hash           TEXT NOT NULL UNIQUE,
        code_hint           TEXT NOT NULL,
        target_phone        TEXT NOT NULL DEFAULT '',
        recipient_note      TEXT NOT NULL DEFAULT '',
        status              TEXT NOT NULL DEFAULT 'active'
                            CHECK (status IN ('active', 'claimed', 'revoked')),
        expires_at          TEXT NOT NULL,
        created_by_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
        claimed_by_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
        claimed_at          TEXT,
        created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      )`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_salon_claim_codes_salon_status
       ON salon_claim_codes(salon_id, status, created_at DESC)`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_salon_claim_codes_hash
       ON salon_claim_codes(code_hash)`
    ),
  ]);
  ensuredClaimTables.add(db);
}

export interface CreatedClaimInvite {
  id: string;
  salonId: string;
  code: string;
  codeHint: string;
  invitePath: string;
  targetPhone: string;
  recipientNote: string;
  expiresAt: string;
  status: 'active';
}

export async function createSalonClaimCode(
  db: D1DatabaseLike,
  env: Env,
  params: {
    salonId: string;
    createdByUserId: string;
    targetPhone?: string;
    recipientNote?: string;
    expiresInDays?: number;
  }
): Promise<CreatedClaimInvite> {
  await ensureSalonClaimCodesTable(db);
  const now = nowUtcIso();
  const days = Math.min(90, Math.max(1, Math.floor(Number(params.expiresInDays) || 14)));
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
  const rawPhone = normalizeDigits(String(params.targetPhone ?? '')).replace(/\s+/g, '').slice(0, 20);
  const recipientNote = String(params.recipientNote ?? '').trim().slice(0, 120);

  const code = generateRawClaimCode();
  const codeHash = await hashWithPepper(`claim:${code}`, getPepper(env));
  const codeHint = makeCodeHint(code);
  const id = newUlid();

  await db.batch([
    db
      .prepare(
        `UPDATE salon_claim_codes
         SET status = 'revoked'
         WHERE salon_id = ? AND status = 'active'`
      )
      .bind(params.salonId),
    db
      .prepare(
        `INSERT INTO salon_claim_codes (
          id, salon_id, code_hash, code_hint, target_phone, recipient_note,
          status, expires_at, created_by_user_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
      )
      .bind(id, params.salonId, codeHash, codeHint, rawPhone, recipientNote, expiresAt, params.createdByUserId, now),
  ]);

  return {
    id,
    salonId: params.salonId,
    code,
    codeHint,
    invitePath: `/claim/${code}`,
    targetPhone: rawPhone,
    recipientNote,
    expiresAt,
    status: 'active',
  };
}

export interface ClaimCodeListItem {
  id: string;
  code_hint: string;
  target_phone_masked: string;
  recipient_note: string;
  status: 'active' | 'claimed' | 'revoked' | 'expired';
  expires_at: string;
  created_at: string;
  claimed_at: string | null;
  claimed_by_name: string | null;
  claimed_by_phone: string | null;
}

export async function listSalonClaimCodes(
  db: D1DatabaseLike,
  salonId: string
): Promise<ClaimCodeListItem[]> {
  await ensureSalonClaimCodesTable(db);
  const res = await db
    .prepare(
      `SELECT cc.id, cc.code_hint, cc.target_phone, cc.recipient_note, cc.status,
              cc.expires_at, cc.created_at, cc.claimed_at,
              u.full_name AS claimed_by_name, u.phone AS claimed_by_phone
       FROM salon_claim_codes cc
       LEFT JOIN users u ON u.id = cc.claimed_by_user_id
       WHERE cc.salon_id = ?
       ORDER BY cc.created_at DESC
       LIMIT 15`
    )
    .bind(salonId)
    .all<{
      id: string;
      code_hint: string;
      target_phone: string;
      recipient_note: string;
      status: 'active' | 'claimed' | 'revoked';
      expires_at: string;
      created_at: string;
      claimed_at: string | null;
      claimed_by_name: string | null;
      claimed_by_phone: string | null;
    }>();

  const nowMs = Date.now();
  return (res.results || []).map((r) => {
    const expired = r.status === 'active' && Date.parse(r.expires_at) <= nowMs;
    return {
      id: r.id,
      code_hint: r.code_hint,
      target_phone_masked: r.target_phone ? maskPhone(r.target_phone) : '',
      recipient_note: r.recipient_note || '',
      status: expired ? 'expired' : r.status,
      expires_at: r.expires_at,
      created_at: r.created_at,
      claimed_at: r.claimed_at,
      claimed_by_name: r.claimed_by_name,
      claimed_by_phone: r.claimed_by_phone,
    };
  });
}

export async function revokeSalonClaimCode(
  db: D1DatabaseLike,
  salonId: string,
  codeId: string
): Promise<boolean> {
  await ensureSalonClaimCodesTable(db);
  const result = await db
    .prepare(
      `UPDATE salon_claim_codes
       SET status = 'revoked'
       WHERE id = ? AND salon_id = ? AND status = 'active'`
    )
    .bind(codeId, salonId)
    .run();
  return (result.meta?.changes ?? 0) > 0;
}

export type ClaimPreviewResult =
  | {
      ok: true;
      salon: {
        id: string;
        slug: string;
        name: string;
        neighborhood: string;
        address: string;
        hoursLabel: string;
        genderTarget: string;
        logoUrl: string;
        alreadyHasOwner: boolean;
      };
      codeHint: string;
      expiresAt: string;
      recipientNote: string;
      phoneLocked: boolean;
      targetPhoneMasked: string;
    }
  | { ok: false; status: 400 | 404 | 409; code: string; message: string };

export async function previewSalonByClaimCode(
  db: D1DatabaseLike,
  env: Env,
  rawInput: unknown,
  options?: { authenticated?: boolean }
): Promise<ClaimPreviewResult> {
  await ensureSalonClaimCodesTable(db);
  const code = normalizeClaimCode(rawInput);
  if (!code) {
    return {
      ok: false,
      status: 400,
      code: 'invalid_claim_code',
      message: 'فرمت کد اختصاصی معتبر نیست. کد باید مشابه AY-ABCD-2345-6789 باشد.',
    };
  }

  const codeHash = await hashWithPepper(`claim:${code}`, getPepper(env));
  const row = await db
    .prepare(
      `SELECT cc.id, cc.salon_id, cc.code_hint, cc.target_phone, cc.recipient_note,
              cc.status, cc.expires_at,
              s.slug, s.name, s.neighborhood, s.address, s.hours_label,
              s.gender_target, s.logo_image_key, s.owner_user_id, s.deleted_at
       FROM salon_claim_codes cc
       JOIN salons s ON s.id = cc.salon_id
       WHERE cc.code_hash = ?`
    )
    .bind(codeHash)
    .first<{
      id: string;
      salon_id: string;
      code_hint: string;
      target_phone: string;
      recipient_note: string;
      status: 'active' | 'claimed' | 'revoked';
      expires_at: string;
      slug: string;
      name: string;
      neighborhood: string;
      address: string;
      hours_label: string;
      gender_target: string;
      logo_image_key: string;
      owner_user_id: string | null;
      deleted_at: string | null;
    }>();

  if (!row || row.deleted_at) {
    return {
      ok: false,
      status: 404,
      code: 'claim_code_not_found',
      message: 'کد واردشده معتبر نیست یا آرایشگاه مرتبط حذف شده است.',
    };
  }

  if (row.status === 'claimed') {
    return {
      ok: false,
      status: 409,
      code: 'claim_code_used',
      message: 'این کد اختصاصی قبلاً استفاده و غیرفعال شده است. برای دریافت کد جدید با مدیریت تماس بگیرید.',
    };
  }

  if (row.status === 'revoked') {
    return {
      ok: false,
      status: 409,
      code: 'claim_code_revoked',
      message: 'این کد توسط مدیریت ابطال شده است. لطفاً کد جدید را دریافت کنید.',
    };
  }

  if (Date.parse(row.expires_at) <= Date.now()) {
    return {
      ok: false,
      status: 409,
      code: 'claim_code_expired',
      message: 'مهلت استفاده از این کد به پایان رسیده است. لطفاً از مدیریت کد تازه‌ای دریافت کنید.',
    };
  }

  const isAuth = Boolean(options?.authenticated);
  if (row.owner_user_id) {
    return {
      ok: false,
      status: 409,
      code: 'salon_already_claimed',
      message: 'این آرایشگاه هم‌اکنون دارای مالک فعال است. برای انتقال مالکیت با پشتیبانی یا مالک سایت تماس بگیرید.',
    };
  }

  return {
    ok: true,
    salon: {
      id: row.salon_id,
      slug: row.slug,
      name: row.name,
      neighborhood: row.neighborhood,
      address: isAuth ? row.address : 'پس از ورود به حساب کاربری نمایش داده می‌شود',
      hoursLabel: row.hours_label,
      genderTarget: row.gender_target,
      logoUrl: row.logo_image_key || '',
      alreadyHasOwner: Boolean(row.owner_user_id),
    },
    codeHint: row.code_hint,
    expiresAt: row.expires_at,
    recipientNote: isAuth ? row.recipient_note || '' : '',
    phoneLocked: Boolean(row.target_phone),
    targetPhoneMasked: row.target_phone ? maskPhone(row.target_phone) : '',
  };
}

export type ClaimRedeemResult =
  | {
      ok: true;
      salonId: string;
      salonSlug: string;
      salonName: string;
      claimCodeId: string;
      createdByUserId: string | null;
    }
  | { ok: false; status: 400 | 403 | 404 | 409; code: string; message: string };

export async function redeemSalonClaimCode(
  db: D1DatabaseLike,
  env: Env,
  params: {
    user: AuthUser;
    rawCode: unknown;
    acceptedRules: boolean;
    phoneConfirmLast4?: string;
  }
): Promise<ClaimRedeemResult> {
  await ensureSalonClaimCodesTable(db);
  if (!params.acceptedRules) {
    return {
      ok: false,
      status: 400,
      code: 'policies_required',
      message: 'برای فعال‌سازی پنل آرایشگاه، پذیرش قوانین مدیریت سالن الزامی است.',
    };
  }

  const code = normalizeClaimCode(params.rawCode);
  if (!code) {
    return {
      ok: false,
      status: 400,
      code: 'invalid_claim_code',
      message: 'فرمت کد اختصاصی معتبر نیست.',
    };
  }

  const codeHash = await hashWithPepper(`claim:${code}`, getPepper(env));
  const row = await db
    .prepare(
      `SELECT cc.id, cc.salon_id, cc.target_phone, cc.status, cc.expires_at, cc.created_by_user_id,
              s.slug, s.name, s.owner_user_id, s.deleted_at
       FROM salon_claim_codes cc
       JOIN salons s ON s.id = cc.salon_id
       WHERE cc.code_hash = ?`
    )
    .bind(codeHash)
    .first<{
      id: string;
      salon_id: string;
      target_phone: string;
      status: 'active' | 'claimed' | 'revoked';
      expires_at: string;
      created_by_user_id: string | null;
      slug: string;
      name: string;
      owner_user_id: string | null;
      deleted_at: string | null;
    }>();

  if (!row || row.deleted_at) {
    return {
      ok: false,
      status: 404,
      code: 'claim_code_not_found',
      message: 'کد واردشده معتبر نیست.',
    };
  }

  if (row.status === 'claimed') {
    return {
      ok: false,
      status: 409,
      code: 'claim_code_used',
      message: 'این کد قبلاً استفاده شده است.',
    };
  }

  if (row.status === 'revoked') {
    return {
      ok: false,
      status: 409,
      code: 'claim_code_revoked',
      message: 'این کد توسط مدیریت ابطال شده است.',
    };
  }

  if (Date.parse(row.expires_at) <= Date.now()) {
    return {
      ok: false,
      status: 409,
      code: 'claim_code_expired',
      message: 'مهلت استفاده از این کد به پایان رسیده است.',
    };
  }

  if (row.owner_user_id) {
    return {
      ok: false,
      status: 409,
      code: 'salon_already_claimed',
      message: 'این آرایشگاه هم‌اکنون دارای مالک فعال است و کد قابل استفاده نیست.',
    };
  }

  if (row.target_phone) {
    const cleanTarget = normalizeDigits(row.target_phone).replace(/\D/g, '');
    const cleanUserPhone = normalizeDigits(params.user.phone || '').replace(/\D/g, '');
    if (!cleanUserPhone || cleanTarget !== cleanUserPhone) {
      return {
        ok: false,
        status: 403,
        code: 'claim_phone_mismatch',
        message: 'این کد فقط برای شماره موبایل ثبت‌شده توسط مدیریت قابل فعال‌سازی است.',
      };
    }
    const providedLast4 = normalizeDigits(params.phoneConfirmLast4 || '').replace(/\D/g, '');
    if (cleanTarget.length >= 4 && providedLast4 !== cleanTarget.slice(-4)) {
      return {
        ok: false,
        status: 400,
        code: 'phone_confirm_mismatch',
        message: 'چهار رقم پایانی شماره موبایل تأییدشده صحیح نیست.',
      };
    }
  }

  const now = nowUtcIso();
  const ownerGuardRes = await db
    .prepare(
      `UPDATE salons
       SET owner_user_id = ?, updated_at = ?
       WHERE id = ? AND (owner_user_id IS NULL OR owner_user_id = '')`
    )
    .bind(params.user.id, now, row.salon_id)
    .run();

  if ((ownerGuardRes.meta?.changes ?? 0) !== 1) {
    return {
      ok: false,
      status: 409,
      code: 'salon_already_claimed',
      message: 'این آرایشگاه همین لحظه توسط مالک دیگری فعال شده است.',
    };
  }

  const markRes = await db
    .prepare(
      `UPDATE salon_claim_codes
       SET status = 'claimed', claimed_by_user_id = ?, claimed_at = ?
       WHERE id = ? AND status = 'active' AND expires_at > ?`
    )
    .bind(params.user.id, now, row.id, now)
    .run();

  if ((markRes.meta?.changes ?? 0) !== 1) {
    await db
      .prepare(`UPDATE salons SET owner_user_id = NULL, updated_at = ? WHERE id = ? AND owner_user_id = ?`)
      .bind(now, row.salon_id, params.user.id)
      .run();
    return {
      ok: false,
      status: 409,
      code: 'claim_code_used',
      message: 'این کد همین لحظه منقضی یا توسط درخواست دیگری استفاده شده است.',
    };
  }

  const stmts = [
    db
      .prepare(
        `INSERT INTO salon_memberships (id, salon_id, user_id, role, is_active, granted_by, created_at, updated_at)
         VALUES (?, ?, ?, 'salon_owner', 1, ?, ?, ?)
         ON CONFLICT(salon_id, user_id, role) DO UPDATE SET is_active = 1, updated_at = excluded.updated_at`
      )
      .bind(newUlid(), row.salon_id, params.user.id, row.created_by_user_id, now, now),
    db
      .prepare(
        `UPDATE users
         SET role = CASE WHEN role = 'customer' THEN 'barber' ELSE role END,
             salon_id = COALESCE(salon_id, ?),
             updated_at = ?
         WHERE id = ?`
      )
      .bind(row.salon_id, now, params.user.id),
    db
      .prepare(
        `INSERT INTO notifications (id, user_id, channel, type, title, body, status, created_by)
         VALUES (?, ?, 'in_app', 'salon_claimed', ?, ?, 'sent', ?)`
      )
      .bind(
        newUlid(),
        params.user.id,
        `خوش آمدید! مدیریت «${row.name}» فعال شد`,
        'اکنون می‌توانید لوگو، تصاویر، ساعات کاری، آرایشگران، خدمات و بازه‌های رزرو سالن خود را تکمیل کنید.',
        row.created_by_user_id
      ),
  ];

  const notifyIds = new Set<string>();
  if (row.created_by_user_id && row.created_by_user_id !== params.user.id) {
    notifyIds.add(row.created_by_user_id);
  }
  const ownersRes = await db
    .prepare(`SELECT id FROM users WHERE role = 'owner' AND is_active = 1 AND deleted_at IS NULL`)
    .all<{ id: string }>();
  for (const o of ownersRes.results || []) {
    if (o.id && o.id !== params.user.id) notifyIds.add(o.id);
  }

  for (const recipientId of notifyIds) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO notifications (id, user_id, channel, type, title, body, status, created_by)
           VALUES (?, ?, 'in_app', 'salon_claimed_admin', ?, ?, 'sent', ?)`
        )
        .bind(
          newUlid(),
          recipientId,
          `مالک «${row.name}» با کد امنیتی وارد پنل شد`,
          `${params.user.full_name} (${params.user.phone || params.user.email || 'بدون شماره'}) با کد یک‌بارمصرف مالکیت این سالن را فعال کرد.`,
          params.user.id
        )
    );
  }

  await db.batch(stmts);

  return {
    ok: true,
    salonId: row.salon_id,
    salonSlug: row.slug,
    salonName: row.name,
    claimCodeId: row.id,
    createdByUserId: row.created_by_user_id,
  };
}
