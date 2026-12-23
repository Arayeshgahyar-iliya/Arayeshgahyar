import {
  newUlid,
  nowUtcIso,
} from '../../db/client';
import {
  DEFAULT_MAINTENANCE_MESSAGE,
  DEFAULT_SITE_APPEARANCE,
  normalizeAppearanceInput,
  normalizePageStatesInput,
  readJsonBody,
  requireOwner,
  requirePermission,
  validateThemeColorsInput,
  sanitizeOptionalSocialUrl,
  writeAuditLog,
} from '../../security';
import type { AppContext } from '../../types';
import { hasPerm } from './shared';
import type { AdminRouter } from './shared';

export function registerAdminSettingsRoutes(router: AdminRouter): void {
  // Users status toggle (Admins cannot toggle Owner!)
  router.patch('/users/:id/toggle-active', requirePermission('users.manage', 'customers.manage'), async (c: AppContext) => {
    const actor = c.get('authUser')!;
    const targetId = c.req.param('id') ?? '';
    if (targetId === actor.id) {
      return c.json({ error: 'cannot_disable_self', message: 'نمی‌توانید حساب خودتان را غیرفعال کنید.' }, 400);
    }
    const target = await c.env.DB.prepare(`SELECT id, role, is_active FROM users WHERE id = ? AND deleted_at IS NULL`)
      .bind(targetId)
      .first<{ id: string; role: string; is_active: number }>();

    if (!target) return c.json({ error: 'not_found' }, 404);
    if (target.role === 'owner') {
      return c.json({ error: 'owner_protected', message: 'تغییر وضعیت مالک پلتفرم مجاز نیست.' }, 403);
    }
    if (target.role === 'admin' && actor.role !== 'owner') {
      return c.json({ error: 'only_owner_can_manage_admins', message: 'فقط مالک می‌تواند وضعیت مدیران را تغییر دهد.' }, 403);
    }

    const nextActive = target.is_active === 1 ? 0 : 1;
    const now = nowUtcIso();
    const stmts = [
      c.env.DB.prepare(`UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?`).bind(
        nextActive,
        now,
        targetId
      ),
    ];
    if (nextActive === 0) {
      stmts.push(
        c.env.DB.prepare(
          `UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`
        ).bind(now, targetId)
      );
    }
    await c.env.DB.batch(stmts);

    await writeAuditLog(c, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'USER_STATUS_TOGGLED',
      targetType: 'users',
      targetId,
      metadata: { isActive: nextActive === 1 },
    });

    return c.json({ ok: true, isActive: nextActive === 1 });
  });

  // Site settings & full appearance controls. Appearance (theme colors,
  // logo, texts, links) is owner-only: no admin, not even a full-permission
  // executive admin, may change it. Other general settings keep their
  // existing settings.manage / commissions.manage permissions.
  router.put('/settings', requirePermission('settings.manage', 'commissions.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const body = await readJsonBody(c);
    const now = nowUtcIso();

    if (body?.appearance !== undefined && user.role !== 'owner') {
      return c.json(
        {
          error: 'owner_only',
          message: 'تغییر ظاهر سایت فقط توسط مالک اصلی پلتفرم قابل انجام است.',
        },
        403
      );
    }
    if (
      body?.appearance &&
      typeof body.appearance === 'object' &&
      !Array.isArray(body.appearance) &&
      (body.appearance as Record<string, unknown>).themeColors !== undefined
    ) {
      const validation = validateThemeColorsInput(
        (body.appearance as Record<string, unknown>).themeColors
      );
      if (!validation.ok) {
        return c.json(
          { error: 'invalid_theme_color', field: validation.field, message: validation.message },
          400
        );
      }
    }

    const canSettings = hasPerm(user, 'settings.manage');
    const appearanceJson =
      user.role === 'owner' && body?.appearance !== undefined
        ? JSON.stringify(normalizeAppearanceInput(body.appearance))
        : null;

    await c.env.DB.prepare(
      `UPDATE site_settings
       SET platform_name = COALESCE(?, platform_name),
           city_label = COALESCE(?, city_label),
           support_telegram = COALESCE(?, support_telegram),
           store_bot_handle = COALESCE(?, store_bot_handle),
           support_email = COALESCE(?, support_email),
           instagram_handle = COALESCE(?, instagram_handle),
           bale_handle = COALESCE(?, bale_handle),
           eitaa_handle = COALESCE(?, eitaa_handle),
           rubika_handle = COALESCE(?, rubika_handle),
           free_registration_active = COALESCE(?, free_registration_active),
           women_section_notice = COALESCE(?, women_section_notice),
           announcement_text = COALESCE(?, announcement_text),
           show_announcement = COALESCE(?, show_announcement),
           default_commission_rate = COALESCE(?, default_commission_rate),
           appearance_json = COALESCE(?, appearance_json),
           updated_at = ?,
           updated_by = ?
       WHERE id = 'default'`
    )
      .bind(
        canSettings && body?.platformName ? String(body.platformName).trim().slice(0, 100) : null,
        canSettings && body?.cityLabel ? String(body.cityLabel).trim().slice(0, 100) : null,
        canSettings && body?.supportTelegram !== undefined
          ? sanitizeOptionalSocialUrl(body.supportTelegram, 'https://t.me')
          : null,
        canSettings && body?.storeBotHandle !== undefined
          ? sanitizeOptionalSocialUrl(body.storeBotHandle, 'https://t.me') ||
            'https://t.me/ArayeshgahyarStoreBot'
          : null,
        canSettings && body?.supportEmail !== undefined
          ? String(body.supportEmail).trim().slice(0, 200)
          : null,
        canSettings && body?.instagramHandle !== undefined
          ? sanitizeOptionalSocialUrl(body.instagramHandle, 'https://instagram.com')
          : null,
        canSettings && body?.baleHandle !== undefined
          ? sanitizeOptionalSocialUrl(body.baleHandle, 'https://ble.ir')
          : null,
        canSettings && body?.eitaaHandle !== undefined
          ? sanitizeOptionalSocialUrl(body.eitaaHandle, 'https://eitaa.com')
          : null,
        canSettings && body?.rubikaHandle !== undefined
          ? sanitizeOptionalSocialUrl(body.rubikaHandle, 'https://rubika.ir')
          : null,
        canSettings && typeof body?.freeRegistrationActive === 'boolean'
          ? body.freeRegistrationActive
            ? 1
            : 0
          : null,
        canSettings && body?.womenSectionNotice !== undefined
          ? String(body.womenSectionNotice).trim().slice(0, 200)
          : null,
        canSettings && body?.announcementText !== undefined
          ? String(body.announcementText).trim().slice(0, 300)
          : null,
        canSettings && typeof body?.showAnnouncement === 'boolean'
          ? body.showAnnouncement
            ? 1
            : 0
          : null,
        typeof body?.defaultCommissionRate === 'number'
          ? Math.max(0, Math.min(50, Math.floor(body.defaultCommissionRate)))
          : null,
        appearanceJson,
        now,
        user.id
      )
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'SITE_SETTINGS_UPDATED',
      targetType: 'site_settings',
      targetId: 'default',
      metadata: {
        updatedAppearance: Boolean(appearanceJson),
        ...(appearanceJson
          ? {
              actionDetail: 'SITE_APPEARANCE_UPDATED',
              themeColors: normalizeAppearanceInput(body?.appearance).themeColors,
            }
          : {}),
      },
    });

    return c.json({ ok: true });
  });

  // Reset full site appearance & site logo to factory defaults (owner only)
  router.delete('/settings/appearance', requireOwner(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const now = nowUtcIso();
    const prevAssets = await c.env.DB.prepare(
      `SELECT id, storage_key, storage_provider FROM site_branding_assets WHERE asset_role = 'site_logo' AND deleted_at IS NULL`
    ).all<{ id: string; storage_key: string; storage_provider: string }>();

    await c.env.DB.prepare(
      `UPDATE site_settings
       SET appearance_json = '{}',
           site_logo_url = '',
           updated_at = ?,
           updated_by = ?
       WHERE id = 'default'`
    )
      .bind(now, user.id)
      .run();

    for (const prev of prevAssets.results) {
      await c.env.DB.prepare(`UPDATE site_branding_assets SET deleted_at = ? WHERE id = ?`)
        .bind(now, prev.id)
        .run();
      if (prev.storage_provider === 'r2' && c.env.R2) {
        await c.env.R2.delete?.(prev.storage_key);
      }
    }

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'SITE_APPEARANCE_RESET',
      targetType: 'site_settings',
      targetId: 'default',
    });

    return c.json({ ok: true, appearance: DEFAULT_SITE_APPEARANCE, siteLogoUrl: '' });
  });

  // Page availability & site maintenance mode controls
  router.put('/page-controls', requirePermission('pages.manage', 'settings.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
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
      .bind(maintenanceMode, maintenanceMessage, JSON.stringify(pageStates), now, user.id)
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'SITE_PAGE_CONTROLS_UPDATED',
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

  // Notifications broadcast / targeted send
  router.post('/notifications/send', requirePermission('notifications.send'), async (c: AppContext) => {
    const actor = c.get('authUser')!;
    const body = await readJsonBody(c);
    const title = String(body?.title ?? '').trim();
    const text = String(body?.body ?? '').trim();
    const targetUserId = body?.userId ? String(body.userId).trim() : null;

    if (!title || !text) return c.json({ error: 'invalid_notification' }, 400);

    if (targetUserId) {
      await c.env.DB.prepare(
        `INSERT INTO notifications (id, user_id, channel, type, title, body, status, created_by)
         VALUES (?, ?, 'in_app', 'admin_message', ?, ?, 'sent', ?)`
      )
        .bind(newUlid(), targetUserId, title, text, actor.id)
        .run();
    } else {
      const usersRes = await c.env.DB.prepare(`SELECT id FROM users WHERE is_active = 1 AND deleted_at IS NULL LIMIT 200`).all<{ id: string }>();
      const stmts = usersRes.results.map((u) =>
        c.env.DB.prepare(
          `INSERT INTO notifications (id, user_id, channel, type, title, body, status, created_by)
           VALUES (?, ?, 'in_app', 'admin_broadcast', ?, ?, 'sent', ?)`
        ).bind(newUlid(), u.id, title, text, actor.id)
      );
      if (stmts.length > 0) await c.env.DB.batch(stmts);
    }

    return c.json({ ok: true }, 201);
  });
}
