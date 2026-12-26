import { Hono } from 'hono';
import { deleteCookie, getCookie } from 'hono/cookie';
import {
  DUMMY_HASH,
  decryptSecret,
  encryptSecret,
  generateNumericOtp,
  generateRecoveryCodes,
  generateTotpSecretBase32,
  hashPassword,
  hashWithPepper,
  timingSafeEqualStr,
  verifyPassword,
  verifyTotpCode,
  verifyTotpCodeStep,
  passwordNeedsUpgrade,
} from '../auth';
import { syncUserPii, piiFingerprint } from '../pii';
import { newUlid, nowUtcIso } from '../db/client';
import { ensureGoogleSubColumn, verifyGoogleIdToken } from '../db/googleAuth';
import { getUserSalonMemberships } from '../db/salonAccess';
import { isEmailOtpReady, sendOtpEmail } from '../email';
import {
  CURRENT_POLICY_VERSION,
  checkRateLimit,
  cleanupExpiredSecurityData,
  createUserSession,
  ensureOrReadGuestSession,
  getBotProtectionConfig,
  getClientIp,
  getCookiePolicy,
  getUserPermissions,
  guestCookieName,
  maskEmailForLog,
  normalizeDigits,
  readJsonBody,
  recordUserConsent,
  requireAuth,
  sessionCookieName,
  verifyBotProtection,
  writeAuditLog,
} from '../security';
import { sendTelegramMessage } from '../payments';
import {
  TELEGRAM_BOT_USERNAME,
  finalizeTelegramLink,
  parseTelegramIdentifier,
} from '../telegramLink';
import type { AppContext, AppVariables, Env, UserRole } from '../types';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^09\d{9}$/;
const COMMON_PASSWORDS = ['123456','12345678','password','qwerty','111111','000000','abc123','123123'];
/** Server-side password rule (browser check can be bypassed): under 6
 * characters or any space is always rejected; anything longer is
 * accepted even when weak, except common/sequential/repeated ones.
 * Owner/admin passwords keep a higher minimum. */
function passwordProblem(password: string, minLength: number): string | null {
  if (/\s/.test(password)) return 'رمز عبور نباید فاصله داشته باشد؛ فاصله‌ها را حذف کنید.';
  if (password.length < 6) return 'رمز عبور کمتر از ۶ کاراکتر است و پذیرفته نمی‌شود.';
  if (password.length < minLength || password.length > 128) {
    return `رمز عبور باید حداقل ${minLength === 10 ? '۱۰' : '۶'} کاراکتر باشد.`;
  }
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.includes(lower) || /^(.)\1+$/.test(password) || '0123456789'.includes(password)) {
    return 'رمز عبور خیلی ضعیف و قابل حدس است؛ حرف بزرگ و کوچک، عدد و نشانه اضافه کنید.';
  }
  return null;
}


async function mergeGuestDataToUser(
  c: AppContext,
  guestId: string | null,
  userId: string
): Promise<void> {
  if (!guestId) return;
  const now = nowUtcIso();
  try {
    const guest = await c.env.DB.prepare(
      `SELECT id FROM guest_sessions WHERE id = ? AND expires_at > ?`
    ).bind(guestId, now).first<{ id: string }>();
    if (!guest) return;
    await c.env.DB.prepare(
      `UPDATE appointments
       SET customer_user_id = ?, updated_at = ?
       WHERE guest_session_id = ? AND customer_user_id IS NULL AND deleted_at IS NULL`
    )
      .bind(userId, now, guestId)
      .run();

    await c.env.DB.prepare(
      `UPDATE store_orders
       SET customer_user_id = ?, updated_at = ?
       WHERE guest_session_id = ? AND customer_user_id IS NULL AND deleted_at IS NULL`
    )
      .bind(userId, now, guestId)
      .run();

    await c.env.DB.prepare(
      `UPDATE order_groups
       SET customer_user_id = ?
       WHERE guest_session_id = ? AND customer_user_id IS NULL`
    )
      .bind(userId, guestId)
      .run();

    // Merge guest_sessions.cart_json into user's DB cart
    const guestRow = await c.env.DB.prepare(
      `SELECT cart_json FROM guest_sessions WHERE id = ?`
    )
      .bind(guestId)
      .first<{ cart_json: string }>();

    if (guestRow?.cart_json) {
      let guestItems: { productId: string; quantity: number }[] = [];
      try {
        const parsed = JSON.parse(guestRow.cart_json);
        if (Array.isArray(parsed)) guestItems = parsed;
      } catch {
        guestItems = [];
      }
      if (guestItems.length > 0) {
        let userCart = await c.env.DB.prepare(
          `SELECT id FROM carts WHERE user_id = ?`
        )
          .bind(userId)
          .first<{ id: string }>();

        if (!userCart) {
          const cartId = newUlid();
          await c.env.DB.prepare(
            `INSERT INTO carts (id, user_id, created_at, updated_at) VALUES (?, ?, ?, ?)`
          )
            .bind(cartId, userId, now, now)
            .run();
          userCart = { id: cartId };
        }

        const cartBatch: ReturnType<typeof c.env.DB.prepare>[] = [];
        for (const item of guestItems) {
          if (!item?.productId || typeof item.quantity !== 'number' || item.quantity < 1) continue;
          const qty = Math.min(50, Math.floor(item.quantity));
          cartBatch.push(
            c.env.DB.prepare(
              `INSERT INTO cart_items (id, cart_id, product_id, quantity, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(cart_id, product_id) DO UPDATE SET
                 quantity = MIN(50, cart_items.quantity + excluded.quantity),
                 updated_at = excluded.updated_at`
            ).bind(newUlid(), userCart.id, item.productId, qty, now, now)
          );
        }
        cartBatch.push(
          c.env.DB.prepare(
            `UPDATE guest_sessions SET cart_json = '[]', updated_at = ? WHERE id = ?`
          ).bind(now, guestId)
        );
        await c.env.DB.batch(cartBatch);
      }
    }
    // Burn the guest session after merge so the same cookie cannot merge
    // its data into a second account.
    await c.env.DB.prepare(
      `UPDATE guest_sessions SET cart_json = '[]', booking_draft_json = '{}',
              customer_name = NULL, customer_phone = NULL, customer_email = NULL,
              expires_at = ?, updated_at = ? WHERE id = ?`
    ).bind(now, now, guestId).run();
  } catch (err) {
    console.error('Guest merge warning:', err instanceof Error ? err.name : 'unknown');
  }
}

async function createSignedChallenge(
  userId: string,
  pepper: string
): Promise<string> {
  const jti = newUlid();
  const exp = Math.floor(Date.now() / 1000) + 300;
  const payload = `${userId}.${jti}.${exp}`;
  const sig = await hashWithPepper(payload, pepper);
  return `${payload}.${sig}`;
}

async function verifySignedChallenge(
  token: string,
  pepper: string
): Promise<{ userId: string; jti: string; exp: number } | null> {
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const [userId, jti, expStr, sig] = parts;
  const exp = Number.parseInt(expStr, 10);
  if (!userId || !jti || !Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return null;
  }
  const expected = await hashWithPepper(`${userId}.${jti}.${expStr}`, pepper);
  return timingSafeEqualStr(sig, expected) ? { userId, jti, exp } : null;
}

// ---- Email one-time-code second factor ---------------------------------
// The authenticator app stays the strongest method; the email code is an
// additional method the account holder turns on explicitly. Codes are
// hashed with a dedicated prefix, single-use, short-lived and rate
// limited exactly like the other OTP flows.
export function maskEmailFor2fa(email: string | null | undefined): string | null {
  if (!email || !email.includes('@')) return null;
  const [local, domain] = email.split('@');
  const head = local.slice(0, 2);
  return `${head}${'*'.repeat(Math.max(2, local.length - 2))}@${domain}`;
}

type TwoFactorUser = {
  id: string;
  email: string | null;
  full_name: string;
  totp_enabled: number;
  otp_2fa_enabled?: number;
};

function twoFactorMethods(user: TwoFactorUser, emailOtpAlreadyUsed: boolean) {
  return {
    // A login that already proved the email inbox cannot use the same
    // inbox as its "second" factor; the authenticator is then required.
    totp: user.totp_enabled === 1,
    emailOtp: user.otp_2fa_enabled === 1 && !emailOtpAlreadyUsed,
  };
}

