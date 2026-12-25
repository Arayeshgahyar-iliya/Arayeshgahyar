import { Hono } from 'hono';
import { hashPassword, sha256Hex, timingSafeEqualStr } from '../auth';
import { syncUserPii } from '../pii';
import { newUlid, nowUtcIso } from '../db/client';
import { deleteSalonSafely } from '../db/salonDeletion';
import {
  CURRENT_POLICY_VERSION,
  DEFAULT_MAINTENANCE_MESSAGE,
  getBotProtectionConfig,
  normalizePageStatesInput,
  readJsonBody,
  requireOwner,
  writeAuditLog,
} from '../security';
import { ADMIN_PERMISSIONS, type AppContext, type AppVariables, type Env } from '../types';
import { telegramWebhookSecretToken } from './telegram/shared';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^09\d{9}$/;

function generateReadableTempPassword(length = 12): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#$%';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

// One-time bootstrap hash was removed after the first activation
// (2026-12-23); webhook management is owner-session only now.
const TELEGRAM_ACTIVATION_TOKEN_SHA256 = '';

async function telegramBotApi(
  env: Env,
  method: string,
  payload?: Record<string, unknown>
): Promise<{ ok: boolean; description?: string; result?: Record<string, unknown> }> {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return { ok: false, description: 'bot_token_not_configured' };
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload ?? {}),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    description?: string;
    result?: Record<string, unknown>;
  };
  return { ok: data.ok === true, description: data.description, result: data.result };
}

async function canManageTelegramWebhook(c: AppContext): Promise<boolean> {
  if (c.get('authUser')?.role === 'owner') return true;
  const presented = c.req.header('x-activation-token') ?? '';
  if (!TELEGRAM_ACTIVATION_TOKEN_SHA256 || presented.length < 32) return false;
  const hash = await sha256Hex(new TextEncoder().encode(presented));
  return timingSafeEqualStr(hash, TELEGRAM_ACTIVATION_TOKEN_SHA256);
}

