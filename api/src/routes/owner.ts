import { Hono } from 'hono';
import { hashPassword } from '../auth';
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

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^09\d{9}$/;

export function buildOwnerRoutes(): Hono<{ Bindings: Env; Variables: AppVariables }> {
  const router = new Hono<{ Bindings: Env; Variables: AppVariables }>();
  router.use('*', requireOwner());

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
        c.env.DB.prepare(`SELECT * FROM feature_flags ORDER BY key ASC`).all(),
        c.env.DB.prepare(`SELECT * FROM integrations ORDER BY provider ASC`).all(),
        c.env.DB.prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100`).all(),
        c.env.DB.prepare(`SELECT * FROM telegram_users ORDER BY created_at DESC LIMIT 50`).all(),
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
           LIMIT 100`
        ).all(),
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
      console.error('Owner dashboard error:', err);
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

    const sql = `SELECT * FROM audit_logs ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC LIMIT ?`;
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

    if (fullName.length < 2 || !EMAIL_RE.test(email) || !PHONE_RE.test(phone) || password.length < 8) {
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
    const passwordHash = await hashPassword(password);

    const stmts = [
      c.env.DB.prepare(
        `INSERT INTO users (id, email, password_hash, phone, full_name, role, email_verified_at, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'admin', ?, 1, ?, ?)`
      ).bind(id, email, passwordHash, phone, fullName, now, now, now),
    ];

    for (const perm of permissions) {
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO admin_permissions (user_id, permission, granted_by, granted_at) VALUES (?, ?, ?, ?)`
        ).bind(id, perm, owner.id, now)
      );
    }

    await c.env.DB.batch(stmts);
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

  return router;
}