async function issueEmailOtp2fa(
  c: AppContext,
  user: TwoFactorUser,
  kind: 'login' | 'enable' | 'recovery'
): Promise<{ sent: boolean; devOtpHint?: string; message?: string }> {
  if (!user.email) return { sent: false, message: 'ایمیلی برای حساب ثبت نشده است.' };
  const emailReady = isEmailOtpReady(c.env);
  if (!emailReady && c.env.ENVIRONMENT === 'production') {
    return { sent: false, message: 'سرویس ارسال ایمیل فعال نیست؛ از برنامه کدساز استفاده کنید.' };
  }
  const code = generateNumericOtp(6);
  const otpPepper = c.env.OTP_PEPPER || c.env.SESSION_PEPPER;
  const tokenHash = await hashWithPepper(`two_factor_otp:${kind}:${user.id}:${code}`, otpPepper);
  const target = `2fa-${kind}:${user.email.trim().toLowerCase()}`;
  const now = nowUtcIso();
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE auth_tokens SET used_at = ?
       WHERE user_id = ? AND purpose = 'email_verify' AND target = ? AND used_at IS NULL`
    ).bind(now, user.id, target),
    c.env.DB.prepare(
      `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, target, expires_at)
       VALUES (?, ?, 'email_verify', ?, ?, ?)`
    ).bind(newUlid(), user.id, tokenHash, target, new Date(Date.now() + 10 * 60_000).toISOString()),
  ]);
  if (emailReady) {
    const res = await sendOtpEmail(c.env, {
      to: user.email,
      recipientName: user.full_name,
      code,
      purpose: 'login',
    });
    if (!res.sent) return { sent: false, message: res.messageFa || 'ارسال کد ایمیل انجام نشد.' };
  }
  return {
    sent: true,
    devOtpHint: !emailReady && c.env.ENVIRONMENT !== 'production' ? code : undefined,
  };
}

async function consumeEmailOtp2fa(
  c: AppContext,
  user: TwoFactorUser,
  kind: 'login' | 'enable' | 'recovery',
  code: string
): Promise<boolean> {
  if (!user.email || !/^\d{6}$/.test(code)) return false;
  const otpPepper = c.env.OTP_PEPPER || c.env.SESSION_PEPPER;
  const tokenHash = await hashWithPepper(`two_factor_otp:${kind}:${user.id}:${code}`, otpPepper);
  const target = `2fa-${kind}:${user.email.trim().toLowerCase()}`;
  const row = await c.env.DB.prepare(
    `SELECT id FROM auth_tokens
     WHERE user_id = ? AND purpose = 'email_verify' AND target = ? AND token_hash = ?
       AND used_at IS NULL AND expires_at > ?`
  ).bind(user.id, target, tokenHash, nowUtcIso()).first<{ id: string }>();
  if (!row) return false;
  const upd = await c.env.DB.prepare(
    `UPDATE auth_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL`
  ).bind(nowUtcIso(), row.id).run();
  return (upd.meta?.changes ?? 0) === 1;
}

async function verifyRecoverySecondFactor(
  c: AppContext,
  row: { id: string; email: string | null; full_name: string; totp_secret_enc: string | null; totp_enabled: number; otp_2fa_enabled: number },
  code: string
): Promise<boolean> {
  if (!/^\d{6}$/.test(code)) return false;
  if (row.otp_2fa_enabled === 1) {
    const emailOk = await consumeEmailOtp2fa(c, {
      id: row.id, email: row.email, full_name: row.full_name,
      totp_enabled: row.totp_enabled, otp_2fa_enabled: row.otp_2fa_enabled,
    }, 'recovery', code);
    if (emailOk) return true;
  }
  if (row.totp_enabled === 1 && row.totp_secret_enc) {
    const encKey = c.env.TOTP_ENCRYPTION_KEY || c.env.SESSION_PEPPER;
    const secret = await decryptSecret(row.totp_secret_enc, encKey);
    return verifyTotpCode(secret, code);
  }
  return false;
}

async function recoveryCodeStatements(c: AppContext, userId: string, codes: string[]) {
  const encKey = c.env.TOTP_ENCRYPTION_KEY || c.env.SESSION_PEPPER;
  const stmts = [];
  for (const rc of codes) {
    const hash = await hashWithPepper(rc.trim().toUpperCase(), c.env.SESSION_PEPPER);
    const codeEnc = await encryptSecret(rc, encKey);
    stmts.push(c.env.DB.prepare(
      `INSERT INTO totp_recovery_codes (id, user_id, code_hash, code_enc) VALUES (?, ?, ?, ?)`
    ).bind(newUlid(), userId, hash, codeEnc));
  }
  return stmts;
}

async function twoFactorChallengeResponse(
  c: AppContext,
  user: TwoFactorUser,
  emailOtpAlreadyUsed: boolean
) {
  const methods = twoFactorMethods(user, emailOtpAlreadyUsed);
  if (!methods.totp && !methods.emailOtp) return null;
  const challengeToken = await createSignedChallenge(user.id, c.env.SESSION_PEPPER);
  return c.json({
    requires2FA: true,
    challengeToken,
    twoFactor: {
      methods,
      maskedEmail: methods.emailOtp ? maskEmailFor2fa(user.email) : null,
    },
  });
}

// Unambiguous alphabet (no 0/O/1/I) so users can type the code into the bot.
const TELEGRAM_LINK_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateTelegramLinkCode(): string {
  const maxValid =
    Math.floor(0x1_0000_0000 / TELEGRAM_LINK_CODE_ALPHABET.length) *
    TELEGRAM_LINK_CODE_ALPHABET.length;
  let out = '';
  const buf = new Uint32Array(1);
  while (out.length < 8) {
    crypto.getRandomValues(buf);
    if (buf[0] < maxValid) {
      out += TELEGRAM_LINK_CODE_ALPHABET[buf[0] % TELEGRAM_LINK_CODE_ALPHABET.length];
    }
  }
  return out;
}

export function buildAuthRoutes(): Hono<{ Bindings: Env; Variables: AppVariables }> {
  const router = new Hono<{ Bindings: Env; Variables: AppVariables }>();

  router.get('/bootstrap-status', async (c: AppContext) => {
    const owner = await c.env.DB.prepare(
      `SELECT id FROM users WHERE role = 'owner' AND deleted_at IS NULL LIMIT 1`
    ).first<{ id: string }>();

    return c.json({
      needsOwnerSetup: !owner,
    });
  });

  router.post('/bootstrap-owner', async (c: AppContext) => {
    const allowed = await checkRateLimit(c, 'bootstrap_owner', getClientIp(c), 5, 900);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تعداد تلاش بیش از حد مجاز است.' }, 429);

    const existingOwner = await c.env.DB.prepare(
      `SELECT id FROM users WHERE role = 'owner' AND deleted_at IS NULL LIMIT 1`
    ).first<{ id: string }>();

    if (existingOwner) {
      return c.json(
        { error: 'owner_already_exists', message: 'مالک پلتفرم قبلاً ثبت شده و این مسیر بسته است.' },
        409
      );
    }

    const body = await readJsonBody(c);
    if (body?.accept_policies !== true) {
      return c.json(
        { error: 'policies_required', message: 'برای ساخت حساب، تیک پذیرش شرایط استفاده و حریم خصوصی را بزنید.' },
        400
      );
    }
    const botOk = await verifyBotProtection(c, body);
    if (!botOk) {
      return c.json(
        { error: 'bot_check_failed', message: 'تأیید ضدربات ناموفق یا منقضی است؛ لطفاً دوباره تیک بررسی امنیتی را بزنید.' },
        400
      );
    }

    const fullName = String(body?.full_name ?? '').trim();
    const email = String(body?.email ?? '').trim().toLowerCase();
    const phone = String(body?.phone ?? '').trim();
    const password = String(body?.password ?? '');

    if (fullName.length < 2 || fullName.length > 80) {
      return c.json({ error: 'invalid_name', message: 'نام کامل باید بین ۲ تا ۸۰ کاراکتر باشد.' }, 400);
    }
    if (!EMAIL_RE.test(email) || email.length > 254) {
      return c.json({ error: 'invalid_email', message: 'ایمیل معتبر نیست.' }, 400);
    }
    if (!PHONE_RE.test(phone)) {
      return c.json({ error: 'invalid_phone', message: 'شماره تماس باید ۱۱ رقمی و با 09 شروع شود.' }, 400);
    }
    const ownerPwProblem = passwordProblem(password, 10);
    if (ownerPwProblem) {
      return c.json({ error: 'invalid_password', message: ownerPwProblem }, 400);
    }

    const conflict = await c.env.DB.prepare(
      `SELECT id FROM users WHERE (email = ? OR phone = ?) AND deleted_at IS NULL`
    )
      .bind(email, phone)
      .first<{ id: string }>();

    if (conflict) {
      return c.json(
        { error: 'account_conflict', message: 'این ایمیل یا شماره تماس قبلاً ثبت شده است.' },
        409
      );
    }

    const id = newUlid();
    const now = nowUtcIso();
    const passwordHash = await hashPassword(password, c.env.SESSION_PEPPER);

    try {
      await c.env.DB.prepare(
        `INSERT INTO users
          (id, email, password_hash, phone, full_name, role, email_verified_at, is_active, accepted_terms_version, accepted_terms_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'owner', ?, 1, ?, ?, ?, ?)`
      )
        .bind(id, email, passwordHash, phone, fullName, now, CURRENT_POLICY_VERSION, now, now, now)
        .run();
      await syncUserPii(c.env.DB, c.env, id, { email, phone, fullName });
    } catch {
      return c.json(
        { error: 'owner_already_exists', message: 'ثبت مالک امکان‌پذیر نشد؛ ممکن است قبلاً ثبت شده باشد.' },
        409
      );
    }

    await recordUserConsent(c, {
      userId: id,
      policyVersion: CURRENT_POLICY_VERSION,
      cookiesPreferences: body?.cookies_preferences !== false,
      consentContext: 'owner_setup',
    });

    await createUserSession(c, { id, role: 'owner' }, { totpVerified: true });
    await writeAuditLog(c, {
      actorUserId: id,
      actorRole: 'owner',
      action: 'OWNER_BOOTSTRAPPED',
      targetType: 'users',
      targetId: id,
      metadata: { emailMasked: maskEmailForLog(email), consentVersion: CURRENT_POLICY_VERSION },
    });

    return c.json(
      {
        user: {
          id,
          email,
          phone,
          full_name: fullName,
          role: 'owner',
          salon_id: null,
          totp_enabled: false,
          email_verified_at: now,
          permissions: ['*'],
        },
      },
      201
    );
  });

  router.post('/register', async (c: AppContext) => {
    const ip = getClientIp(c);
    const allowed = await checkRateLimit(c, 'register', ip, 10, 900);
    if (!allowed) {
      return c.json({ error: 'rate_limited', message: 'تعداد درخواست بیش از حد مجاز است.' }, 429);
    }

    const body = await readJsonBody(c);
    if (body?.accept_policies !== true) {
      return c.json(
        { error: 'policies_required', message: 'مطالعه و پذیرش قوانین، شرایط استفاده و سیاست کوکی‌ها پیش از ثبت‌نام الزامی است.' },
        400
      );
    }
    const botOk = await verifyBotProtection(c, body);
    if (!botOk) {
      return c.json(
        { error: 'bot_check_failed', message: 'تأیید ضدربات ناموفق یا منقضی است؛ لطفاً دوباره تیک بررسی امنیتی را بزنید.' },
        400
      );
    }

    const fullName = String(body?.full_name ?? '').trim();
    const phone = String(body?.phone ?? '').trim();
    const email = String(body?.email ?? '').trim().toLowerCase();
    const password = String(body?.password ?? '');

    if (fullName.length < 2 || fullName.length > 80) {
      return c.json({ error: 'invalid_name', message: 'نام و نام خانوادگی معتبر وارد کنید.' }, 400);
    }
    if (!PHONE_RE.test(phone)) {
      return c.json({ error: 'invalid_phone', message: 'شماره موبایل باید به صورت 09XXXXXXXXX باشد.' }, 400);
    }
    if (!EMAIL_RE.test(email) || email.length > 254) {
      return c.json({ error: 'invalid_email', message: 'ایمیل معتبر وارد کنید.' }, 400);
    }
    const regPwProblem = passwordProblem(password, 6);
    if (regPwProblem) {
      return c.json({ error: 'invalid_password', message: regPwProblem }, 400);
    }

    const existing = await c.env.DB.prepare(
      `SELECT id FROM users WHERE (email = ? OR phone = ?) AND deleted_at IS NULL`
    )
      .bind(email, phone)
      .first<{ id: string }>();

    if (existing) {
      return c.json(
        { error: 'account_exists', message: 'حسابی با این ایمیل یا شماره تماس قبلاً ثبت شده است.' },
        409
      );
    }

    const id = newUlid();
    const now = nowUtcIso();
    const passwordHash = await hashPassword(password, c.env.SESSION_PEPPER);

    await c.env.DB.prepare(
      `INSERT INTO users
        (id, email, password_hash, phone, full_name, role, is_active, accepted_terms_version, accepted_terms_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'customer', 1, ?, ?, ?, ?)`
    )
      .bind(id, email, passwordHash, phone, fullName, CURRENT_POLICY_VERSION, now, now, now)
      .run();
    await syncUserPii(c.env.DB, c.env, id, { email, phone, fullName });

    // Generate hashed email verification token (queued unless email integration is active)
    const verifyCode = generateNumericOtp(6);
    const otpPepper = c.env.OTP_PEPPER || c.env.SESSION_PEPPER;
    const tokenHash = await hashWithPepper(`email_verify:${id}:${verifyCode}`, otpPepper);
    await c.env.DB.prepare(
      `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, target, expires_at)
       VALUES (?, ?, 'email_verify', ?, ?, ?)`
    )
      .bind(newUlid(), id, tokenHash, `verify:${email}`, new Date(Date.now() + 15 * 60_000).toISOString())
      .run();

    const guestId = c.get('guestSessionId') ?? getCookie(c, guestCookieName(c)) ?? null;
    await recordUserConsent(c, {
      userId: id,
      guestSessionId: guestId,
      policyVersion: CURRENT_POLICY_VERSION,
      cookiesPreferences: body?.cookies_preferences !== false,
      consentContext: 'register',
    });
    await mergeGuestDataToUser(c, guestId, id);
    await createUserSession(c, { id, role: 'customer' });

    if (isEmailOtpReady(c.env)) {
      await sendOtpEmail(c.env, {
        to: email,
        recipientName: fullName,
        code: verifyCode,
        purpose: 'verify',
      });
    }

    await writeAuditLog(c, {
      actorUserId: id,
      actorRole: 'customer',
      action: 'USER_REGISTERED',
      targetType: 'users',
      targetId: id,
      metadata: { consentVersion: CURRENT_POLICY_VERSION },
    });

    return c.json(
      {
        user: {
          id,
          email,
          phone,
          full_name: fullName,
          role: 'customer',
          salon_id: null,
          totp_enabled: false,
          email_verified_at: null,
          permissions: [],
        },
        emailVerificationPending: true,
        devVerificationHint:
          c.env.ENVIRONMENT !== 'production' && !isEmailOtpReady(c.env) ? verifyCode : undefined,
      },
      201
    );
  });

  router.post('/login', async (c: AppContext) => {
    const ip = getClientIp(c);
    const allowed = await checkRateLimit(c, 'login', ip, 15, 900);
    if (!allowed) {
      return c.json({ error: 'rate_limited', message: 'تعداد تلاش‌های ورود بیش از حد مجاز است.' }, 429);
    }

    const body = await readJsonBody(c);
    // Consent tick is only for first-time account creation; existing
    // users sign in without re-accepting.
    const botOk = await verifyBotProtection(c, body);
    if (!botOk) {
      return c.json(
        { error: 'bot_check_failed', message: 'تأیید ضدربات ناموفق یا منقضی است؛ لطفاً دوباره تیک بررسی امنیتی را بزنید.' },
        400
      );
    }

    const email = String(body?.email ?? '').trim().toLowerCase();
    const password = String(body?.password ?? '');
    if (!email || !password || password.length > 128) {
      return c.json({ error: 'invalid_credentials', message: 'ایمیل یا رمز عبور نادرست است.' }, 401);
    }
    if (/\s/.test(password) || password.length < 6) {
      return c.json(
        { error: 'invalid_password', message: 'رمز عبور کمتر از ۶ کاراکتر یا دارای فاصله پذیرفته نمی‌شود.' },
        400
      );
    }

    const emailFp = await piiFingerprint(c.env, 'email', email).catch(() => '');
    const user = await c.env.DB.prepare(
      `SELECT id, email, phone, full_name, role, salon_id, password_hash,
              email_verified_at, totp_enabled, otp_2fa_enabled, failed_login_count, locked_until
       FROM users
       WHERE (email = ? OR email_fp = ?) AND is_active = 1 AND deleted_at IS NULL`
    )
      .bind(email, emailFp)
      .first<{
        id: string;
        email: string;
        phone: string | null;
        full_name: string;
        role: UserRole;
        salon_id: string | null;
        password_hash: string | null;
        email_verified_at: string | null;
        totp_enabled: number;
        otp_2fa_enabled: number;
        failed_login_count: number;
        locked_until: string | null;
      }>();

    // Per-account limit in addition to per-IP: distributed credential
    // stuffing against one account must slow down even across many IPs.
    const accountAllowed = await checkRateLimit(c, 'login_account', email, 20, 900);
    if (!accountAllowed) {
      return c.json({ error: 'rate_limited', message: 'تعداد تلاش‌های ورود بیش از حد مجاز است.' }, 429);
    }

    const now = nowUtcIso();
    const passwordOk = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH, c.env.SESSION_PEPPER);
    // Lock state is only revealed after the correct password is presented,
    // so the endpoint cannot be used to enumerate accounts or lock status.
    if (user && passwordOk && user.locked_until && user.locked_until > now) {
      return c.json(
        { error: 'account_locked', message: 'حساب شما به دلیل تلاش‌های ناموفق موقتاً قفل شده است.' },
        423
      );
    }
    if (!user || !passwordOk) {
      if (user) {
        // Failure count decays once a lock has expired; otherwise a single
        // typo after every lock would re-lock the account forever (DoS).
        const lockExpired = Boolean(user.locked_until && user.locked_until <= now);
        const nextFails = (lockExpired ? 0 : user.failed_login_count || 0) + 1;
        const lockUntil = nextFails >= 5 ? new Date(Date.now() + 15 * 60_000).toISOString() : null;
        await c.env.DB.prepare(
          `UPDATE users SET failed_login_count = ?, locked_until = ?, updated_at = ? WHERE id = ?`
        )
          .bind(nextFails, lockUntil, now, user.id)
          .run();
      }
      await writeAuditLog(c, {
        actorUserId: user?.id ?? null,
        actorRole: user?.role ?? 'anonymous',
        action: 'LOGIN_FAILED',
        targetType: 'users',
        targetId: user?.id ?? null,
        metadata: { emailMasked: maskEmailForLog(email) },
      });
      return c.json({ error: 'invalid_credentials', message: 'ایمیل یا رمز عبور نادرست است.' }, 401);
    }

    await c.env.DB.prepare(
      `UPDATE users
       SET failed_login_count = 0, locked_until = NULL, last_login_at = ?,
           accepted_terms_version = ?, accepted_terms_at = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(now, CURRENT_POLICY_VERSION, now, now, user.id)
      .run();
    if (passwordNeedsUpgrade(user.password_hash)) {
      const upgraded = await hashPassword(password, c.env.SESSION_PEPPER);
      await c.env.DB.prepare(`UPDATE users SET password_hash = ? WHERE id = ? AND password_hash = ?`)
        .bind(upgraded, user.id, user.password_hash).run().catch(() => undefined);
    }
    await syncUserPii(c.env.DB, c.env, user.id,
      { email: user.email, phone: user.phone, fullName: user.full_name });

    const guestId = c.get('guestSessionId') ?? getCookie(c, guestCookieName(c)) ?? null;
    await recordUserConsent(c, {
      userId: user.id,
      guestSessionId: guestId,
      policyVersion: CURRENT_POLICY_VERSION,
      cookiesPreferences: body?.cookies_preferences !== false,
      consentContext: 'login',
    });

    const challenge = await twoFactorChallengeResponse(c, user, false);
    if (challenge) return challenge;

    await mergeGuestDataToUser(c, guestId, user.id);
    await createUserSession(c, { id: user.id, role: user.role }, { totpVerified: false });
    const [permissions, salon_memberships] = await Promise.all([
      getUserPermissions(c, user.id, user.role),
      getUserSalonMemberships(c.env.DB, user.id),
    ]);

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'USER_LOGGED_IN',
      targetType: 'users',
      targetId: user.id,
      metadata: { consentVersion: CURRENT_POLICY_VERSION },
    });

    return c.json({
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        full_name: user.full_name,
        role: user.role,
        salon_id: user.salon_id,
        totp_enabled: false,
        email_verified_at: user.email_verified_at,
        permissions,
        salon_memberships,
      },
    });
  });

  router.post('/2fa/verify-login', async (c: AppContext) => {
    const allowed = await checkRateLimit(c, '2fa_login', getClientIp(c), 10, 600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تلاش بیش از حد مجاز.' }, 429);

    const body = await readJsonBody(c);
    const challengeToken = String(body?.challengeToken ?? '');
    const code = String(body?.code ?? '').trim();
    const challenge = await verifySignedChallenge(challengeToken, c.env.SESSION_PEPPER);
    if (!challenge) {
      return c.json({ error: 'invalid_challenge', message: 'نشست تأیید دو مرحله‌ای منقضی شده است.' }, 401);
    }

    const user = await c.env.DB.prepare(
      `SELECT id, email, phone, full_name, role, salon_id, email_verified_at, totp_secret_enc, totp_enabled, otp_2fa_enabled
       FROM users WHERE id = ? AND is_active = 1 AND deleted_at IS NULL`
    )
      .bind(challenge.userId)
      .first<{
        id: string;
        email: string | null;
        phone: string | null;
        full_name: string;
        role: UserRole;
        salon_id: string | null;
        email_verified_at: string | null;
        totp_secret_enc: string | null;
        totp_enabled: number;
        otp_2fa_enabled: number;
      }>();

    if (!user || (user.totp_enabled !== 1 && user.otp_2fa_enabled !== 1)) {
      return c.json({ error: 'invalid_2fa', message: 'تأیید دو مرحله‌ای فعال نیست.' }, 400);
    }

    const userAllowed = await checkRateLimit(c, '2fa_login_user', user.id, 8, 600);
    if (!userAllowed) return c.json({ error: 'rate_limited', message: 'تلاش بیش از حد مجاز.' }, 429);

    const method = String(body?.method ?? '');
    let verified = false;
    if (method === 'email_otp' && user.otp_2fa_enabled === 1) {
      verified = await consumeEmailOtp2fa(c, user, 'login', normalizeDigits(code).replace(/\s+/g, ''));
    }
    const encKey = c.env.TOTP_ENCRYPTION_KEY || c.env.SESSION_PEPPER;
    const secretBase32 = !verified && user.totp_enabled === 1 && user.totp_secret_enc
      ? await decryptSecret(user.totp_secret_enc, encKey)
      : null;
    const totpStep = secretBase32 ? await verifyTotpCodeStep(secretBase32, code) : null;
    verified = verified || totpStep !== null;
    if (verified && totpStep !== null) {
      // Burn the matched time-step: the same 6-digit code must not be
      // replayable within its ~90s validity window.
      try {
        await c.env.DB.prepare(
          `INSERT INTO used_security_challenges (challenge_id, expires_at, consumed_at) VALUES (?, ?, ?)`
        )
          .bind(`totp:${user.id}:${totpStep}`, new Date((totpStep + 2) * 30_000).toISOString(), nowUtcIso())
          .run();
      } catch {
        verified = false;
      }
    }

    if (!verified) {
      const codeHash = await hashWithPepper(code.trim().toUpperCase(), c.env.SESSION_PEPPER);
      const rec = await c.env.DB.prepare(
        `SELECT id FROM totp_recovery_codes WHERE user_id = ? AND code_hash = ? AND used_at IS NULL`
      )
        .bind(user.id, codeHash)
        .first<{ id: string }>();

      if (rec) {
        const consumed = await c.env.DB.prepare(
          `UPDATE totp_recovery_codes SET used_at = ? WHERE id = ? AND used_at IS NULL`
        )
          .bind(nowUtcIso(), rec.id)
          .run();
        verified = consumed.meta.changes === 1;
      }
    }

    if (!verified) {
      return c.json({ error: 'invalid_totp', message: 'کد دو مرحله‌ای نامعتبر است.' }, 401);
    }

    // Consume 2FA challenge single-use so it cannot be replayed
    try {
      await c.env.DB.prepare(
        `INSERT INTO used_security_challenges (challenge_id, expires_at, consumed_at) VALUES (?, ?, ?)`
      )
        .bind(`2fa:${challenge.jti}`, new Date(challenge.exp * 1000).toISOString(), nowUtcIso())
        .run();
    } catch {
      return c.json({ error: 'invalid_challenge', message: 'این نشست تأیید قبلاً استفاده شده است.' }, 401);
    }

    const guestId = c.get('guestSessionId') ?? getCookie(c, guestCookieName(c)) ?? null;
    await mergeGuestDataToUser(c, guestId, user.id);
    await createUserSession(c, { id: user.id, role: user.role }, { totpVerified: true });
    const [permissions, salon_memberships] = await Promise.all([
      getUserPermissions(c, user.id, user.role),
      getUserSalonMemberships(c.env.DB, user.id),
    ]);

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'LOGIN_2FA_VERIFIED',
      targetType: 'users',
      targetId: user.id,
    });

    return c.json({
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        full_name: user.full_name,
        role: user.role,
        salon_id: user.salon_id,
        totp_enabled: user.totp_enabled === 1,
        otp_2fa_enabled: user.otp_2fa_enabled === 1,
        email_verified_at: user.email_verified_at,
        permissions,
        salon_memberships,
      },
    });
  });

  router.post('/2fa/email-otp/request-login', async (c: AppContext) => {
    const allowed = await checkRateLimit(c, '2fa_email_req_ip', getClientIp(c), 8, 600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تلاش بیش از حد مجاز.' }, 429);
    const body = await readJsonBody(c);
    const challenge = await verifySignedChallenge(String(body?.challengeToken ?? ''), c.env.SESSION_PEPPER);
    if (!challenge) return c.json({ error: 'invalid_challenge', message: 'نشست تأیید دو مرحله‌ای منقضی شده است.' }, 401);
    const userAllowed = await checkRateLimit(c, '2fa_email_req_user', challenge.userId, 3, 600);
    if (!userAllowed) return c.json({ error: 'rate_limited', message: 'کد تازه کمی بعد قابل درخواست است.' }, 429);
    const user = await c.env.DB.prepare(
      `SELECT id, email, full_name, totp_enabled, otp_2fa_enabled FROM users WHERE id = ? AND is_active = 1 AND deleted_at IS NULL`
    ).bind(challenge.userId).first<TwoFactorUser>();
    if (!user || user.otp_2fa_enabled !== 1) {
      return c.json({ error: 'invalid_2fa', message: 'کد ایمیل برای این حساب فعال نیست.' }, 400);
    }
    const sent = await issueEmailOtp2fa(c, user, 'login');
    if (!sent.sent) return c.json({ error: 'email_send_failed', message: sent.message }, 502);
    return c.json({ ok: true, maskedEmail: maskEmailFor2fa(user.email), devOtpHint: sent.devOtpHint });
  });

  // OTP switch: turning it on is instant only when the authenticator app
  // is already enabled (the session has therefore proved the second
  // factor). Without the app, the emailed-code flow below must prove the
  // mailbox first. Turning it off is allowed only while the app remains
  // enabled, so the switch can never strip the account's only 2FA method.
  router.post('/2fa/email-otp/switch', requireAuth(), async (c: AppContext) => {
    const authUser = c.get('authUser')!;
    const allowed = await checkRateLimit(c, '2fa_email_switch', authUser.id, 10, 600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تلاش بیش از حد مجاز.' }, 429);
    const body = await readJsonBody(c);
    const enabled = body?.enabled === true;
    if (enabled) {
      if (!authUser.email || !authUser.email_verified_at) {
        return c.json({ error: 'email_not_verified', message: 'اول ایمیل حساب را تأیید کنید، بعد سوئیچ OTP را روشن کنید.' }, 400);
      }
      if (!authUser.totp_enabled) {
        return c.json({ error: 'email_code_required', message: 'برای روشن‌کردن سوئیچ OTP بدون برنامه کدساز، کد ارسال‌شده به ایمیل را وارد کنید.' }, 400);
      }
    } else if (!authUser.totp_enabled) {
      return c.json({ error: 'totp_required', message: 'کد ایمیل تنها روش ورود دو مرحله‌ای شماست؛ برای خاموش‌کردن آن از بخش غیرفعال‌کردن هر دو روش استفاده کنید.' }, 400);
    }
    const now = nowUtcIso();
    // Accounts that enabled a second factor before backup codes existed
    // (or lost the whole set) get a fresh set here instead of an empty,
    // unusable backup-code section.
    let recoveryCodes: string[] | undefined;
    const stmts = [
      c.env.DB.prepare(`UPDATE users SET otp_2fa_enabled = ?, updated_at = ? WHERE id = ?`)
        .bind(enabled ? 1 : 0, now, authUser.id),
    ];
    if (enabled) {
      const existing = await c.env.DB.prepare(
        `SELECT COUNT(*) AS n FROM totp_recovery_codes WHERE user_id = ?`
      ).bind(authUser.id).first<{ n: number }>();
      if (!existing || existing.n === 0) {
        recoveryCodes = generateRecoveryCodes(8);
        stmts.push(...await recoveryCodeStatements(c, authUser.id, recoveryCodes));
      }
    }
    await c.env.DB.batch(stmts);
    await writeAuditLog(c, {
      actorUserId: authUser.id, actorRole: authUser.role,
      action: enabled ? '2FA_EMAIL_OTP_SWITCH_ON' : '2FA_EMAIL_OTP_SWITCH_OFF',
      targetType: 'users', targetId: authUser.id,
    });
    return c.json({ ok: true, otp_2fa_enabled: enabled, recoveryCodes });
  });

  router.post('/2fa/email-otp/request-enable', requireAuth(), async (c: AppContext) => {
    const authUser = c.get('authUser')!;
    const allowed = await checkRateLimit(c, '2fa_email_enable_req', authUser.id, 3, 600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'کد تازه کمی بعد قابل درخواست است.' }, 429);
    if (!authUser.email || !authUser.email_verified_at) {
      return c.json({ error: 'email_not_verified', message: 'اول ایمیل حساب را تأیید کنید، بعد کد ایمیل را فعال کنید.' }, 400);
    }
    const sent = await issueEmailOtp2fa(c, {
      id: authUser.id, email: authUser.email, full_name: authUser.full_name,
      totp_enabled: authUser.totp_enabled ? 1 : 0, otp_2fa_enabled: authUser.otp_2fa_enabled ? 1 : 0,
    }, 'enable');
    if (!sent.sent) return c.json({ error: 'email_send_failed', message: sent.message }, 502);
    return c.json({ ok: true, maskedEmail: maskEmailFor2fa(authUser.email), devOtpHint: sent.devOtpHint });
  });

  router.post('/2fa/email-otp/enable', requireAuth(), async (c: AppContext) => {
    const authUser = c.get('authUser')!;
    const allowed = await checkRateLimit(c, '2fa_email_enable', authUser.id, 8, 600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تلاش بیش از حد مجاز.' }, 429);
    const body = await readJsonBody(c);
    const code = normalizeDigits(String(body?.code ?? '')).replace(/\s+/g, '');
    const ok = await consumeEmailOtp2fa(c, {
      id: authUser.id, email: authUser.email, full_name: authUser.full_name,
      totp_enabled: authUser.totp_enabled ? 1 : 0, otp_2fa_enabled: 0,
    }, 'enable', code);
    if (!ok) return c.json({ error: 'invalid_code', message: 'کد ایمیل نادرست یا منقضی شده است.' }, 400);
    const now = nowUtcIso();
    // Email-code-only accounts need backup codes too; previously only the
    // authenticator flow issued them, leaving this section empty.
    let recoveryCodes: string[] | undefined;
    const stmts = [
      c.env.DB.prepare(`UPDATE users SET otp_2fa_enabled = 1, updated_at = ? WHERE id = ?`).bind(now, authUser.id),
      c.env.DB.prepare(`UPDATE sessions SET totp_verified = 1 WHERE id = ?`).bind(authUser.session_id),
    ];
    const existing = await c.env.DB.prepare(
      `SELECT COUNT(*) AS n FROM totp_recovery_codes WHERE user_id = ?`
    ).bind(authUser.id).first<{ n: number }>();
    if (!existing || existing.n === 0) {
      recoveryCodes = generateRecoveryCodes(8);
      stmts.push(...await recoveryCodeStatements(c, authUser.id, recoveryCodes));
    }
    await c.env.DB.batch(stmts);
    await writeAuditLog(c, { actorUserId: authUser.id, actorRole: authUser.role, action: '2FA_EMAIL_OTP_ENABLED', targetType: 'users', targetId: authUser.id });
    return c.json({ ok: true, recoveryCodes });
  });

  router.post('/2fa/setup', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const allowed = await checkRateLimit(c, '2fa_setup', user.id, 10, 900);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تلاش بیش از حد مجاز.' }, 429);

    // Overwriting the secret of an already-enabled 2FA would let a stolen
    // session silently replace the second factor. Rotation must go through
    // disable (password + current code) first.
    if (user.totp_enabled) {
      return c.json(
        { error: '2fa_already_enabled', message: 'ورود دو مرحله‌ای فعال است؛ برای تغییر آن ابتدا با رمز عبور و کد فعلی غیرفعالش کنید.' },
        409
      );
    }

    const secret = generateTotpSecretBase32();
    const encKey = c.env.TOTP_ENCRYPTION_KEY || c.env.SESSION_PEPPER;
    const encSecret = await encryptSecret(secret, encKey);

    await c.env.DB.prepare(
      `UPDATE users SET totp_secret_enc = ?, updated_at = ? WHERE id = ?`
    )
      .bind(encSecret, nowUtcIso(), user.id)
      .run();

    const issuer = encodeURIComponent('ArayeshgahYar');
    const account = encodeURIComponent(user.email || user.phone || user.id);
    const otpauthUrl = `otpauth://totp/${issuer}:${account}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;

    return c.json({ secret, otpauthUrl });
  });

  router.post('/2fa/enable', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const allowed = await checkRateLimit(c, '2fa_enable', user.id, 8, 600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تلاش بیش از حد مجاز.' }, 429);

    const body = await readJsonBody(c);
    const code = normalizeDigits(String(body?.code ?? '')).replace(/\s+/g, '');

    const row = await c.env.DB.prepare(
      `SELECT totp_secret_enc, email, email_verified_at, otp_2fa_enabled FROM users WHERE id = ?`
    )
      .bind(user.id)
      .first<{ totp_secret_enc: string | null; email: string | null; email_verified_at: string | null; otp_2fa_enabled: number }>();

    if (!row?.totp_secret_enc) {
      return c.json({ error: 'no_totp_setup', message: 'ابتدا راه‌اندازی کد دو مرحله‌ای را شروع کنید.' }, 400);
    }

    const encKey = c.env.TOTP_ENCRYPTION_KEY || c.env.SESSION_PEPPER;
    const secret = await decryptSecret(row.totp_secret_enc, encKey);
    const ok = await verifyTotpCode(secret, code);
    if (!ok) {
      return c.json({ error: 'invalid_totp', message: 'کد شش‌رقمی صحیح نیست.' }, 400);
    }

    const recoveryCodes = generateRecoveryCodes(8);
    const now = nowUtcIso();
    // The OTP switch turns itself on together with the authenticator app,
    // provided the mailbox is already verified. An unverified mailbox is
    // never silently promoted to a second factor.
    const emailOtpAutoEnabled = Boolean(row.email && row.email_verified_at);
    const stmts = [
      c.env.DB.prepare(`UPDATE users SET totp_enabled = 1, otp_2fa_enabled = ?, updated_at = ? WHERE id = ?`)
        .bind(emailOtpAutoEnabled ? 1 : row.otp_2fa_enabled, now, user.id),
      c.env.DB.prepare(`UPDATE sessions SET totp_verified = 1 WHERE id = ?`).bind(user.session_id),
      c.env.DB.prepare(`UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL`).bind(now, user.id, user.session_id),
      c.env.DB.prepare(`DELETE FROM totp_recovery_codes WHERE user_id = ?`).bind(user.id),
    ];

    for (const rc of recoveryCodes) {
      const hash = await hashWithPepper(rc.trim().toUpperCase(), c.env.SESSION_PEPPER);
      const codeEnc = await encryptSecret(rc, encKey);
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO totp_recovery_codes (id, user_id, code_hash, code_enc) VALUES (?, ?, ?, ?)`
        ).bind(newUlid(), user.id, hash, codeEnc)
      );
    }
    await c.env.DB.batch(stmts);

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: '2FA_ENABLED',
      targetType: 'users',
      targetId: user.id,
    });

    return c.json({ ok: true, recoveryCodes, emailOtpEnabled: emailOtpAutoEnabled || row.otp_2fa_enabled === 1, emailOtpAutoEnabled });
  });

  // Email code used only to view/regenerate backup codes. It is a
  // separate kind from the login code so requesting it here can never
  // disturb (or be replayed as) a sign-in challenge.
  router.post('/2fa/recovery-codes/request-code', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const allowed = await checkRateLimit(c, '2fa_recovery_req', user.id, 3, 600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'کد تازه کمی بعد قابل درخواست است.' }, 429);
    if (!user.otp_2fa_enabled || !user.email) {
      return c.json({ error: 'email_otp_not_enabled', message: 'کد تأیید ایمیل برای این حساب فعال نیست؛ کد برنامه کدساز را وارد کنید.' }, 400);
    }
    const sent = await issueEmailOtp2fa(c, {
      id: user.id, email: user.email, full_name: user.full_name,
      totp_enabled: user.totp_enabled ? 1 : 0, otp_2fa_enabled: 1,
    }, 'recovery');
    if (!sent.sent) return c.json({ error: 'email_send_failed', message: sent.message }, 502);
    return c.json({ ok: true, maskedEmail: maskEmailFor2fa(user.email), devOtpHint: sent.devOtpHint });
  });

  // View backup codes with used/unused state. Codes are stored
  // AES-256-GCM encrypted beside their hash; showing them requires
  // reauthentication (password, or a current second-factor code for
  // passwordless Google accounts), and verification uses only the hash.
  router.post('/2fa/recovery-codes/view', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const allowed = await checkRateLimit(c, '2fa_recovery_view', user.id, 8, 600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تلاش بیش از حد مجاز.' }, 429);
    const body = await readJsonBody(c);
    const password = String(body?.password ?? '');
    const code = normalizeDigits(String(body?.code ?? '')).replace(/\s+/g, '');
    const row = await c.env.DB.prepare(
      `SELECT password_hash, totp_secret_enc, totp_enabled, otp_2fa_enabled, email, full_name FROM users WHERE id = ?`
    ).bind(user.id).first<{ password_hash: string | null; totp_secret_enc: string | null; totp_enabled: number; otp_2fa_enabled: number; email: string | null; full_name: string }>();
    if (!row) return c.json({ error: 'not_found', message: 'حساب یافت نشد.' }, 404);
    if (row.password_hash) {
      if (!(await verifyPassword(password, row.password_hash, c.env.SESSION_PEPPER))) {
        return c.json({ error: 'invalid_password', message: 'رمز عبور فعلی نادرست است.' }, 401);
      }
    } else if (!(await verifyRecoverySecondFactor(c, { id: user.id, ...row }, code))) {
      return c.json({ error: 'invalid_code', message: 'کد فعلی برنامه کدساز یا کد تأیید ایمیل را وارد کنید.' }, 401);
    }
    const encKey = c.env.TOTP_ENCRYPTION_KEY || c.env.SESSION_PEPPER;
    const rows = await c.env.DB.prepare(
      `SELECT code_enc, used_at FROM totp_recovery_codes WHERE user_id = ? ORDER BY created_at, id`
    ).bind(user.id).all<{ code_enc: string | null; used_at: string | null }>();
    const codes = [];
    for (const r of rows.results || []) {
      let plain: string | null = null;
      if (r.code_enc) {
        try { plain = await decryptSecret(r.code_enc, encKey); } catch { plain = null; }
      }
      codes.push({ code: plain, used: Boolean(r.used_at) });
    }
    await writeAuditLog(c, {
      actorUserId: user.id, actorRole: user.role,
      action: '2FA_RECOVERY_VIEWED', targetType: 'users', targetId: user.id,
    });
    return c.json({ ok: true, codes });
  });

  // Regenerate a fresh set of backup codes automatically. Requires a
  // current second-factor code, plus the password when the account has
  // one (passwordless Google accounts prove the second factor only).
  router.post('/2fa/recovery-codes/regenerate', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const allowed = await checkRateLimit(c, '2fa_recovery_regen', user.id, 5, 900);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تلاش بیش از حد مجاز.' }, 429);
    const body = await readJsonBody(c);
    const password = String(body?.password ?? '');
    const code = normalizeDigits(String(body?.code ?? '')).replace(/\s+/g, '');
    const row = await c.env.DB.prepare(
      `SELECT password_hash, totp_secret_enc, totp_enabled, otp_2fa_enabled, email, full_name FROM users WHERE id = ?`
    ).bind(user.id).first<{ password_hash: string | null; totp_secret_enc: string | null; totp_enabled: number; otp_2fa_enabled: number; email: string | null; full_name: string }>();
    if (!row) return c.json({ error: 'not_found', message: 'حساب یافت نشد.' }, 404);
    if (row.password_hash && !(await verifyPassword(password, row.password_hash, c.env.SESSION_PEPPER))) {
      return c.json({ error: 'invalid_password', message: 'رمز عبور فعلی نادرست است.' }, 401);
    }
    if (row.totp_enabled !== 1 && row.otp_2fa_enabled !== 1) {
      return c.json({ error: '2fa_not_enabled', message: 'ورود دو مرحله‌ای فعال نیست.' }, 400);
    }
    if (!(await verifyRecoverySecondFactor(c, { id: user.id, ...row }, code))) {
      return c.json({ error: 'invalid_code', message: 'کد فعلی برنامه کدساز یا کد تأیید ایمیل را وارد کنید؛ برای کد ایمیل اول دکمه ارسال کد را بزنید.' }, 401);
    }
    const recoveryCodes = generateRecoveryCodes(8);
    const stmts = [c.env.DB.prepare(`DELETE FROM totp_recovery_codes WHERE user_id = ?`).bind(user.id)];
    stmts.push(...await recoveryCodeStatements(c, user.id, recoveryCodes));
    await c.env.DB.batch(stmts);
    await writeAuditLog(c, {
      actorUserId: user.id, actorRole: user.role,
      action: '2FA_RECOVERY_REGENERATED', targetType: 'users', targetId: user.id,
    });
    return c.json({ ok: true, codes: recoveryCodes.map((fresh) => ({ code: fresh, used: false })) });
  });

  router.post('/2fa/disable', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const allowed = await checkRateLimit(c, '2fa_disable', user.id, 5, 900);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تلاش بیش از حد مجاز.' }, 429);

    const body = await readJsonBody(c);
    const password = String(body?.password ?? '');
    const code = normalizeDigits(String(body?.code ?? '')).replace(/\s+/g, '').toUpperCase();
    const row = await c.env.DB.prepare(
      `SELECT password_hash, totp_secret_enc, totp_enabled, otp_2fa_enabled, email, full_name FROM users WHERE id = ?`
    )
      .bind(user.id)
      .first<{ password_hash: string | null; totp_secret_enc: string | null; totp_enabled: number; otp_2fa_enabled: number; email: string | null; full_name: string }>();

    if (!row?.password_hash || !(await verifyPassword(password, row.password_hash, c.env.SESSION_PEPPER))) {
      return c.json({ error: 'invalid_password', message: 'رمز عبور فعلی نادرست است.' }, 401);
    }

    // Disabling the second factor requires proving it: password alone is
    // not enough (a phished password + stolen session must not strip 2FA).
    if (row.totp_enabled === 1 || row.otp_2fa_enabled === 1) {
      let codeOk = false;
      if (row.otp_2fa_enabled === 1 && /^\d{6}$/.test(code)) {
        codeOk = await consumeEmailOtp2fa(c, {
          id: user.id, email: row.email, full_name: row.full_name,
          totp_enabled: row.totp_enabled, otp_2fa_enabled: row.otp_2fa_enabled,
        }, 'login', code);
      }
      if (row.totp_secret_enc && /^\d{6}$/.test(code)) {
        const encKey = c.env.TOTP_ENCRYPTION_KEY || c.env.SESSION_PEPPER;
        const secret = await decryptSecret(row.totp_secret_enc, encKey);
        codeOk = await verifyTotpCode(secret, code);
      }
      if (!codeOk && code) {
        const codeHash = await hashWithPepper(code, c.env.SESSION_PEPPER);
        const rec = await c.env.DB.prepare(
          `SELECT id FROM totp_recovery_codes WHERE user_id = ? AND code_hash = ? AND used_at IS NULL`
        )
          .bind(user.id, codeHash)
          .first<{ id: string }>();
        if (rec) {
          const consumed = await c.env.DB.prepare(
            `UPDATE totp_recovery_codes SET used_at = ? WHERE id = ? AND used_at IS NULL`
          )
            .bind(nowUtcIso(), rec.id)
            .run();
          codeOk = consumed.meta.changes === 1;
        }
      }
      if (!codeOk) {
        return c.json(
          { error: 'invalid_totp', message: 'برای غیرفعال‌کردن ورود دو مرحله‌ای، کد فعلی برنامه کدساز یا یکی از کدهای بازیابی را وارد کنید.' },
          401
        );
      }
    }

    const now = nowUtcIso();
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE users SET totp_enabled = 0, totp_secret_enc = NULL, otp_2fa_enabled = 0, updated_at = ? WHERE id = ?`
      ).bind(now, user.id),
      c.env.DB.prepare(`UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL`).bind(now, user.id, user.session_id),
      c.env.DB.prepare(`DELETE FROM totp_recovery_codes WHERE user_id = ?`).bind(user.id),
    ]);

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: '2FA_DISABLED',
      targetType: 'users',
      targetId: user.id,
    });

    return c.json({ ok: true });
  });

  router.post('/email-otp/request', async (c: AppContext) => {
    const ip = getClientIp(c);
    const ipAllowed = await checkRateLimit(c, 'email_otp_req_ip', ip, 8, 600);
    if (!ipAllowed) {
      return c.json({ error: 'rate_limited', message: 'تعداد درخواست‌های کد یکبار مصرف بیش از حد مجاز است.' }, 429);
    }

    const body = await readJsonBody(c);
    const botOk = await verifyBotProtection(c, body);
    if (!botOk) {
      return c.json(
        { error: 'bot_check_failed', message: 'تأیید ضدربات ناموفق یا منقضی است؛ لطفاً دوباره تیک بررسی امنیتی را بزنید.' },
        400
      );
    }

    const email = String(body?.email ?? '').trim().toLowerCase();
    if (!EMAIL_RE.test(email) || email.length > 254) {
      return c.json({ error: 'invalid_email', message: 'لطفاً یک آدرس ایمیل معتبر وارد کنید.' }, 400);
    }

    const emailAllowed = await checkRateLimit(c, 'email_otp_req_addr', email, 3, 600);
    if (!emailAllowed) {
      return c.json({ error: 'rate_limited', message: 'کد یکبار مصرف به‌تازگی ارسال شده است؛ کمی بعد دوباره تلاش کنید.' }, 429);
    }

    const emailReady = isEmailOtpReady(c.env);
    if (!emailReady && c.env.ENVIRONMENT === 'production') {
      return c.json(
        {
          error: 'email_unconfigured',
          message: 'سرویس ارسال ایمیل هنوز در سرور فعال نشده است؛ لطفاً با رمز عبور وارد شوید.',
        },
        503
      );
    }

    const user = await c.env.DB.prepare(
      `SELECT id, email, full_name, role, locked_until
       FROM users
       WHERE email = ? AND is_active = 1 AND deleted_at IS NULL`
    )
      .bind(email)
      .first<{
        id: string;
        email: string;
        full_name: string;
        role: UserRole;
        locked_until: string | null;
      }>();

    if (!user) {
      return c.json(
        { error: 'account_not_found', message: 'حسابی با این ایمیل ثبت نشده است. لطفاً ابتدا ثبت‌نام کنید.' },
        404
      );
    }

    const now = nowUtcIso();
    if (user.locked_until && user.locked_until > now) {
      return c.json(
        { error: 'account_locked', message: 'حساب شما به دلیل تلاش‌های ناموفق موقتاً قفل شده است.' },
        423
      );
    }

    const code = generateNumericOtp(6);
    const otpPepper = c.env.OTP_PEPPER || c.env.SESSION_PEPPER;
    const tokenHash = await hashWithPepper(`email_login_otp:${user.id}:${code}`, otpPepper);

    const loginTarget = `login:${email}`;
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE auth_tokens SET used_at = ?
         WHERE user_id = ? AND purpose = 'email_verify' AND target = ? AND used_at IS NULL`
      ).bind(now, user.id, loginTarget),
      c.env.DB.prepare(
        `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, target, expires_at)
         VALUES (?, ?, 'email_verify', ?, ?, ?)`
      ).bind(newUlid(), user.id, tokenHash, loginTarget, new Date(Date.now() + 10 * 60_000).toISOString()),
    ]);

    if (emailReady) {
      const sendRes = await sendOtpEmail(c.env, {
        to: email,
        recipientName: user.full_name,
        code,
        purpose: 'login',
      });
      if (!sendRes.sent) {
        return c.json(
          {
            error: 'email_send_failed',
            message: sendRes.messageFa || 'ارسال ایمیل انجام نشد. لطفاً با رمز عبور وارد شوید.',
          },
          502
        );
      }
    }

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'EMAIL_OTP_REQUESTED',
      targetType: 'users',
      targetId: user.id,
      metadata: { emailMasked: maskEmailForLog(email) },
    });

    return c.json({
      ok: true,
      message: emailReady
        ? 'کد یکبار مصرف ۶ رقمی به ایمیل شما ارسال شد.'
        : 'کد یکبار مصرف در محیط آزمایشی صادر شد.',
      devOtpHint: !emailReady && c.env.ENVIRONMENT !== 'production' ? code : undefined,
    });
  });

  router.post('/email-otp/verify', async (c: AppContext) => {
    const ip = getClientIp(c);
    const ipAllowed = await checkRateLimit(c, 'email_otp_verify_ip', ip, 12, 600);
    if (!ipAllowed) {
      return c.json({ error: 'rate_limited', message: 'تعداد تلاش‌های تأیید بیش از حد مجاز است.' }, 429);
    }

    const body = await readJsonBody(c);

    const email = String(body?.email ?? '').trim().toLowerCase();
    const code = normalizeDigits(String(body?.code ?? '')).replace(/\s+/g, '');
    if (!EMAIL_RE.test(email) || !/^\d{6}$/.test(code)) {
      return c.json({ error: 'invalid_code', message: 'ایمیل یا کد ۶ رقمی معتبر نیست.' }, 400);
    }

    const addrAllowed = await checkRateLimit(c, 'email_otp_verify_addr', email, 6, 600);
    if (!addrAllowed) {
      return c.json({ error: 'rate_limited', message: 'تعداد تلاش‌های اشتباه بیش از حد مجاز است؛ کمی بعد دوباره کد بگیرید.' }, 429);
    }

    const user = await c.env.DB.prepare(
      `SELECT id, email, phone, full_name, role, salon_id, email_verified_at,
              totp_enabled, otp_2fa_enabled, failed_login_count, locked_until
       FROM users
       WHERE email = ? AND is_active = 1 AND deleted_at IS NULL`
    )
      .bind(email)
      .first<{
        id: string;
        email: string;
        phone: string | null;
        full_name: string;
        role: UserRole;
        salon_id: string | null;
        email_verified_at: string | null;
        totp_enabled: number;
        otp_2fa_enabled: number;
        failed_login_count: number;
        locked_until: string | null;
      }>();

    if (!user) {
      return c.json({ error: 'invalid_or_expired', message: 'کد یکبار مصرف نادرست یا منقضی شده است.' }, 401);
    }

    const now = nowUtcIso();
    if (user.locked_until && user.locked_until > now) {
      return c.json(
        { error: 'account_locked', message: 'حساب شما به دلیل تلاش‌های ناموفق موقتاً قفل شده است.' },
        423
      );
    }

    const otpPepper = c.env.OTP_PEPPER || c.env.SESSION_PEPPER;
    const tokenHash = await hashWithPepper(`email_login_otp:${user.id}:${code}`, otpPepper);

    const loginTarget = `login:${email}`;
    const tokenRow = await c.env.DB.prepare(
      `SELECT id FROM auth_tokens
       WHERE user_id = ? AND purpose = 'email_verify' AND (target = ? OR target = ?) AND token_hash = ? AND used_at IS NULL AND expires_at > ?`
    )
      .bind(user.id, loginTarget, email, tokenHash, now)
      .first<{ id: string }>();

    let consumed = false;
    if (tokenRow) {
      const upd = await c.env.DB.prepare(
        `UPDATE auth_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL`
      )
        .bind(now, tokenRow.id)
        .run();
      consumed = (upd.meta?.changes ?? 0) === 1;
    }

    if (!consumed) {
      const nextFails = (user.failed_login_count || 0) + 1;
      const lockUntil = nextFails >= 5 ? new Date(Date.now() + 15 * 60_000).toISOString() : null;
      await c.env.DB.prepare(
        `UPDATE users SET failed_login_count = ?, locked_until = ?, updated_at = ? WHERE id = ?`
      )
        .bind(nextFails, lockUntil, now, user.id)
        .run();

      await writeAuditLog(c, {
        actorUserId: user.id,
        actorRole: user.role,
        action: 'LOGIN_OTP_FAILED',
        targetType: 'users',
        targetId: user.id,
        metadata: { emailMasked: maskEmailForLog(email) },
      });
      return c.json({ error: 'invalid_or_expired', message: 'کد یکبار مصرف نادرست یا منقضی شده است.' }, 401);
    }

    const verifiedAt = user.email_verified_at || now;
    await c.env.DB.prepare(
      `UPDATE users
       SET failed_login_count = 0, locked_until = NULL, last_login_at = ?,
           email_verified_at = COALESCE(email_verified_at, ?),
           accepted_terms_version = ?, accepted_terms_at = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(now, verifiedAt, CURRENT_POLICY_VERSION, now, now, user.id)
      .run();

    const guestId = c.get('guestSessionId') ?? getCookie(c, guestCookieName(c)) ?? null;
    await recordUserConsent(c, {
      userId: user.id,
      guestSessionId: guestId,
      policyVersion: CURRENT_POLICY_VERSION,
      cookiesPreferences: body?.cookies_preferences !== false,
      consentContext: 'login',
    });

    const challenge = await twoFactorChallengeResponse(c, user, true);
    if (challenge) return challenge;

    await mergeGuestDataToUser(c, guestId, user.id);
    await createUserSession(c, { id: user.id, role: user.role }, { totpVerified: user.otp_2fa_enabled === 1 });
    const [permissions, salon_memberships] = await Promise.all([
      getUserPermissions(c, user.id, user.role),
      getUserSalonMemberships(c.env.DB, user.id),
    ]);

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'USER_LOGGED_IN_EMAIL_OTP',
      targetType: 'users',
      targetId: user.id,
      metadata: { emailMasked: maskEmailForLog(email) },
    });

    return c.json({
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        full_name: user.full_name,
        role: user.role,
        salon_id: user.salon_id,
        totp_enabled: false,
        email_verified_at: verifiedAt,
        permissions,
        salon_memberships,
      },
    });
  });

  router.post('/email/send-code', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    if (!user.email) return c.json({ error: 'no_email', message: 'ایمیلی ثبت نشده است.' }, 400);
    const allowed = await checkRateLimit(c, 'email_otp', user.id, 3, 600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'لطفاً چند دقیقه بعد مجدداً تلاش کنید.' }, 429);

    const emailReady = isEmailOtpReady(c.env);
    if (!emailReady && c.env.ENVIRONMENT === 'production') {
      return c.json(
        {
          ok: false,
          emailSent: false,
          emailIntegrationEnabled: false,
          emailError: 'سرویس ارسال ایمیل هنوز در تنظیمات سرور فعال نشده است.',
        },
        503
      );
    }

    const userEmail = user.email.trim().toLowerCase();
    const verifyTarget = `verify:${userEmail}`;
    const now = nowUtcIso();
    const code = generateNumericOtp(6);
    const otpPepper = c.env.OTP_PEPPER || c.env.SESSION_PEPPER;
    const tokenHash = await hashWithPepper(`email_verify:${user.id}:${code}`, otpPepper);

    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE auth_tokens SET used_at = ?
         WHERE user_id = ? AND purpose = 'email_verify' AND (target = ? OR target = ?) AND used_at IS NULL`
      ).bind(now, user.id, verifyTarget, userEmail),
      c.env.DB.prepare(
        `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, target, expires_at)
         VALUES (?, ?, 'email_verify', ?, ?, ?)`
      ).bind(newUlid(), user.id, tokenHash, verifyTarget, new Date(Date.now() + 15 * 60_000).toISOString()),
    ]);

    if (emailReady) {
      const res = await sendOtpEmail(c.env, {
        to: userEmail,
        recipientName: user.full_name,
        code,
        purpose: 'verify',
      });
      if (!res.sent) {
        return c.json(
          {
            ok: false,
            error: 'email_send_failed',
            message: res.messageFa || 'ارسال ایمیل تأیید با خطا مواجه شد.',
            emailSent: false,
            emailIntegrationEnabled: true,
            emailError: res.messageFa,
          },
          502
        );
      }
    }

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'EMAIL_VERIFY_CODE_REQUESTED',
      targetType: 'users',
      targetId: user.id,
      metadata: { emailMasked: maskEmailForLog(userEmail) },
    });

    return c.json({
      ok: true,
      emailSent: emailReady,
      emailIntegrationEnabled: emailReady,
      devVerificationHint: !emailReady && c.env.ENVIRONMENT !== 'production' ? code : undefined,
    });
  });

  router.post('/email/verify', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    if (!user.email) {
      return c.json({ error: 'no_email', message: 'ایمیلی برای این حساب ثبت نشده است.' }, 400);
    }
    const allowed = await checkRateLimit(c, 'email_verify', user.id, 5, 600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تعداد تلاش بیش از حد مجاز است.' }, 429);

    const body = await readJsonBody(c);
    const code = normalizeDigits(String(body?.code ?? '')).replace(/\s+/g, '');
    if (!/^\d{6}$/.test(code)) {
      return c.json({ error: 'invalid_code', message: 'کد تأیید ۶ رقمی وارد کنید.' }, 400);
    }

    const userEmail = user.email.trim().toLowerCase();
    const verifyTarget = `verify:${userEmail}`;
    const otpPepper = c.env.OTP_PEPPER || c.env.SESSION_PEPPER;
    const tokenHash = await hashWithPepper(`email_verify:${user.id}:${code}`, otpPepper);
    const now = nowUtcIso();

    const row = await c.env.DB.prepare(
      `SELECT id FROM auth_tokens
       WHERE user_id = ? AND purpose = 'email_verify' AND (target = ? OR target = ?) AND token_hash = ? AND used_at IS NULL AND expires_at > ?`
    )
      .bind(user.id, verifyTarget, userEmail, tokenHash, now)
      .first<{ id: string }>();

    let consumed = false;
    if (row) {
      const upd = await c.env.DB.prepare(
        `UPDATE auth_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL`
      )
        .bind(now, row.id)
        .run();
      consumed = (upd.meta?.changes ?? 0) === 1;
    }

    if (!consumed) {
      return c.json({ error: 'invalid_or_expired', message: 'کد واردشده نامعتبر یا منقضی شده است.' }, 400);
    }

    await c.env.DB.prepare(
      `UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ?`
    )
      .bind(now, now, user.id)
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'EMAIL_VERIFIED',
      targetType: 'users',
      targetId: user.id,
      metadata: { emailMasked: maskEmailForLog(userEmail) },
    });

    return c.json({ ok: true, email_verified_at: now });
  });

  router.post('/password/forgot', async (c: AppContext) => {
    const ip = getClientIp(c);
    const ipAllowed = await checkRateLimit(c, 'pw_forgot_ip', ip, 8, 600);
    if (!ipAllowed) {
      return c.json({ error: 'rate_limited', message: 'تعداد درخواست‌های بازیابی رمز بیش از حد مجاز است.' }, 429);
    }

    const body = await readJsonBody(c);
    const botOk = await verifyBotProtection(c, body);
    if (!botOk) {
      return c.json(
        { error: 'bot_check_failed', message: 'تأیید ضدربات ناموفق یا منقضی است؛ لطفاً دوباره تیک بررسی امنیتی را بزنید.' },
        400
      );
    }

    const email = String(body?.email ?? '').trim().toLowerCase();
    if (!EMAIL_RE.test(email) || email.length > 254) {
      return c.json({ error: 'invalid_email', message: 'لطفاً یک نشانی ایمیل معتبر وارد کنید.' }, 400);
    }

    const emailAllowed = await checkRateLimit(c, 'pw_forgot_addr', email, 3, 600);
    if (!emailAllowed) {
      return c.json({ error: 'rate_limited', message: 'کد بازیابی به‌تازگی ارسال شده است؛ دقایقی بعد دوباره تلاش کنید.' }, 429);
    }

    const emailReady = isEmailOtpReady(c.env);
    if (!emailReady && c.env.ENVIRONMENT === 'production') {
      return c.json(
        {
          error: 'email_unconfigured',
          message: 'سرویس ارسال ایمیل هنوز در سرور فعال نشده است؛ لطفاً با پشتیبانی تماس بگیرید.',
        },
        503
      );
    }

    const user = await c.env.DB.prepare(
      `SELECT id, email, full_name, role, locked_until
       FROM users
       WHERE email = ? AND is_active = 1 AND deleted_at IS NULL`
    )
      .bind(email)
      .first<{
        id: string;
        email: string;
        full_name: string;
        role: UserRole;
        locked_until: string | null;
      }>();

    const genericMsg = 'اگر حسابی با این نشانی ایمیل ثبت شده باشد، کد ۶ رقمی بازیابی ارسال شد.';
    if (!user) {
      return c.json({ ok: true, message: genericMsg });
    }

    const now = nowUtcIso();
    if (user.locked_until && user.locked_until > now) {
      return c.json(
        { error: 'account_locked', message: 'حساب شما به دلیل تلاش‌های ناموفق موقتاً قفل شده است.' },
        423
      );
    }

    const code = generateNumericOtp(6);
    const otpPepper = c.env.OTP_PEPPER || c.env.SESSION_PEPPER;
    const tokenHash = await hashWithPepper(`password_reset:${user.id}:${code}`, otpPepper);

    const resetTarget = `reset:${email}`;
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE auth_tokens SET used_at = ?
         WHERE user_id = ? AND purpose = 'password_reset' AND (target = ? OR target = ?) AND used_at IS NULL`
      ).bind(now, user.id, resetTarget, email),
      c.env.DB.prepare(
        `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, target, expires_at)
         VALUES (?, ?, 'password_reset', ?, ?, ?)`
      ).bind(newUlid(), user.id, tokenHash, resetTarget, new Date(Date.now() + 10 * 60_000).toISOString()),
    ]);

    if (emailReady) {
      const sendRes = await sendOtpEmail(c.env, {
        to: email,
        recipientName: user.full_name,
        code,
        purpose: 'reset',
      });
      if (!sendRes.sent) {
        return c.json(
          {
            error: 'email_send_failed',
            message: sendRes.messageFa || 'ارسال ایمیل بازیابی با خطا مواجه شد.',
          },
          502
        );
      }
    }

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'PASSWORD_RESET_REQUESTED',
      targetType: 'users',
      targetId: user.id,
      metadata: { emailMasked: maskEmailForLog(email) },
    });

    return c.json({
      ok: true,
      message: genericMsg,
      devResetHint: !emailReady && c.env.ENVIRONMENT !== 'production' ? code : undefined,
    });
  });

  router.post('/password/reset', async (c: AppContext) => {
    const ip = getClientIp(c);
    const ipAllowed = await checkRateLimit(c, 'pw_reset_ip', ip, 10, 600);
    if (!ipAllowed) {
      return c.json({ error: 'rate_limited', message: 'تعداد تلاش‌های بازیابی بیش از حد مجاز است.' }, 429);
    }

    const body = await readJsonBody(c);
    const email = String(body?.email ?? '').trim().toLowerCase();
    const code = normalizeDigits(String(body?.code ?? '')).replace(/\s+/g, '');
    const newPassword = String(body?.new_password ?? '');

    if (!EMAIL_RE.test(email) || !/^\d{6}$/.test(code)) {
      return c.json({ error: 'invalid_code', message: 'ایمیل یا کد ۶ رقمی معتبر نیست.' }, 400);
    }

    const addrAllowed = await checkRateLimit(c, 'pw_reset_addr', email, 5, 600);
    if (!addrAllowed) {
      return c.json({ error: 'rate_limited', message: 'تلاش بیش از حد مجاز؛ لطفاً دوباره کد بازیابی دریافت کنید.' }, 429);
    }

    const user = await c.env.DB.prepare(
      `SELECT id, role, email_verified_at, failed_login_count, locked_until
       FROM users
       WHERE email = ? AND is_active = 1 AND deleted_at IS NULL`
    )
      .bind(email)
      .first<{
        id: string;
        role: UserRole;
        email_verified_at: string | null;
        failed_login_count: number;
        locked_until: string | null;
      }>();

    if (!user) {
      return c.json({ error: 'invalid_or_expired', message: 'کد بازیابی نادرست یا منقضی شده است.' }, 401);
    }

    const now = nowUtcIso();
    if (user.locked_until && user.locked_until > now) {
      return c.json(
        { error: 'account_locked', message: 'حساب شما موقتاً قفل شده است.' },
        423
      );
    }

    const minLen = user.role === 'owner' || user.role === 'admin' ? 10 : 6;
    const resetPwProblem = passwordProblem(newPassword, minLen);
    if (resetPwProblem) {
      return c.json({ error: 'invalid_password', message: resetPwProblem }, 400);
    }

    const otpPepper = c.env.OTP_PEPPER || c.env.SESSION_PEPPER;
    const tokenHash = await hashWithPepper(`password_reset:${user.id}:${code}`, otpPepper);

    const resetTarget = `reset:${email}`;
    const tokenRow = await c.env.DB.prepare(
      `SELECT id FROM auth_tokens
       WHERE user_id = ? AND purpose = 'password_reset' AND (target = ? OR target = ?) AND token_hash = ? AND used_at IS NULL AND expires_at > ?`
    )
      .bind(user.id, resetTarget, email, tokenHash, now)
      .first<{ id: string }>();

    let consumed = false;
    if (tokenRow) {
      const upd = await c.env.DB.prepare(
        `UPDATE auth_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL`
      )
        .bind(now, tokenRow.id)
        .run();
      consumed = (upd.meta?.changes ?? 0) === 1;
    }

    if (!consumed) {
      const nextFails = (user.failed_login_count || 0) + 1;
      const lockUntil = nextFails >= 5 ? new Date(Date.now() + 15 * 60_000).toISOString() : null;
      await c.env.DB.prepare(
        `UPDATE users SET failed_login_count = ?, locked_until = ?, updated_at = ? WHERE id = ?`
      )
        .bind(nextFails, lockUntil, now, user.id)
        .run();
      return c.json({ error: 'invalid_or_expired', message: 'کد بازیابی نادرست یا منقضی شده است.' }, 401);
    }

    const passwordHash = await hashPassword(newPassword, c.env.SESSION_PEPPER);
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE users
         SET password_hash = ?, password_changed_at = ?, failed_login_count = 0, locked_until = NULL,
             email_verified_at = COALESCE(email_verified_at, ?), updated_at = ?
         WHERE id = ?`
      ).bind(passwordHash, now, now, now, user.id),
      c.env.DB.prepare(
        `UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`
      ).bind(now, user.id),
    ]);

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'PASSWORD_RESET_COMPLETED',
      targetType: 'users',
      targetId: user.id,
    });

    return c.json({
      ok: true,
      message: 'رمز عبور شما با موفقیت تغییر یافت. اکنون با رمز جدید وارد شوید.',
    });
  });

  router.patch('/profile', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const allowed = await checkRateLimit(c, 'profile_update', user.id, 10, 600);
    if (!allowed) {
      return c.json({ error: 'rate_limited', message: 'تعداد تغییرات بیش از حد مجاز است.' }, 429);
    }

    const body = await readJsonBody(c);
    const fullName = String(body?.full_name ?? '').trim();
    const phoneRaw = normalizeDigits(String(body?.phone ?? '')).replace(/\s+/g, '');

    if (fullName.length < 2 || fullName.length > 80) {
      return c.json({ error: 'invalid_name', message: 'نام و نام خانوادگی باید بین ۲ تا ۸۰ کاراکتر باشد.' }, 400);
    }
    if (!PHONE_RE.test(phoneRaw)) {
      return c.json({ error: 'invalid_phone', message: 'شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود.' }, 400);
    }

    const phoneOwner = await c.env.DB.prepare(
      `SELECT id FROM users WHERE phone = ? AND id != ? AND deleted_at IS NULL LIMIT 1`
    )
      .bind(phoneRaw, user.id)
      .first<{ id: string }>();

    if (phoneOwner) {
      return c.json({ error: 'phone_taken', message: 'این شماره موبایل برای حساب دیگری ثبت شده است.' }, 409);
    }

    const now = nowUtcIso();
    await c.env.DB.prepare(
      `UPDATE users SET full_name = ?, phone = ?, updated_at = ? WHERE id = ?`
    )
      .bind(fullName, phoneRaw, now, user.id)
      .run();
    await syncUserPii(c.env.DB, c.env, user.id, { phone: phoneRaw, fullName });

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'PROFILE_UPDATED',
      targetType: 'users',
      targetId: user.id,
    });

    return c.json({ ok: true, full_name: fullName, phone: phoneRaw });
  });

  router.post('/password/change-request-code', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    if (!user.email) {
      return c.json({ error: 'no_email', message: 'برای دریافت کد، ابتدا یک ایمیل روی حساب خود ثبت کنید.' }, 400);
    }

    const allowed = await checkRateLimit(c, 'pw_change_otp', user.id, 3, 600);
    if (!allowed) {
      return c.json({ error: 'rate_limited', message: 'کد تغییر رمز به‌تازگی ارسال شده است؛ کمی بعد دوباره تلاش کنید.' }, 429);
    }

    const emailReady = isEmailOtpReady(c.env);
    if (!emailReady && c.env.ENVIRONMENT === 'production') {
      return c.json(
        { error: 'email_unconfigured', message: 'سرویس ارسال ایمیل هنوز در سرور فعال نشده است؛ لطفاً با رمز فعلی تغییر دهید.' },
        503
      );
    }

    const userEmail = user.email.trim().toLowerCase();
    const target = `pw_change:${userEmail}`;
    const now = nowUtcIso();
    const code = generateNumericOtp(6);
    const otpPepper = c.env.OTP_PEPPER || c.env.SESSION_PEPPER;
    const tokenHash = await hashWithPepper(`pw_change:${user.id}:${code}`, otpPepper);

    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE auth_tokens SET used_at = ?
         WHERE user_id = ? AND purpose = 'password_reset' AND target = ? AND used_at IS NULL`
      ).bind(now, user.id, target),
      c.env.DB.prepare(
        `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, target, expires_at)
         VALUES (?, ?, 'password_reset', ?, ?, ?)`
      ).bind(newUlid(), user.id, tokenHash, target, new Date(Date.now() + 10 * 60_000).toISOString()),
    ]);

    if (emailReady) {
      const sendRes = await sendOtpEmail(c.env, {
        to: userEmail,
        recipientName: user.full_name,
        code,
        purpose: 'password_change',
      });
      if (!sendRes.sent) {
        return c.json(
          { error: 'email_send_failed', message: sendRes.messageFa || 'ارسال ایمیل کد تغییر رمز انجام نشد.' },
          502
        );
      }
    }

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'PASSWORD_CHANGE_OTP_REQUESTED',
      targetType: 'users',
      targetId: user.id,
      metadata: { emailMasked: maskEmailForLog(userEmail) },
    });

    return c.json({
      ok: true,
      emailSent: emailReady,
      devVerificationHint: !emailReady && c.env.ENVIRONMENT !== 'production' ? code : undefined,
    });
  });

  router.post('/password/change', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const allowed = await checkRateLimit(c, 'pw_change', user.id, 5, 900);
    if (!allowed) {
      return c.json({ error: 'rate_limited', message: 'تعداد تلاش بیش از حد مجاز است.' }, 429);
    }

    const body = await readJsonBody(c);
    const currentPassword = String(body?.current_password ?? '');
    const verificationCode = normalizeDigits(String(body?.verification_code ?? '')).replace(/\s+/g, '');
    const newPassword = String(body?.new_password ?? '');
    const now = nowUtcIso();

    const minLen = user.role === 'owner' || user.role === 'admin' ? 10 : 6;
    const resetPwProblem = passwordProblem(newPassword, minLen);
    if (resetPwProblem) {
      return c.json({ error: 'invalid_password', message: resetPwProblem }, 400);
    }

    let method: 'current_password' | 'email_otp' = 'current_password';
    if (verificationCode) {
      method = 'email_otp';
      if (!user.email || !/^\d{6}$/.test(verificationCode)) {
        return c.json({ error: 'invalid_code', message: 'کد تأیید ۶ رقمی ایمیل معتبر نیست.' }, 400);
      }

      const userEmail = user.email.trim().toLowerCase();
      const target = `pw_change:${userEmail}`;
      const otpPepper = c.env.OTP_PEPPER || c.env.SESSION_PEPPER;
      const tokenHash = await hashWithPepper(`pw_change:${user.id}:${verificationCode}`, otpPepper);

      const tokenRow = await c.env.DB.prepare(
        `SELECT id FROM auth_tokens
         WHERE user_id = ? AND purpose = 'password_reset' AND target = ? AND token_hash = ? AND used_at IS NULL AND expires_at > ?`
      )
        .bind(user.id, target, tokenHash, now)
        .first<{ id: string }>();

      let consumed = false;
      if (tokenRow) {
        const upd = await c.env.DB.prepare(
          `UPDATE auth_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL`
        )
          .bind(now, tokenRow.id)
          .run();
        consumed = (upd.meta?.changes ?? 0) === 1;
      }

      if (!consumed) {
        return c.json({ error: 'invalid_or_expired', message: 'کد تأیید ایمیل نادرست یا منقضی شده است.' }, 401);
      }
    } else {
      const row = await c.env.DB.prepare(`SELECT password_hash FROM users WHERE id = ?`)
        .bind(user.id)
        .first<{ password_hash: string | null }>();

      if (!row?.password_hash || !(await verifyPassword(currentPassword, row.password_hash, c.env.SESSION_PEPPER))) {
        return c.json({ error: 'invalid_password', message: 'رمز عبور فعلی نادرست است.' }, 401);
      }
    }

    const newHash = await hashPassword(newPassword, c.env.SESSION_PEPPER);
    await c.env.DB.batch([
      c.env.DB.prepare(
        method === 'email_otp'
          ? `UPDATE users SET password_hash = ?, password_changed_at = ?, email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?`
          : `UPDATE users SET password_hash = ?, password_changed_at = ?, updated_at = ? WHERE id = ?`
      ).bind(
        ...(method === 'email_otp'
          ? [newHash, now, now, now, user.id]
          : [newHash, now, now, user.id])
      ),
      c.env.DB.prepare(
        `UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL`
      ).bind(now, user.id, user.session_id),
    ]);

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'PASSWORD_CHANGED',
      targetType: 'users',
      targetId: user.id,
      metadata: { method },
    });

    return c.json({
      ok: true,
      password_changed_at: now,
      email_verified_at: method === 'email_otp' ? (user.email_verified_at || now) : user.email_verified_at,
    });
  });

  router.post('/email/change-request', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const allowed = await checkRateLimit(c, 'email_change_req', user.id, 3, 600);
    if (!allowed) {
      return c.json({ error: 'rate_limited', message: 'درخواست تغییر ایمیل به‌تازگی ثبت شده است؛ کمی بعد تلاش کنید.' }, 429);
    }

    const body = await readJsonBody(c);
    const newEmail = String(body?.new_email ?? '').trim().toLowerCase();
    const currentPassword = String(body?.current_password ?? '');

    if (!EMAIL_RE.test(newEmail) || newEmail.length > 254) {
      return c.json({ error: 'invalid_email', message: 'لطفاً یک ایمیل معتبر وارد کنید.' }, 400);
    }
    if (user.email && newEmail === user.email.toLowerCase()) {
      return c.json({ error: 'same_email', message: 'ایمیل جدید نمی‌تواند با ایمیل فعلی یکسان باشد.' }, 400);
    }

    const row = await c.env.DB.prepare(`SELECT password_hash FROM users WHERE id = ?`)
      .bind(user.id)
      .first<{ password_hash: string | null }>();
    if (!row?.password_hash || !(await verifyPassword(currentPassword, row.password_hash, c.env.SESSION_PEPPER))) {
      return c.json({ error: 'invalid_password', message: 'برای تغییر ایمیل، رمز عبور فعلی را صحیح وارد کنید.' }, 401);
    }

    const existing = await c.env.DB.prepare(
      `SELECT id FROM users WHERE email = ? AND id != ? AND deleted_at IS NULL LIMIT 1`
    )
      .bind(newEmail, user.id)
      .first<{ id: string }>();
    if (existing) {
      return c.json({ error: 'email_taken', message: 'این نشانی ایمیل قبلاً در حساب دیگری ثبت شده است.' }, 409);
    }

    const emailReady = isEmailOtpReady(c.env);
    if (!emailReady && c.env.ENVIRONMENT === 'production') {
      return c.json(
        { error: 'email_unconfigured', message: 'سرویس ارسال ایمیل هنوز در سرور فعال نشده است.' },
        503
      );
    }

    const now = nowUtcIso();
    const code = generateNumericOtp(6);
    const otpPepper = c.env.OTP_PEPPER || c.env.SESSION_PEPPER;
    const tokenHash = await hashWithPepper(`email_change:${user.id}:${newEmail}:${code}`, otpPepper);

    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND purpose = 'email_change' AND used_at IS NULL`
      ).bind(now, user.id),
      c.env.DB.prepare(
        `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, target, expires_at)
         VALUES (?, ?, 'email_change', ?, ?, ?)`
      ).bind(newUlid(), user.id, tokenHash, newEmail, new Date(Date.now() + 15 * 60_000).toISOString()),
    ]);

    if (emailReady) {
      const sendRes = await sendOtpEmail(c.env, {
        to: newEmail,
        recipientName: user.full_name,
        code,
        purpose: 'email_change',
      });
      if (!sendRes.sent) {
        return c.json(
          { error: 'email_send_failed', message: sendRes.messageFa || 'ارسال ایمیل تأیید ناموفق بود.' },
          502
        );
      }
    }

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'EMAIL_CHANGE_REQUESTED',
      targetType: 'users',
      targetId: user.id,
      metadata: { newEmailMasked: maskEmailForLog(newEmail) },
    });

    return c.json({
      ok: true,
      emailSent: emailReady,
      devVerificationHint: !emailReady && c.env.ENVIRONMENT !== 'production' ? code : undefined,
    });
  });

  router.post('/email/change-confirm', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const allowed = await checkRateLimit(c, 'email_change_confirm', user.id, 6, 600);
    if (!allowed) {
      return c.json({ error: 'rate_limited', message: 'تعداد تلاش‌های تأیید بیش از حد مجاز است.' }, 429);
    }

    const body = await readJsonBody(c);
    const newEmail = String(body?.new_email ?? '').trim().toLowerCase();
    const code = normalizeDigits(String(body?.code ?? '')).replace(/\s+/g, '');

    if (!EMAIL_RE.test(newEmail) || !/^\d{6}$/.test(code)) {
      return c.json({ error: 'invalid_code', message: 'ایمیل یا کد ۶ رقمی معتبر نیست.' }, 400);
    }

    const now = nowUtcIso();
    const otpPepper = c.env.OTP_PEPPER || c.env.SESSION_PEPPER;
    const tokenHash = await hashWithPepper(`email_change:${user.id}:${newEmail}:${code}`, otpPepper);

    const tokenRow = await c.env.DB.prepare(
      `SELECT id FROM auth_tokens
       WHERE user_id = ? AND purpose = 'email_change' AND target = ? AND token_hash = ? AND used_at IS NULL AND expires_at > ?`
    )
      .bind(user.id, newEmail, tokenHash, now)
      .first<{ id: string }>();

    let consumed = false;
    if (tokenRow) {
      const upd = await c.env.DB.prepare(
        `UPDATE auth_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL`
      )
        .bind(now, tokenRow.id)
        .run();
      consumed = (upd.meta?.changes ?? 0) === 1;
    }

    if (!consumed) {
      return c.json({ error: 'invalid_or_expired', message: 'کد تأیید نادرست یا منقضی شده است.' }, 400);
    }

    const conflict = await c.env.DB.prepare(
      `SELECT id FROM users WHERE email = ? AND id != ? AND deleted_at IS NULL LIMIT 1`
    )
      .bind(newEmail, user.id)
      .first<{ id: string }>();
    if (conflict) {
      return c.json({ error: 'email_taken', message: 'این ایمیل در حساب دیگری ثبت شده است.' }, 409);
    }

    await c.env.DB.prepare(
      `UPDATE users SET email = ?, email_verified_at = ?, updated_at = ? WHERE id = ?`
    )
      .bind(newEmail, now, now, user.id)
      .run();
    await syncUserPii(c.env.DB, c.env, user.id, { email: newEmail });

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'EMAIL_CHANGED',
      targetType: 'users',
      targetId: user.id,
      metadata: { newEmailMasked: maskEmailForLog(newEmail) },
    });

    return c.json({ ok: true, email: newEmail, email_verified_at: now });
  });

  // Self-service account deletion + anonymization. Financial records are
  // kept with identity stripped (accounting retention); credentials,
  // sessions, addresses and contact identifiers are removed.
  router.post('/account/delete', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const allowed = await checkRateLimit(c, 'account_delete', user.id, 3, 3600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تلاش بیش از حد مجاز.' }, 429);
    const salonOwner = await c.env.DB.prepare(
      `SELECT COUNT(*) AS n FROM salons WHERE owner_user_id = ? AND deleted_at IS NULL`
    )
      .bind(user.id)
      .first<{ n: number }>()
      .catch(() => null);
    if (user.role === 'owner' || (salonOwner?.n ?? 0) > 0) {
      return c.json(
        { error: 'owner_cannot_delete', message: 'ابتدا مالکیت سایت/سالن را منتقل کنید، سپس حساب را حذف کنید.' },
        409
      );
    }
    const body = await readJsonBody(c);
    const password = String(body?.password ?? '');
    const confirm = String(body?.confirm ?? '').trim();
    const row = await c.env.DB.prepare(`SELECT password_hash FROM users WHERE id = ?`)
      .bind(user.id)
      .first<{ password_hash: string | null }>();
    if (row?.password_hash) {
      if (!(await verifyPassword(password, row.password_hash, c.env.SESSION_PEPPER))) {
        return c.json({ error: 'invalid_password', message: 'رمز عبور فعلی نادرست است.' }, 401);
      }
    } else if (confirm !== 'حذف حساب') {
      return c.json(
        { error: 'confirm_required', message: 'برای حذف حساب عبارت «حذف حساب» را وارد کنید.' },
        400
      );
    }

    const now = nowUtcIso();
    const anonEmail = `deleted-${user.id.toLowerCase()}@deleted.invalid`;
    const stmts = [
      c.env.DB.prepare(
        `UPDATE users SET email = ?, phone = NULL, full_name = 'کاربر حذف‌شده',
                email_enc = NULL, email_fp = NULL, phone_enc = NULL, phone_fp = NULL,
                full_name_enc = NULL,
                password_hash = NULL, totp_secret_enc = NULL, totp_enabled = 0, otp_2fa_enabled = 0,
                google_sub = NULL, avatar_url = '', salon_id = NULL, is_active = 0,
                email_verified_at = NULL, deleted_at = ?, updated_at = ?
          WHERE id = ?`
      ).bind(anonEmail, now, now, user.id),
      c.env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(user.id),
      c.env.DB.prepare(`DELETE FROM auth_tokens WHERE user_id = ?`).bind(user.id),
      c.env.DB.prepare(`DELETE FROM totp_recovery_codes WHERE user_id = ?`).bind(user.id),
      c.env.DB.prepare(`DELETE FROM admin_permissions WHERE user_id = ?`).bind(user.id),
      c.env.DB.prepare(`DELETE FROM user_addresses WHERE user_id = ?`).bind(user.id),
      c.env.DB.prepare(`DELETE FROM saved_salons WHERE user_id = ?`).bind(user.id),
      c.env.DB.prepare(`DELETE FROM notifications WHERE user_id = ?`).bind(user.id),
      c.env.DB.prepare(
        `UPDATE telegram_users SET linked_user_id = NULL, phone = NULL, state_json = '{}', updated_at = ?
          WHERE linked_user_id = ?`
      ).bind(now, user.id),
      c.env.DB.prepare(
        `UPDATE appointments SET customer_name = 'کاربر حذف‌شده', customer_phone = '', customer_telegram = NULL, customer_note = NULL
          WHERE customer_user_id = ?`
      ).bind(user.id),
      c.env.DB.prepare(
        `UPDATE order_groups SET customer_name = 'کاربر حذف‌شده', customer_phone = '',
                delivery_address = '' WHERE customer_user_id = ?`
      ).bind(user.id),
      c.env.DB.prepare(
        `UPDATE store_orders SET customer_name = 'کاربر حذف‌شده', customer_phone = '',
                delivery_address = '' WHERE customer_user_id = ?`
      ).bind(user.id),
      c.env.DB.prepare(
        `UPDATE complaints SET sender_name = 'کاربر حذف‌شده', sender_phone = ''
          WHERE sender_user_id = ?`
      ).bind(user.id),
      c.env.DB.prepare(
        `UPDATE user_consents SET ip_address = NULL, user_agent = NULL WHERE user_id = ?`
      ).bind(user.id),
      c.env.DB.prepare(
        `UPDATE complaints SET sender_email = NULL WHERE sender_user_id = ?`
      ).bind(user.id),
      c.env.DB.prepare(`DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE user_id = ?)`).bind(user.id),
      c.env.DB.prepare(`DELETE FROM carts WHERE user_id = ?`).bind(user.id),
      c.env.DB.prepare(`UPDATE salon_memberships SET is_active = 0, updated_at = ? WHERE user_id = ?`).bind(now, user.id),
      c.env.DB.prepare(
        `UPDATE salon_barbers SET user_id = NULL, name = 'کاربر حذف‌شده', initial = '؟', is_active = 0, updated_at = ?
          WHERE user_id = ?`
      ).bind(now, user.id),
      c.env.DB.prepare(`UPDATE reviews SET author_name = 'کاربر حذف‌شده', updated_at = ? WHERE user_id = ?`).bind(now, user.id),
      c.env.DB.prepare(
        `UPDATE contact_messages SET name = 'کاربر حذف‌شده', phone = '' WHERE sender_user_id = ?`
      ).bind(user.id),
      c.env.DB.prepare(
        `UPDATE partner_applications SET owner_name = 'کاربر حذف‌شده', phone = '', address = '',
                telegram_id = '', instagram_id = '', applicant_user_id = NULL, updated_at = ?
          WHERE applicant_user_id = ? AND status != 'approved'`
      ).bind(now, user.id),
      c.env.DB.prepare(
        `UPDATE media_assets SET original_filename = 'deleted', deleted_at = COALESCE(deleted_at, ?)
          WHERE entity_type = 'user_avatar' AND entity_id = ?`
      ).bind(now, user.id),
      c.env.DB.prepare(
        `DELETE FROM media_chunks WHERE media_id IN
           (SELECT id FROM media_assets WHERE entity_type = 'user_avatar' AND entity_id = ?)`
      ).bind(user.id),
    ];
    // Atomic: partial deletion must not report success. All tables above are
    // in the shipped migrations; sender_email exists via migration 0011.
    await c.env.DB.batch(stmts);
    await writeAuditLog(c, {
      actorUserId: null,
      actorRole: 'system',
      action: 'ACCOUNT_DELETED',
      targetType: 'users',
      targetId: user.id,
    });
    return c.json({ ok: true, message: 'حساب شما حذف و اطلاعات شخصی ناشناس‌سازی شد.' });
  });

  router.get('/me', async (c: AppContext) => {
    const user = c.get('authUser');
    const [flagsRes, ownerRow, salonRow] = await Promise.all([
      c.env.DB.prepare(`SELECT key, label_fa, is_enabled FROM feature_flags`).all<{
        key: string;
        label_fa: string;
        is_enabled: number;
      }>(),
      user
        ? Promise.resolve(null)
        : c.env.DB.prepare(`SELECT id FROM users WHERE role = 'owner' AND deleted_at IS NULL LIMIT 1`).first<{
            id: string;
          }>(),
      user?.salon_id
        ? c.env.DB.prepare(`SELECT name FROM salons WHERE id = ? AND deleted_at IS NULL`).bind(user.salon_id).first<{
            name: string;
          }>()
        : Promise.resolve(null),
    ]);

    const featureFlags = Object.fromEntries(
      flagsRes.results.map((f) => [f.key, f.is_enabled === 1])
    );

    const botCfg = getBotProtectionConfig(c.env);
    return c.json({
      user: user
        ? {
            id: user.id,
            email: user.email,
            phone: user.phone,
            full_name: user.full_name,
            role: user.role,
            salon_id: user.salon_id,
            salon_name: salonRow?.name ?? user.salon_memberships?.[0]?.salonName ?? null,
            avatar_url: user.avatar_url ?? '',
            email_verified_at: user.email_verified_at,
            totp_enabled: user.totp_enabled,
            otp_2fa_enabled: Boolean(user.otp_2fa_enabled),
            created_at: user.created_at ?? null,
            last_login_at: user.last_login_at ?? null,
            password_changed_at: user.password_changed_at ?? null,
            accepted_terms_at: user.accepted_terms_at ?? null,
            has_password: Boolean(user.has_password),
            permissions: user.permissions,
            salon_memberships: user.salon_memberships ?? [],
          }
        : null,
      needsOwnerSetup: user ? false : !ownerRow,
      featureFlags,
      security: {
        mode: botCfg.mode,
        turnstileSiteKey: botCfg.turnstileSiteKey,
        policyVersion: CURRENT_POLICY_VERSION,
        onlinePaymentEnabled: c.env.PAYMENT_ENABLED === 'true',
        emailOtpReady: isEmailOtpReady(c.env),
        googleClientId: c.env.GOOGLE_CLIENT_ID?.trim() || null,
        googleSignInEnabled: Boolean(c.env.GOOGLE_CLIENT_ID?.trim()),
      },
    });
  });

  router.get('/sessions', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const rows = await c.env.DB.prepare(
      `SELECT id, ip_address, user_agent, totp_verified, created_at, last_seen_at, expires_at
       FROM sessions
       WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
       ORDER BY last_seen_at DESC`
    )
      .bind(user.id, nowUtcIso())
      .all<{
        id: string;
        ip_address: string | null;
        user_agent: string | null;
        totp_verified: number;
        created_at: string;
        last_seen_at: string;
        expires_at: string;
      }>();

    return c.json({
      sessions: rows.results.map((s) => ({
        ...s,
        isCurrent: s.id === user.session_id,
      })),
    });
  });

  router.post('/sessions/:id/revoke', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const targetId = c.req.param('id') ?? '';
    await c.env.DB.prepare(
      `UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL`
    )
      .bind(nowUtcIso(), targetId, user.id)
      .run();

    return c.json({ ok: true });
  });

  router.post('/logout', async (c: AppContext) => {
    const user = c.get('authUser');
    if (user) {
      await c.env.DB.prepare(`UPDATE sessions SET revoked_at = ? WHERE id = ?`)
        .bind(nowUtcIso(), user.session_id)
        .run();
    }
    const cookiePolicy = getCookiePolicy(c);
    deleteCookie(c, sessionCookieName(c), {
      path: '/',
      secure: cookiePolicy.secure,
      sameSite: cookiePolicy.sameSite,
    });
    return c.json({ ok: true });
  });

  router.post('/logout-all', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    await c.env.DB.prepare(
      `UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`
    )
      .bind(nowUtcIso(), user.id)
      .run();
    const cookiePolicy = getCookiePolicy(c);
    deleteCookie(c, sessionCookieName(c), {
      path: '/',
      secure: cookiePolicy.secure,
      sameSite: cookiePolicy.sameSite,
    });
    return c.json({ ok: true });
  });

  router.get('/guest-session', async (c: AppContext) => {
    const guestId = await ensureOrReadGuestSession(c, false);
    if (!guestId) {
      return c.json({ guest: null });
    }
    const row = await c.env.DB.prepare(
      `SELECT id, cart_json, booking_draft_json, customer_name, customer_phone, customer_email, expires_at
       FROM guest_sessions WHERE id = ?`
    )
      .bind(guestId)
      .first();

    return c.json({ guest: row });
  });

  router.put('/guest-session', async (c: AppContext) => {
    const body = await readJsonBody(c);
    const guestAllowed = await checkRateLimit(c, 'guest_session_put', getClientIp(c), 30, 900);
    if (!guestAllowed) return c.json({ error: 'rate_limited', message: 'تعداد درخواست بیش از حد مجاز است.' }, 429);
    if (body?.guestEntry === true) {
      const allowed = await checkRateLimit(c, 'guest_entry', getClientIp(c), 20, 900);
      if (!allowed) {
        return c.json({ error: 'rate_limited', message: 'تعداد درخواست بیش از حد مجاز است.' }, 429);
      }
      if (body?.accept_policies !== true) {
        return c.json(
          { error: 'policies_required', message: 'مطالعه و پذیرش قوانین و سیاست کوکی‌ها پیش از ادامه الزامی است.' },
          400
        );
      }
      const botOk = await verifyBotProtection(c, body);
      if (!botOk) {
        return c.json(
          { error: 'bot_check_failed', message: 'تأیید ضدربات ناموفق یا منقضی است؛ لطفاً دوباره تیک بررسی امنیتی را بزنید.' },
          400
        );
      }
    }

    // Creating a guest row requires the captcha/policy guest-entry flow;
    // plain updates only work for an existing guest cookie. Otherwise this
    // endpoint is an unauthenticated D1-fill primitive.
    const guestId = await ensureOrReadGuestSession(c, body?.guestEntry === true);
    if (!guestId) {
      return c.json({ error: 'guest_session_required', message: 'نشست مهمان یافت نشد.' }, 401);
    }
    const now = nowUtcIso();
    let bookingDraft: string | undefined;
    if (body?.bookingDraft && typeof body.bookingDraft === 'object' && !Array.isArray(body.bookingDraft)) {
      const raw = JSON.stringify(body.bookingDraft);
      if (raw.length > 4096) {
        return c.json({ error: 'draft_too_large', message: 'حجم پیش‌نویس رزرو بیش از حد مجاز است.' }, 413);
      }
      bookingDraft = raw;
    }

    await c.env.DB.prepare(
      `UPDATE guest_sessions
       SET customer_name = COALESCE(?, customer_name),
           customer_phone = COALESCE(?, customer_phone),
           customer_email = COALESCE(?, customer_email),
           booking_draft_json = COALESCE(?, booking_draft_json),
           updated_at = ?
       WHERE id = ?`
    )
      .bind(
        body?.customerName ? String(body.customerName).trim().slice(0, 80) : null,
        body?.customerPhone ? String(body.customerPhone).trim().slice(0, 20) : null,
        body?.customerEmail ? String(body.customerEmail).trim().slice(0, 120) : null,
        bookingDraft ?? null,
        now,
        guestId!
      )
      .run();

    if (body?.guestEntry === true) {
      await recordUserConsent(c, {
        guestSessionId: guestId,
        policyVersion: CURRENT_POLICY_VERSION,
        cookiesPreferences: body?.cookies_preferences !== false,
        consentContext: 'guest',
      });
    }

    return c.json({ ok: true, guestId });
  });

  // Official Google Identity Services Sign-In / Sign-Up (RS256 ID token verified server-side against Google JWKS)
  router.post('/google', async (c: AppContext) => {
    const googleClientId = c.env.GOOGLE_CLIENT_ID?.trim() || '';
    if (!googleClientId) {
      return c.json(
        {
          error: 'google_not_configured',
          message: 'ورود با حساب گوگل هنوز روی سرور تنظیم نشده است. لطفاً از ورود با ایمیل یا رمز عبور استفاده کنید.',
        },
        503
      );
    }

    const allowed = await checkRateLimit(c, 'google_auth', getClientIp(c), 20, 600);
    if (!allowed) {
      return c.json(
        { error: 'rate_limited', message: 'تعداد تلاش‌های ورود بیش از حد مجاز است؛ لطفاً چند دقیقه صبر کنید.' },
        429
      );
    }

    const body = await readJsonBody(c);
    const credential = typeof body?.credential === 'string' ? body.credential : '';
    if (!credential) {
      return c.json({ error: 'missing_credential', message: 'اعتبارنامه گوگل دریافت نشد.' }, 400);
    }

    let googleIdentity;
    try {
      googleIdentity = await verifyGoogleIdToken(credential, googleClientId);
    } catch {
      return c.json(
        { error: 'google_verify_unavailable', message: 'بررسی اعتبار حساب گوگل موقتاً در دسترس نیست. لطفاً کمی بعد دوباره تلاش کنید.' },
        502
      );
    }

    if (!googleIdentity) {
      return c.json(
        { error: 'invalid_google_token', message: 'تأیید حساب گوگل ناموفق بود یا منقضی شده است.' },
        401
      );
    }

    await ensureGoogleSubColumn(c.env.DB);
    const now = nowUtcIso();

    let user = await c.env.DB.prepare(
      `SELECT id, email, phone, full_name, role, salon_id, email_verified_at,
              totp_enabled, otp_2fa_enabled, is_active, google_sub, password_hash
       FROM users
       WHERE deleted_at IS NULL AND (google_sub = ? OR LOWER(email) = ?)
       ORDER BY CASE WHEN google_sub = ? THEN 0 ELSE 1 END
       LIMIT 1`
    )
      .bind(googleIdentity.sub, googleIdentity.email, googleIdentity.sub)
      .first<{
        id: string;
        email: string | null;
        phone: string | null;
        full_name: string;
        role: UserRole;
        salon_id: string | null;
        email_verified_at: string | null;
        totp_enabled: number;
        otp_2fa_enabled: number;
        is_active: number;
        google_sub: string | null;
        password_hash: string | null;
      }>();

    let isNewAccount = false;

    if (user) {
      if (user.is_active !== 1) {
        return c.json(
          { error: 'account_suspended', message: 'این حساب کاربری مسدود شده است. با پشتیبانی تماس بگیرید.' },
          403
        );
      }

      // Safely bind google_sub only if not already linked to a different Google subject
      if (user.google_sub && user.google_sub !== googleIdentity.sub) {
        return c.json(
          {
            error: 'google_mismatch',
            message: 'این ایمیل قبلاً به یک حساب گوگل دیگر متصل شده است.',
          },
          409
        );
      }

      // Pre-hijack guard: an account matched only by an UNVERIFIED email may
      // have been pre-registered by someone else with a password. Linking
      // Google (which proves email ownership) must invalidate that password
      // and revoke existing sessions.
      const unverifiedEmailLink =
        !user.google_sub && !user.email_verified_at && Boolean(user.password_hash);
      await c.env.DB.prepare(
        `UPDATE users
         SET google_sub = COALESCE(google_sub, ?),
             email_verified_at = COALESCE(email_verified_at, ?),
             password_hash = CASE WHEN ? = 1 THEN NULL ELSE password_hash END,
             last_login_at = ?,
             updated_at = ?
         WHERE id = ?`
      )
        .bind(googleIdentity.sub, now, unverifiedEmailLink ? 1 : 0, now, now, user.id)
        .run();
      if (unverifiedEmailLink) {
        await c.env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?`)
          .bind(user.id)
          .run()
          .catch(() => undefined);
      }

      // Still enforce 2FA if enabled on this account!
      const challenge = await twoFactorChallengeResponse(c, user, false);
      if (challenge) return challenge;
    } else {
      // First-time account creation requires the consent tick;
      // existing Google users sign in without it.
      if (body?.accept_policies !== true) {
        return c.json(
          { error: 'policies_required', message: 'برای ساخت حساب، تیک پذیرش شرایط استفاده و حریم خصوصی را بزنید.' },
          400
        );
      }
      // Create new customer account (never auto-elevates privileges!)
      isNewAccount = true;
      const newUserId = newUlid();
      await c.env.DB.prepare(
        `INSERT INTO users (
          id, email, password_hash, phone, full_name, role, email_verified_at,
          is_active, google_sub, last_login_at, created_at, updated_at
        ) VALUES (?, ?, NULL, NULL, ?, 'customer', ?, 1, ?, ?, ?, ?)`
      )
        .bind(
          newUserId,
          googleIdentity.email,
          googleIdentity.fullName,
          now,
          googleIdentity.sub,
          now,
          now,
          now
        )
        .run();

      await syncUserPii(c.env.DB, c.env, newUserId,
        { email: googleIdentity.email, fullName: googleIdentity.fullName });
      user = {
        id: newUserId,
        email: googleIdentity.email,
        phone: null,
        full_name: googleIdentity.fullName,
        role: 'customer',
        salon_id: null,
        email_verified_at: now,
        totp_enabled: 0,
        otp_2fa_enabled: 0,
        is_active: 1,
        google_sub: googleIdentity.sub,
        password_hash: null,
      };
    }

    const guestId = c.get('guestSessionId') ?? getCookie(c, guestCookieName(c)) ?? null;
    await mergeGuestDataToUser(c, guestId, user.id);

    await recordUserConsent(c, {
      userId: user.id,
      guestSessionId: guestId,
      policyVersion: CURRENT_POLICY_VERSION,
      cookiesPreferences: true,
      consentContext: isNewAccount ? 'register' : 'login',
    });

    await createUserSession(c, { id: user.id, role: user.role }, { totpVerified: false });

    const [permissions, salon_memberships] = await Promise.all([
      getUserPermissions(c, user.id, user.role),
      getUserSalonMemberships(c.env.DB, user.id),
    ]);

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: isNewAccount ? 'GOOGLE_REGISTER_SUCCESS' : 'GOOGLE_LOGIN_SUCCESS',
      targetType: 'users',
      targetId: user.id,
      metadata: { emailMasked: maskEmailForLog(user.email ?? googleIdentity.email) },
    });

    return c.json({
      ok: true,
      isNewAccount,
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        full_name: user.full_name,
        role: user.role,
        salon_id: user.salon_id,
        email_verified_at: user.email_verified_at ?? now,
        totp_enabled: user.totp_enabled === 1,
        otp_2fa_enabled: user.otp_2fa_enabled === 1,
        permissions,
        salon_memberships,
      },
    });
  });

  router.post('/telegram/link-code', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const allowed = await checkRateLimit(c, 'telegram_link_code', user.id, 5, 600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تعداد درخواست بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید.' }, 429);

    const now = nowUtcIso();
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();

    // Retry on the (astronomically unlikely) code_hash UNIQUE collision.
    for (let attempt = 0; attempt < 3; attempt++) {
      const code = generateTelegramLinkCode();
      const codeHash = await hashWithPepper(`telegram-link:${code}`, c.env.SESSION_PEPPER);
      try {
        await c.env.DB.batch([
          // Only the newest code stays valid.
          c.env.DB.prepare(
            `UPDATE telegram_link_codes SET used_at = ? WHERE user_id = ? AND used_at IS NULL`
          ).bind(now, user.id),
          c.env.DB.prepare(
            `INSERT INTO telegram_link_codes (id, user_id, code_hash, expires_at, created_at)
             VALUES (?, ?, ?, ?, ?)`
          ).bind(newUlid(), user.id, codeHash, expiresAt, now),
        ]);
      } catch {
        continue;
      }

      await writeAuditLog(c, {
        actorUserId: user.id,
        actorRole: user.role,
        action: 'TELEGRAM_LINK_CODE_CREATED',
        targetType: 'users',
        targetId: user.id,
      });

      return c.json({ code, expiresAt });
    }

    return c.json(
      { error: 'link_code_failed', message: 'ساخت کد اتصال انجام نشد؛ لطفاً دوباره تلاش کنید.' },
      500
    );
  });

  /**
   * Site-initiated linking: the user enters their Telegram numeric id or
   * @username here. Numeric id + bot already started -> the bot messages
   * that chat a welcome text, a one-time code and a confirm button; the
   * link finalizes only when the code is typed back here or the confirm
   * button is tapped in the bot. Username, or a chat the bot cannot reach
   * (never started / blocked), -> a one-time t.me deep link; starting the
   * bot through it finalizes the link automatically. A @username alone can
   * never be messaged directly; that is a Telegram Bot API limitation.
   */
  router.post('/telegram/link-request', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const body = await readJsonBody(c);
    const identifier = parseTelegramIdentifier(body?.identifier);
    if (!identifier) {
      return c.json(
        {
          error: 'invalid_telegram_id',
          message: 'آی‌دی عددی تلگرام یا نام کاربری معتبر (مثل @username) وارد کنید.',
        },
        400
      );
    }
    const targetKey =
      identifier.kind === 'id' ? identifier.telegramUserId : `@${identifier.username}`;
    const [userAllowed, targetAllowed] = await Promise.all([
      checkRateLimit(c, 'telegram_link_request', user.id, 5, 600),
      // Caps messages any single Telegram account can be sent, whoever asks.
      checkRateLimit(c, 'telegram_link_target', targetKey, 3, 3600),
    ]);
    if (!userAllowed || !targetAllowed) {
      return c.json(
        { error: 'rate_limited', message: 'تعداد درخواست بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید.' },
        429
      );
    }

    if (identifier.kind === 'id') {
      const existing = await c.env.DB.prepare(
        `SELECT linked_user_id FROM telegram_users WHERE telegram_user_id = ?`
      ).bind(identifier.telegramUserId).first<{ linked_user_id: string | null }>();
      if (existing?.linked_user_id === user.id) {
        return c.json({ status: 'already_linked', linked: true });
      }
      if (existing?.linked_user_id) {
        // Never message or reassign a Telegram account linked to someone else.
        return c.json(
          {
            error: 'telegram_already_linked',
            message: 'این حساب تلگرام به حساب سایت دیگری متصل است؛ اول از آن حساب قطع اتصال کنید.',
          },
          409
        );
      }
    }

    const now = nowUtcIso();
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
    for (let attempt = 0; attempt < 3; attempt++) {
      const code = generateTelegramLinkCode();
      const codeHash = await hashWithPepper(`telegram-link-req:${code}`, c.env.SESSION_PEPPER);
      const requestId = newUlid();
      try {
        await c.env.DB.batch([
          // Only the newest request stays valid.
          c.env.DB.prepare(
            `UPDATE telegram_link_requests SET used_at = ? WHERE user_id = ? AND used_at IS NULL`
          ).bind(now, user.id),
          c.env.DB.prepare(
            `INSERT INTO telegram_link_requests
               (id, user_id, telegram_user_id, username, code_hash, kind, expires_at, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          ).bind(
            requestId,
            user.id,
            identifier.kind === 'id' ? identifier.telegramUserId : null,
            identifier.kind === 'username' ? identifier.username : null,
            codeHash,
            identifier.kind === 'id' ? 'id_code' : 'deep_link',
            expiresAt,
            now
          ),
        ]);
      } catch {
        continue;
      }

      await writeAuditLog(c, {
        actorUserId: user.id,
        actorRole: user.role,
        action: 'TELEGRAM_LINK_REQUESTED',
        targetType: 'users',
        targetId: user.id,
        metadata: { kind: identifier.kind },
      });

      if (identifier.kind === 'id') {
        const sent = await sendTelegramMessage(
          c.env,
          identifier.telegramUserId,
          [
            'سلام! به ربات فروشگاه آرایشگاه‌یار خوش آمدید. 👋',
            '',
            'در سایت درخواست اتصال این حساب تلگرام به حساب کاربری‌تان ثبت شد.',
            `کد تأیید: ${code}`,
            '',
            'اگر این درخواست از طرف شماست، دکمه «تأیید اتصال» را بزنید یا کد بالا را تا ۱۰ دقیقه در سایت وارد کنید.',
            'اگر شما درخواست نداده‌اید، این پیام را نادیده بگیرید؛ هیچ اتصالی انجام نمی‌شود.',
          ].join('\n'),
          {
            inline_keyboard: [
              [{ text: '✅ تأیید اتصال', callback_data: `linkreq:${requestId}` }],
              [{ text: '❌ این من نیستم', callback_data: `linkreq_no:${requestId}` }],
            ],
          }
        );
        if (sent) {
          return c.json({ status: 'message_sent', expiresAt });
        }
        // Bot never started / blocked / token missing: the same one-time
        // code becomes the deep-link start payload instead.
        await c.env.DB.prepare(
          `UPDATE telegram_link_requests SET kind = 'deep_link' WHERE id = ?`
        ).bind(requestId).run().catch(() => undefined);
        return c.json({
          status: 'deep_link',
          reason: 'bot_not_started',
          deepLink: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=link_${code}`,
          expiresAt,
        });
      }

      return c.json({
        status: 'deep_link',
        reason: 'username',
        deepLink: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=link_${code}`,
        expiresAt,
      });
    }

    return c.json(
      { error: 'link_request_failed', message: 'ثبت درخواست اتصال انجام نشد؛ لطفاً دوباره تلاش کنید.' },
      500
    );
  });

  /** Confirm a numeric-id link request by typing the bot-sent code in the site. */
  router.post('/telegram/link-confirm', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const allowed = await checkRateLimit(c, 'telegram_link_confirm', user.id, 5, 600);
    if (!allowed) {
      return c.json(
        { error: 'rate_limited', message: 'تعداد تلاش بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید.' },
        429
      );
    }
    const body = await readJsonBody(c);
    const code = typeof body?.code === 'string'
      ? body.code.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
      : '';
    const invalid = () =>
      c.json(
        { error: 'invalid_code', message: 'کد تأیید نامعتبر یا منقضی شده است؛ درخواست تازه ثبت کنید.' },
        400
      );
    if (code.length !== 8) return invalid();

    const codeHash = await hashWithPepper(`telegram-link-req:${code}`, c.env.SESSION_PEPPER);
    const row = await c.env.DB.prepare(
      `SELECT id, telegram_user_id, expires_at, used_at, attempts
         FROM telegram_link_requests
        WHERE code_hash = ? AND user_id = ? AND kind = 'id_code'`
    ).bind(codeHash, user.id).first<{
      id: string;
      telegram_user_id: string | null;
      expires_at: string;
      used_at: string | null;
      attempts: number;
    }>();
    if (
      !row || !row.telegram_user_id || row.used_at || row.attempts >= 5 ||
      new Date(row.expires_at).getTime() < Date.now()
    ) {
      if (row && !row.used_at) {
        await c.env.DB.prepare(
          `UPDATE telegram_link_requests SET attempts = attempts + 1 WHERE id = ?`
        ).bind(row.id).run().catch(() => undefined);
      }
      return invalid();
    }
    const claim = await c.env.DB.prepare(
      `UPDATE telegram_link_requests SET used_at = ? WHERE id = ? AND used_at IS NULL`
    ).bind(nowUtcIso(), row.id).run();
    if (claim.meta.changes !== 1) return invalid();

    const linked = await finalizeTelegramLink(c.env.DB, user.id, row.telegram_user_id);
    if (!linked) {
      return c.json(
        {
          error: 'telegram_already_linked',
          message: 'این حساب تلگرام به حساب سایت دیگری متصل است؛ اول از آن حساب قطع اتصال کنید.',
        },
        409
      );
    }
    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'TELEGRAM_ACCOUNT_LINKED',
      targetType: 'users',
      targetId: user.id,
      metadata: { via: 'site_id_code' },
    });
    // Welcome message; failure to send never undoes the completed link.
    await sendTelegramMessage(
      c.env,
      row.telegram_user_id,
      '✅ حساب تلگرام شما به حساب سایت آرایشگاه‌یار متصل شد. از این پس سفارش‌ها و نوبت‌های شما در هر دو یکسان است.',
      {
        inline_keyboard: [
          [{ text: '🛍 محصولات', callback_data: 'products' }],
          [{ text: '📦 سفارش‌های من', callback_data: 'myorders' }],
          [{ text: '🏠 منوی اصلی', callback_data: 'menu' }],
        ],
      }
    ).catch(() => false);
    return c.json({ ok: true, linked: true });
  });

  router.get('/telegram/link-status', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const row = await c.env.DB.prepare(
      `SELECT id FROM telegram_users WHERE linked_user_id = ? LIMIT 1`
    )
      .bind(user.id)
      .first<{ id: string }>();

    return c.json({ linked: Boolean(row) });
  });

  router.delete('/telegram/link', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const allowed = await checkRateLimit(c, 'telegram_unlink', user.id, 5, 600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تعداد درخواست بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید.' }, 429);

    const now = nowUtcIso();
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE telegram_users SET linked_user_id = NULL, updated_at = ? WHERE linked_user_id = ?`
      ).bind(now, user.id),
      c.env.DB.prepare(
        `UPDATE telegram_link_codes SET used_at = ? WHERE user_id = ? AND used_at IS NULL`
      ).bind(now, user.id),
      c.env.DB.prepare(
        `UPDATE telegram_link_requests SET used_at = ? WHERE user_id = ? AND used_at IS NULL`
      ).bind(now, user.id),
    ]);

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'TELEGRAM_UNLINKED',
      targetType: 'users',
      targetId: user.id,
    });

    return c.json({ ok: true, linked: false });
  });

  return router;
}