export function buildOwnerRoutes(): Hono<{ Bindings: Env; Variables: AppVariables }> {
  const router = new Hono<{ Bindings: Env; Variables: AppVariables }>();

  // Registered before requireOwner so the one-time activation token works;
  // both routes still reject everyone except the owner / token holder and
  // never return the bot token or webhook secret.
  router.post('/telegram/webhook/activate', async (c: AppContext) => {
    if (!(await canManageTelegramWebhook(c))) {
      return c.json({ error: 'unauthorized' }, 401);
    }
    const secret = await telegramWebhookSecretToken(c.env);
    if (!c.env.TELEGRAM_BOT_TOKEN?.trim() || secret.length !== 64) {
      return c.json({ error: 'telegram_secrets_not_configured' }, 503);
    }
    const set = await telegramBotApi(c.env, 'setWebhook', {
      url: 'https://arayeshgahyar.ir/api/v1/telegram/webhook',
      secret_token: secret,
      max_connections: 40,
      allowed_updates: ['message', 'callback_query'],
    });
    if (!set.ok) {
      return c.json({ error: 'set_webhook_failed', description: set.description ?? null }, 502);
    }
    const info = await telegramBotApi(c.env, 'getWebhookInfo');
    await writeAuditLog(c, {
      actorUserId: c.get('authUser')?.id ?? null,
      actorRole: c.get('authUser')?.role ?? 'system',
      action: 'TELEGRAM_WEBHOOK_ACTIVATED',
      targetType: 'integrations',
      targetId: 'telegram_bot',
      metadata: { url: info.result?.url ?? null },
    }).catch(() => undefined);
    return c.json({
      ok: true,
      webhook: {
        url: info.result?.url ?? null,
        pendingUpdateCount: info.result?.pending_update_count ?? null,
        lastErrorMessage: info.result?.last_error_message ?? null,
        maxConnections: info.result?.max_connections ?? null,
      },
    });
  });

  router.get('/telegram/webhook/status', async (c: AppContext) => {
    if (!(await canManageTelegramWebhook(c))) {
      return c.json({ error: 'unauthorized' }, 401);
    }
    const info = await telegramBotApi(c.env, 'getWebhookInfo');
    if (!info.ok) {
      return c.json({ error: 'webhook_info_failed', description: info.description ?? null }, 502);
    }
    return c.json({
      ok: true,
      webhook: {
        url: info.result?.url ?? null,
        pendingUpdateCount: info.result?.pending_update_count ?? null,
        lastErrorDate: info.result?.last_error_date ?? null,
        lastErrorMessage: info.result?.last_error_message ?? null,
        maxConnections: info.result?.max_connections ?? null,
      },
    });
  });

  router.use('*', requireOwner());

  // Owner-only phased PII backfill: encrypt existing identity/address/card
  // rows in small batches. Idempotent; plaintext columns stay until every
  // read path is migrated, so logins/panels never break mid-migration.
  router.post('/pii-backfill', async (c: AppContext) => {
    const owner = c.get('authUser')!;
    const { syncUserPii: sync, encryptPii } = await import('../pii');
    const users = await c.env.DB.prepare(
      `SELECT id, email, phone, full_name FROM users
        WHERE deleted_at IS NULL AND (email_enc IS NULL OR phone_enc IS NULL OR full_name_enc IS NULL)
        LIMIT 100`
    ).all<{ id: string; email: string | null; phone: string | null; full_name: string }>()
      .catch(() => ({ results: [] as never[] }));
    for (const u of users.results)
      await sync(c.env.DB, c.env, u.id, { email: u.email, phone: u.phone, fullName: u.full_name });
    const addresses = await c.env.DB.prepare(
      `SELECT id, recipient_name, phone, address, postal_code FROM user_addresses
        WHERE deleted_at IS NULL AND address_enc IS NULL LIMIT 100`
    ).all<{ id: string; recipient_name: string; phone: string; address: string; postal_code: string | null }>()
      .catch(() => ({ results: [] as never[] }));
    for (const a of addresses.results) {
      await c.env.DB.prepare(
        `UPDATE user_addresses SET recipient_name_enc = ?, phone_enc = ?, address_enc = ?, postal_code_enc = ?, recipient_name = '', phone = '', address = '', postal_code = '' WHERE id = ?`
      ).bind(await encryptPii(c.env, a.recipient_name), await encryptPii(c.env, a.phone),
        await encryptPii(c.env, a.address), await encryptPii(c.env, a.postal_code), a.id)
        .run().catch(() => undefined);
    }
    const card = await c.env.DB.prepare(
      `SELECT card_number FROM site_settings WHERE id = 'default' AND card_number_enc IS NULL AND card_number != ''`
    ).first<{ card_number: string }>().catch(() => null);
    let cardMigrated = false;
    if (card?.card_number) {
      const enc = await encryptPii(c.env, card.card_number.replace(/\D/g, ''));
      if (enc) {
        await c.env.DB.prepare(
          `UPDATE site_settings SET card_number_enc = ?, card_number = '' WHERE id = 'default'`
        ).bind(enc).run();
        cardMigrated = true;
      }
    }
    await writeAuditLog(c, { actorUserId: owner.id, actorRole: 'owner',
      action: 'PII_BACKFILL_BATCH', targetType: 'users', targetId: owner.id,
      metadata: { users: users.results.length, addresses: addresses.results.length, cardMigrated } });
    return c.json({ ok: true, users: users.results.length,
      addresses: addresses.results.length, cardMigrated,
      done: users.results.length === 0 && addresses.results.length === 0,
      // Honest status: address/card plaintext is cleared by this
      // backfill; user email/phone/name plaintext remains until every
      // panel/search read path moves to encrypted columns.
      plaintextRemaining: 'users.email, users.phone, users.full_name' });
  });

  router.get('/dashboard', async (c: AppContext) => {
    try {
      const [
        userCounts,
        salonCounts,
        archivedSalonCount,
        apptCounts,
        orderStats,
        adminsRes,
        permsRes,
        flagsRes,
        integrationsRes,
        auditRes,
        telegramUsersRes,
        telegramUpdatesRes,
        settingsRow,
        topSalonsRes,
        revenueTrendRes,
        recentOrdersRes,
        salonsListRes,
        usersListRes,
        queueCountsRow,
      ] = await Promise.all([
        c.env.DB.prepare(`SELECT role, COUNT(*) AS cnt FROM users WHERE deleted_at IS NULL GROUP BY role`).all(),
        c.env.DB.prepare(
          `SELECT status, COUNT(*) AS cnt FROM salons WHERE deleted_at IS NULL AND COALESCE(is_archived, 0) = 0 GROUP BY status`
        ).all(),
        c.env.DB.prepare(
          `SELECT COUNT(*) AS cnt FROM salons WHERE deleted_at IS NULL AND COALESCE(is_archived, 0) = 1`
        ).first<{ cnt: number }>(),
        c.env.DB.prepare(`SELECT status, COUNT(*) AS cnt FROM appointments WHERE deleted_at IS NULL GROUP BY status`).all(),
        c.env.DB.prepare(
          `SELECT COUNT(*) AS count, COALESCE(SUM(total_price),0) AS gross,
                  COALESCE(SUM(platform_net_share),0) AS net_platform,
                  COALESCE(SUM(seller_payout),0) AS seller_payout
           FROM store_orders
           WHERE deleted_at IS NULL AND COALESCE(NULLIF(fulfillment_stage, ''), status) != 'canceled'`
        ).first(),
        c.env.DB.prepare(
          `SELECT id, email, phone, full_name, role, is_active, totp_enabled, last_login_at, created_at
           FROM users WHERE role = 'admin' AND deleted_at IS NULL ORDER BY created_at DESC`
        ).all(),
        c.env.DB.prepare(`SELECT user_id, permission, granted_at FROM admin_permissions`).all<{
          user_id: string;
          permission: string;
          granted_at: string;
        }>(),
        c.env.DB.prepare(`SELECT key, label_fa, description, is_enabled, updated_at FROM feature_flags ORDER BY key ASC`).all(),
        c.env.DB.prepare(`SELECT provider, display_name, status, public_config_json, updated_at FROM integrations ORDER BY provider ASC`).all(),
        c.env.DB.prepare(`SELECT id, actor_user_id, actor_role, action, target_type, target_id, metadata_json, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 100`).all(),
        c.env.DB.prepare(`SELECT telegram_user_id, username, first_name, linked_user_id, is_blocked, broadcast_opt_out, created_at, updated_at FROM telegram_users ORDER BY created_at DESC LIMIT 50`).all(),
        c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM telegram_updates`).first<{ cnt: number }>(),
        c.env.DB.prepare(`SELECT default_commission_rate FROM site_settings WHERE id = 'default'`).first<{
          default_commission_rate: number;
        }>(),
        c.env.DB.prepare(
          `SELECT s.id, s.slug, s.name, s.neighborhood, s.status, COALESCE(s.is_archived, 0) AS is_archived,
                  s.is_verified, s.rating,
                  (SELECT COUNT(*) FROM appointments a WHERE a.salon_id = s.id AND a.deleted_at IS NULL) AS appointment_count
           FROM salons s
           WHERE s.deleted_at IS NULL
           ORDER BY appointment_count DESC, s.rating DESC
           LIMIT 8`
        ).all(),
        c.env.DB.prepare(
          `SELECT substr(created_at, 1, 10) AS day,
                  COUNT(*) AS order_count,
                  COALESCE(SUM(total_price), 0) AS gross,
                  COALESCE(SUM(platform_net_share), 0) AS net_platform
           FROM store_orders
           WHERE deleted_at IS NULL AND COALESCE(NULLIF(fulfillment_stage, ''), status) != 'canceled'
           GROUP BY substr(created_at, 1, 10)
           ORDER BY day DESC
           LIMIT 14`
        ).all(),
        c.env.DB.prepare(
          `SELECT id, order_code, product_name, quantity, unit_price, total_price,
                  supply_type, commission_rate, commission_amount, platform_net_share, seller_payout,
                  seller_salon_id, seller_name, customer_name, customer_phone, delivery_address,
                  delivery_method, channel, payment_status,
                  COALESCE(NULLIF(fulfillment_stage, ''), status) AS status,
                  tracking_note, tracking_code_post, rejection_reason, created_at
           FROM store_orders
           WHERE deleted_at IS NULL
           ORDER BY created_at DESC
           LIMIT 60`
        ).all(),
        c.env.DB.prepare(
          `SELECT id, slug, name, neighborhood, status, COALESCE(is_archived, 0) AS is_archived,
                  archived_at, is_verified, is_open, phone, owner_user_id, created_at
           FROM salons
           WHERE deleted_at IS NULL
           ORDER BY COALESCE(is_archived, 0) ASC, created_at DESC
           LIMIT 100`
        ).all(),
        c.env.DB.prepare(
          `SELECT id, email, phone, full_name, role, salon_id, is_active, totp_enabled, email_verified_at, last_login_at, created_at
           FROM users
           WHERE deleted_at IS NULL AND role != 'owner'
           ORDER BY created_at DESC
           LIMIT 200`
        ).all(),
        c.env.DB.prepare(
          `SELECT
             (SELECT COUNT(*) FROM partner_applications WHERE deleted_at IS NULL AND status = 'pending') AS pending_partners,
             (SELECT COUNT(*) FROM complaints WHERE deleted_at IS NULL AND status IN ('new', 'investigating')) AS open_complaints,
             (SELECT COUNT(*) FROM contact_messages WHERE deleted_at IS NULL AND is_read = 0) AS unread_messages,
             (SELECT COUNT(*) FROM store_orders WHERE deleted_at IS NULL AND COALESCE(NULLIF(fulfillment_stage, ''), status) = 'pending') AS pending_orders`
        ).first<{
          pending_partners: number;
          open_complaints: number;
          unread_messages: number;
          pending_orders: number;
        }>(),
      ]);

      const permsByAdmin = new Map<string, string[]>();
      for (const p of permsRes.results) {
        const list = permsByAdmin.get(p.user_id) ?? [];
        list.push(p.permission);
        permsByAdmin.set(p.user_id, list);
      }

      const admins = adminsRes.results.map((a) => ({
        ...a,
        permissions: permsByAdmin.get(String(a.id)) ?? [],
      }));

      const botCfg = getBotProtectionConfig(c.env);
      return c.json({
        health: {
          dbOk: true,
          r2Bound: Boolean(c.env.R2),
          storageProvider: c.env.R2 ? 'r2' : 'd1',
          storageReady: true,
          kvBound: Boolean(c.env.KV),
          environment: c.env.ENVIRONMENT,
          botProtectionMode: botCfg.mode,
          turnstileConfigured: botCfg.mode === 'turnstile',
          policyVersion: CURRENT_POLICY_VERSION,
          availablePermissions: ADMIN_PERMISSIONS,
        },
        stats: {
          usersByRole: userCounts.results,
          salonsByStatus: salonCounts.results,
          archivedSalonsCount: Number(archivedSalonCount?.cnt ?? 0),
          appointmentsByStatus: apptCounts.results,
          orders: orderStats,
          telegramUpdatesCount: telegramUpdatesRes?.cnt ?? 0,
          defaultCommissionRate: Number(settingsRow?.default_commission_rate ?? 12),
          pendingPartnersCount: Number(queueCountsRow?.pending_partners ?? 0),
          openComplaintsCount: Number(queueCountsRow?.open_complaints ?? 0),
          unreadMessagesCount: Number(queueCountsRow?.unread_messages ?? 0),
          pendingOrdersCount: Number(queueCountsRow?.pending_orders ?? 0),
        },
        admins,
        featureFlags: flagsRes.results,
        integrations: integrationsRes.results,
        auditLogs: auditRes.results,
        telegramUsers: telegramUsersRes.results,
        topSalons: topSalonsRes.results,
        revenueTrend: revenueTrendRes.results,
        recentOrders: recentOrdersRes.results,
        salonsOverview: salonsListRes.results,
        customersOverview: usersListRes.results,
      });
    } catch (err) {
      console.error('Owner dashboard error:', err instanceof Error ? err.name : 'unknown');
      const msg = err instanceof Error ? err.message : String(err);
      if (/no such column|no such table/i.test(msg)) {
        return c.json(
          {
            error: 'db_migration_required',
            message:
              'ساختار پایگاه داده سرور هنوز به‌روزرسانی نشده است. لطفاً ابتدا مهاجرت‌های جدید پایگاه داده را روی سرور اجرا کنید.',
          },
          500
        );
      }
      throw err;
    }
  });

  // Update platform commission rate (0% to 50%)
  router.put('/commission', async (c: AppContext) => {
    const owner = c.get('authUser')!;
    const body = await readJsonBody(c);
    const rate = Number(body?.defaultCommissionRate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 50) {
      return c.json(
        { error: 'invalid_commission', message: 'نرخ کمیسیون باید عددی بین ۰ تا ۵۰ درصد باشد.' },
        400
      );
    }
    const cleanRate = Math.floor(rate);
    const applyToExisting = body?.applyToExistingPartnerProducts === true;
    const now = nowUtcIso();

    const stmts = [
      c.env.DB.prepare(
        `UPDATE site_settings SET default_commission_rate = ?, updated_at = ?, updated_by = ? WHERE id = 'default'`
      ).bind(cleanRate, now, owner.id),
    ];

    if (applyToExisting) {
      stmts.push(
        c.env.DB.prepare(
          `UPDATE products SET commission_rate = ?, updated_at = ? WHERE supply_type = 'partner' AND deleted_at IS NULL`
        ).bind(cleanRate, now)
      );
    }

    await c.env.DB.batch(stmts);
    await writeAuditLog(c, {
      actorUserId: owner.id,
      actorRole: 'owner',
      action: 'OWNER_UPDATED_COMMISSION_RATE',
      targetType: 'site_settings',
      targetId: 'default',
      metadata: { defaultCommissionRate: cleanRate, applyToExisting },
    });

    return c.json({ ok: true, defaultCommissionRate: cleanRate });
  });

  // Filterable audit logs
  router.get('/audit-logs', async (c: AppContext) => {
    const action = (c.req.query('action') ?? '').trim();
    const actorRole = (c.req.query('actorRole') ?? '').trim();
    const q = (c.req.query('q') ?? '').trim();
    const limit = Math.max(10, Math.min(200, Number(c.req.query('limit') ?? 100) || 100));

    const where: string[] = [];
    const binds: (string | number)[] = [];
    if (action) {
      where.push(`action LIKE ?`);
      binds.push(`%${action}%`);
    }
    if (actorRole) {
      where.push(`actor_role = ?`);
      binds.push(actorRole);
    }
    if (q) {
      where.push(`(action LIKE ? OR target_type LIKE ? OR COALESCE(target_id,'') LIKE ? OR COALESCE(metadata_json,'') LIKE ?)`);
      const like = `%${q}%`;
      binds.push(like, like, like, like);
    }

    const sql = `SELECT id, actor_user_id, actor_role, action, target_type, target_id, metadata_json, created_at FROM audit_logs ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC LIMIT ?`;
    binds.push(limit);

    const rows = await c.env.DB.prepare(sql).bind(...binds).all();
    return c.json({ auditLogs: rows.results });
  });

  // Supervise all platform orders
  router.get('/orders', async (c: AppContext) => {
    const statusFilter = (c.req.query('status') ?? '').trim();
    const where = ['deleted_at IS NULL'];
    const binds: (string | number)[] = [];
    if (statusFilter) {
      where.push(`COALESCE(NULLIF(fulfillment_stage, ''), status) = ?`);
      binds.push(statusFilter);
    }

    const res = await c.env.DB.prepare(
      `SELECT id, order_code, order_group_id, product_id, product_name, quantity,
              unit_price, total_price, supply_type, commission_rate, commission_amount,
              platform_net_share, seller_payout, seller_salon_id, seller_name,
              customer_name, customer_phone, delivery_address, delivery_method,
              channel, payment_status,
              COALESCE(NULLIF(fulfillment_stage, ''), status) AS status,
              tracking_note, tracking_code_post, rejection_reason, created_at
       FROM store_orders
       WHERE ${where.join(' AND ')}
       ORDER BY created_at DESC
       LIMIT 200`
    )
      .bind(...binds)
      .all();

    return c.json({ orders: res.results });
  });

  // Create new Admin with specific granular permissions (never Owner!)
  router.post('/admins', async (c: AppContext) => {
    const owner = c.get('authUser')!;
    const body = await readJsonBody(c);
    const fullName = String(body?.full_name ?? '').trim();
    const email = String(body?.email ?? '').trim().toLowerCase();
    const phone = String(body?.phone ?? '').trim();
    const password = String(body?.password ?? '');
    const rawPerms = Array.isArray(body?.permissions) ? body!.permissions.map(String) : [];
    const permissions = rawPerms.filter((p) =>
      (ADMIN_PERMISSIONS as readonly string[]).includes(p)
    );

    if (fullName.length < 2 || !EMAIL_RE.test(email) || !PHONE_RE.test(phone) || password.length < 10) {
      return c.json({ error: 'invalid_input', message: 'مشخصات مدیر یا رمز عبور معتبر نیست.' }, 400);
    }

    const exists = await c.env.DB.prepare(
      `SELECT id FROM users WHERE (email = ? OR phone = ?) AND deleted_at IS NULL`
    )
      .bind(email, phone)
      .first<{ id: string }>();

    if (exists) {
      return c.json({ error: 'account_exists', message: 'ایمیل یا شماره تماس قبلاً ثبت شده است.' }, 409);
    }

    const id = newUlid();
    const now = nowUtcIso();
    const passwordHash = await hashPassword(password, c.env.SESSION_PEPPER);

    const stmts = [
      c.env.DB.prepare(
        `INSERT INTO users (id, email, password_hash, phone, full_name, role, email_verified_at, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'admin', NULL, 1, ?, ?)`
      ).bind(id, email, passwordHash, phone, fullName, now, now),
    ];

    for (const perm of permissions) {
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO admin_permissions (user_id, permission, granted_by, granted_at) VALUES (?, ?, ?, ?)`
        ).bind(id, perm, owner.id, now)
      );
    }

    await c.env.DB.batch(stmts);
    await syncUserPii(c.env.DB, c.env, id, { email, phone, fullName });
    await writeAuditLog(c, {
      actorUserId: owner.id,
      actorRole: 'owner',
      action: 'OWNER_CREATED_ADMIN',
      targetType: 'users',
      targetId: id,
      metadata: { email, permissions },
    });

    return c.json({ id, email, full_name: fullName, role: 'admin', permissions }, 201);
  });

  router.put('/admins/:userId/permissions', async (c: AppContext) => {
    const owner = c.get('authUser')!;
    const targetId = c.req.param('userId') ?? '';
    const body = await readJsonBody(c);
    const rawPerms = Array.isArray(body?.permissions) ? body!.permissions.map(String) : [];
    const permissions = rawPerms.filter((p) =>
      (ADMIN_PERMISSIONS as readonly string[]).includes(p)
    );

    const target = await c.env.DB.prepare(
      `SELECT id, role FROM users WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(targetId)
      .first<{ id: string; role: string }>();

    if (!target) return c.json({ error: 'not_found' }, 404);
    if (target.role !== 'admin') {
      return c.json({ error: 'not_an_admin', message: 'مجوزها فقط برای نقش مدیر قابل تنظیم است.' }, 400);
    }

    const now = nowUtcIso();
    const stmts = [c.env.DB.prepare(`DELETE FROM admin_permissions WHERE user_id = ?`).bind(targetId)];
    for (const perm of permissions) {
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO admin_permissions (user_id, permission, granted_by, granted_at) VALUES (?, ?, ?, ?)`
        ).bind(targetId, perm, owner.id, now)
      );
    }

    await c.env.DB.batch(stmts);
    await writeAuditLog(c, {
      actorUserId: owner.id,
      actorRole: 'owner',
      action: 'OWNER_UPDATED_ADMIN_PERMISSIONS',
      targetType: 'users',
      targetId,
      metadata: { permissions },
    });

    return c.json({ ok: true, permissions });
  });

  router.delete('/admins/:userId', async (c: AppContext) => {
    const owner = c.get('authUser')!;
    const targetId = c.req.param('userId') ?? '';
    if (!targetId || targetId === owner.id) {
      return c.json({ error: 'invalid_target', message: 'امکان حذف این حساب وجود ندارد.' }, 400);
    }

    const target = await c.env.DB.prepare(
      `SELECT id, email, role FROM users WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(targetId)
      .first<{ id: string; email: string | null; role: string }>();

    if (!target) return c.json({ error: 'not_found' }, 404);
    if (target.role !== 'admin') {
      return c.json({ error: 'not_an_admin', message: 'فقط حساب‌های مدیر از این بخش قابل حذف هستند.' }, 400);
    }

    const now = nowUtcIso();
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE users SET deleted_at = ?, is_active = 0, updated_at = ? WHERE id = ?`
      ).bind(now, now, targetId),
      c.env.DB.prepare(`DELETE FROM admin_permissions WHERE user_id = ?`).bind(targetId),
      c.env.DB.prepare(
        `UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`
      ).bind(now, targetId),
    ]);

    await writeAuditLog(c, {
      actorUserId: owner.id,
      actorRole: 'owner',
      action: 'OWNER_REMOVED_ADMIN',
      targetType: 'users',
      targetId,
      metadata: { email: target.email },
    });

    return c.json({ ok: true });
  });

  router.patch('/feature-flags/:key', async (c: AppContext) => {
    const owner = c.get('authUser')!;
    const key = c.req.param('key') ?? '';
    const body = await readJsonBody(c);
    const isEnabled = body?.isEnabled === true ? 1 : 0;

    const res = await c.env.DB.prepare(
      `UPDATE feature_flags SET is_enabled = ?, updated_by = ?, updated_at = ? WHERE key = ?`
    )
      .bind(isEnabled, owner.id, nowUtcIso(), key)
      .run();

    if (res.meta.changes === 0) return c.json({ error: 'flag_not_found' }, 404);

    await writeAuditLog(c, {
      actorUserId: owner.id,
      actorRole: 'owner',
      action: 'OWNER_TOGGLED_FEATURE_FLAG',
      targetType: 'feature_flags',
      targetId: key,
      metadata: { isEnabled: isEnabled === 1 },
    });

    return c.json({ ok: true, key, isEnabled: isEnabled === 1 });
  });

  router.patch('/integrations/:provider', async (c: AppContext) => {
    const owner = c.get('authUser')!;
    const provider = c.req.param('provider') ?? '';
    const body = await readJsonBody(c);
    const status = ['disabled', 'pending_approval', 'active'].includes(String(body?.status ?? ''))
      ? String(body?.status)
      : 'disabled';
    const now = nowUtcIso();

    const res = await c.env.DB.prepare(
      `UPDATE integrations
       SET status = ?,
           approved_by = CASE WHEN ? = 'active' THEN ? ELSE approved_by END,
           approved_at = CASE WHEN ? = 'active' THEN ? ELSE approved_at END,
           updated_by = ?,
           updated_at = ?
       WHERE provider = ?`
    )
      .bind(status, status, owner.id, status, now, owner.id, now, provider)
      .run();

    if (res.meta.changes === 0) return c.json({ error: 'integration_not_found' }, 404);

    await writeAuditLog(c, {
      actorUserId: owner.id,
      actorRole: 'owner',
      action: 'OWNER_UPDATED_INTEGRATION',
      targetType: 'integrations',
      targetId: provider,
      metadata: { status },
    });

    return c.json({ ok: true, provider, status });
  });

  router.put('/page-controls', async (c: AppContext) => {
    const owner = c.get('authUser')!;
    const body = await readJsonBody(c);
    const maintenanceMode = body?.maintenanceMode === true ? 1 : 0;
    const rawMsg =
      typeof body?.maintenanceMessage === 'string' ? body.maintenanceMessage.trim().slice(0, 400) : '';
    const maintenanceMessage = rawMsg || DEFAULT_MAINTENANCE_MESSAGE;
    const pageStates = normalizePageStatesInput(body?.pageStates);
    const now = nowUtcIso();

    await c.env.DB.prepare(
      `UPDATE site_settings
       SET maintenance_mode = ?,
           maintenance_message = ?,
           page_states_json = ?,
           updated_at = ?,
           updated_by = ?
       WHERE id = 'default'`
    )
      .bind(maintenanceMode, maintenanceMessage, JSON.stringify(pageStates), now, owner.id)
      .run();

    await writeAuditLog(c, {
      actorUserId: owner.id,
      actorRole: 'owner',
      action: 'OWNER_UPDATED_PAGE_CONTROLS',
      targetType: 'site_settings',
      targetId: 'default',
      metadata: {
        maintenanceMode: maintenanceMode === 1,
        disabledPages: Object.entries(pageStates)
          .filter(([, v]) => v?.enabled === false)
          .map(([k]) => k),
      },
    });

    return c.json({
      ok: true,
      maintenanceMode: maintenanceMode === 1,
      maintenanceMessage,
      pageStates,
    });
  });

  // Owner Delete Salon (supports safe soft-delete or permanent hard-delete if no historical records exist)
  router.delete('/salons/:id', async (c: AppContext) => {
    const owner = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const mode = c.req.query('mode') === 'permanent' ? 'permanent' : 'soft';

    const result = await deleteSalonSafely(c.env.DB, id, mode);
    if (!result.ok) {
      return c.json(
        { error: result.code, message: result.message, ...(result.counts ? { counts: result.counts } : {}) },
        result.code === 'not_found' ? 404 : 409
      );
    }

    await writeAuditLog(c, {
      actorUserId: owner.id,
      actorRole: 'owner',
      action: result.mode === 'permanent' ? 'OWNER_SALON_DELETED_PERMANENT' : 'OWNER_SALON_DELETED',
      targetType: 'salons',
      targetId: result.salonId,
      metadata: { name: result.salonName, mode: result.mode },
    });

    return c.json(result);
  });

  // Owner-only: Detailed SAFE user inspection (never returns password_hash, totp_secret_enc, or raw tokens)
  router.get('/users/:id/details', async (c: AppContext) => {
    const targetId = c.req.param('id') ?? '';
    const userRow = await c.env.DB.prepare(
      `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.salon_id,
              s.name AS salon_name, u.is_active, u.totp_enabled,
              u.email_verified_at, u.phone_verified_at, u.failed_login_count,
              u.locked_until, u.password_changed_at, u.last_login_at,
              u.created_at, u.updated_at,
              CASE WHEN u.password_hash IS NOT NULL AND length(u.password_hash) > 0 THEN 1 ELSE 0 END AS has_password
       FROM users u
       LEFT JOIN salons s ON s.id = u.salon_id
       WHERE u.id = ? AND u.deleted_at IS NULL`
    )
      .bind(targetId)
      .first<Record<string, unknown>>();

    if (!userRow) {
      return c.json({ error: 'not_found', message: 'کاربر موردنظر یافت نشد.' }, 404);
    }

    const now = nowUtcIso();
    const [sessionsCount, apptsCount, ordersCount, complaintsCount, permsRes] = await Promise.all([
      c.env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?`
      )
        .bind(targetId, now)
        .first<{ cnt: number }>(),
      c.env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM appointments WHERE customer_user_id = ? AND deleted_at IS NULL`
      )
        .bind(targetId)
        .first<{ cnt: number }>(),
      c.env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM store_orders WHERE customer_user_id = ? AND deleted_at IS NULL`
      )
        .bind(targetId)
        .first<{ cnt: number }>(),
      c.env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM complaints WHERE sender_user_id = ? AND deleted_at IS NULL`
      )
        .bind(targetId)
        .first<{ cnt: number }>(),
      c.env.DB.prepare(`SELECT permission FROM admin_permissions WHERE user_id = ?`)
        .bind(targetId)
        .all<{ permission: string }>(),
    ]);

    const owner = c.get('authUser')!;
    await writeAuditLog(c, {
      actorUserId: owner.id,
      actorRole: 'owner',
      action: 'OWNER_VIEWED_USER_PROFILE',
      targetType: 'users',
      targetId,
    });

    return c.json({
      user: {
        ...userRow,
        active_sessions_count: Number(sessionsCount?.cnt ?? 0),
        appointments_count: Number(apptsCount?.cnt ?? 0),
        orders_count: Number(ordersCount?.cnt ?? 0),
        complaints_count: Number(complaintsCount?.cnt ?? 0),
        permissions: (permsRes.results ?? []).map((p) => p.permission),
      },
    });
  });

  // Owner-only: Generate a random one-time temporary password (never reveals old password or accepts owner-chosen permanent passwords)
  router.post('/users/:id/reset-password', async (c: AppContext) => {
    const owner = c.get('authUser')!;
    const targetId = c.req.param('id') ?? '';

    if (targetId === owner.id) {
      return c.json(
        {
          error: 'self_reset_redirect',
          message: 'برای تغییر رمز عبور خودتان از بخش «حساب کاربری > رمز عبور و امنیت» استفاده کنید.',
        },
        400
      );
    }

    const target = await c.env.DB.prepare(
      `SELECT id, role, full_name FROM users WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(targetId)
      .first<{ id: string; role: string; full_name: string }>();

    if (!target) {
      return c.json({ error: 'not_found', message: 'کاربر موردنظر یافت نشد.' }, 404);
    }
    if (target.role === 'owner') {
      return c.json({ error: 'forbidden', message: 'تغییر رمز حساب مالک اصلی از این مسیر مجاز نیست.' }, 403);
    }

    const nextPassword = generateReadableTempPassword(14);
    const now = nowUtcIso();
    const passwordHash = await hashPassword(nextPassword, c.env.SESSION_PEPPER);

    const activeSessionsRow = await c.env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ? AND revoked_at IS NULL`
    )
      .bind(targetId)
      .first<{ cnt: number }>();

    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE users
         SET password_hash = ?, password_changed_at = ?, failed_login_count = 0, locked_until = NULL, updated_at = ?
         WHERE id = ?`
      ).bind(passwordHash, now, now, targetId),
      c.env.DB.prepare(
        `UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`
      ).bind(now, targetId),
      c.env.DB.prepare(
        `INSERT INTO notifications (id, user_id, channel, type, title, body, status, created_at)
         VALUES (?, ?, 'in_app', 'security_alert', ?, ?, 'sent', ?)`
      ).bind(
        newUlid(),
        targetId,
        'صدور رمز موقت امن توسط مدیریت سامانه',
        'یک رمز عبور موقت برای بازیابی حساب شما صادر شد و تمام نشست‌های قبلی بسته شدند. لطفاً بلافاصله پس از ورود، از بخش امنیت حساب رمز شخصی جدیدی انتخاب کنید.',
        now
      ),
    ]);

    await writeAuditLog(c, {
      actorUserId: owner.id,
      actorRole: 'owner',
      action: 'OWNER_USER_PASSWORD_RESET',
      targetType: 'users',
      targetId,
      metadata: {
        mode: 'generated_temp',
        revokedSessions: Number(activeSessionsRow?.cnt ?? 0),
      },
    });

    return c.json({
      ok: true,
      mode: 'generated_temp',
      temporaryPassword: nextPassword,
      revokedSessions: Number(activeSessionsRow?.cnt ?? 0),
    });
  });

  // Owner-only: Force logout all active sessions of a user
  router.post('/users/:id/revoke-sessions', async (c: AppContext) => {
    const owner = c.get('authUser')!;
    const targetId = c.req.param('id') ?? '';
    if (targetId === owner.id) {
      return c.json({ error: 'cannot_revoke_self', message: 'نشست فعلی خودتان از این بخش لغو نمی‌شود.' }, 400);
    }

    const target = await c.env.DB.prepare(`SELECT id, role FROM users WHERE id = ? AND deleted_at IS NULL`)
      .bind(targetId)
      .first<{ id: string; role: string }>();
    if (!target) {
      return c.json({ error: 'not_found', message: 'کاربر موردنظر یافت نشد.' }, 404);
    }

    const now = nowUtcIso();
    const res = await c.env.DB.prepare(
      `UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`
    )
      .bind(now, targetId)
      .run();

    await writeAuditLog(c, {
      actorUserId: owner.id,
      actorRole: 'owner',
      action: 'OWNER_USER_SESSIONS_REVOKED',
      targetType: 'users',
      targetId,
      metadata: { revokedSessions: Number(res.meta.changes ?? 0) },
    });

    return c.json({ ok: true, revokedSessions: Number(res.meta.changes ?? 0) });
  });

  // Owner-only: Reset lost 2FA (clears totp_secret_enc and disables totp_enabled)
  router.post('/users/:id/reset-2fa', async (c: AppContext) => {
    const owner = c.get('authUser')!;
    const targetId = c.req.param('id') ?? '';
    if (targetId === owner.id) {
      return c.json({ error: 'self_reset_redirect', message: 'مدیریت ورود دومرحله‌ای خودتان در بخش حساب کاربری انجام می‌شود.' }, 400);
    }

    const target = await c.env.DB.prepare(
      `SELECT id, role, totp_enabled FROM users WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(targetId)
      .first<{ id: string; role: string; totp_enabled: number }>();
    if (!target) {
      return c.json({ error: 'not_found', message: 'کاربر موردنظر یافت نشد.' }, 404);
    }
    if (target.role === 'owner') {
      return c.json({ error: 'forbidden', message: 'بازنشانی ورود دومرحله‌ای مالک اصلی از این مسیر مجاز نیست.' }, 403);
    }

    const now = nowUtcIso();
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE users SET totp_enabled = 0, totp_secret_enc = NULL, otp_2fa_enabled = 0, updated_at = ? WHERE id = ?`
      ).bind(now, targetId),
      c.env.DB.prepare(`DELETE FROM totp_recovery_codes WHERE user_id = ?`).bind(targetId),
      c.env.DB.prepare(
        `UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`
      ).bind(now, targetId),
      c.env.DB.prepare(
        `INSERT INTO notifications (id, user_id, channel, type, title, body, status, created_at)
         VALUES (?, ?, 'in_app', 'security_alert', ?, ?, 'sent', ?)`
      ).bind(
        newUlid(),
        targetId,
        'بازنشانی ورود دومرحله‌ای حساب',
        'ورود دومرحله‌ای حساب شما توسط مالک سامانه بازنشانی شد. لطفاً در اولین ورود دوباره آن را فعال کنید.',
        now
      ),
    ]);

    await writeAuditLog(c, {
      actorUserId: owner.id,
      actorRole: 'owner',
      action: 'OWNER_USER_2FA_RESET',
      targetType: 'users',
      targetId,
      metadata: { wasEnabled: target.totp_enabled === 1 },
    });

    return c.json({ ok: true });
  });

  // Owner-only: Activate / Suspend user account (revokes active sessions when suspending)
  router.patch('/users/:id/status', async (c: AppContext) => {
    const owner = c.get('authUser')!;
    const targetId = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const isActive = body?.isActive === true ? 1 : 0;

    if (targetId === owner.id) {
      return c.json({ error: 'cannot_suspend_self', message: 'امکان مسدود کردن حساب مالک اصلی وجود ندارد.' }, 400);
    }

    const target = await c.env.DB.prepare(`SELECT id, role, is_active FROM users WHERE id = ? AND deleted_at IS NULL`)
      .bind(targetId)
      .first<{ id: string; role: string; is_active: number }>();
    if (!target) {
      return c.json({ error: 'not_found', message: 'کاربر موردنظر یافت نشد.' }, 404);
    }
    if (target.role === 'owner') {
      return c.json({ error: 'forbidden', message: 'تغییر وضعیت مالک اصلی مجاز نیست.' }, 403);
    }

    const now = nowUtcIso();
    const stmts = [
      c.env.DB.prepare(`UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?`).bind(
        isActive,
        now,
        targetId
      ),
    ];
    if (isActive === 0) {
      stmts.push(
        c.env.DB.prepare(`UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`).bind(
          now,
          targetId
        )
      );
    }

    await c.env.DB.batch(stmts);
    await writeAuditLog(c, {
      actorUserId: owner.id,
      actorRole: 'owner',
      action: isActive === 1 ? 'OWNER_USER_ACTIVATED' : 'OWNER_USER_SUSPENDED',
      targetType: 'users',
      targetId,
      metadata: { previousActive: target.is_active === 1, nextActive: isActive === 1 },
    });

    return c.json({ ok: true, isActive: isActive === 1 });
  });

  return router;
}
