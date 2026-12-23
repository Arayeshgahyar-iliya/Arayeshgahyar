import {
  newUlid,
  nowUtcIso,
} from '../../db/client';
import {
  readJsonBody,
  requirePermission,
  writeAuditLog,
} from '../../security';
import {
  ensureNeighborhoodsTable,
  listNeighborhoods,
  normalizeIranCoords,
  normalizePersianNeighborhoodName,
} from '../../neighborhoods';
import type { AppContext } from '../../types';
import type { AdminRouter } from './shared';

export function registerAdminNeighborhoodRoutes(router: AdminRouter): void {
  // Dynamic Shiraz neighborhoods CRUD (Admin salons.manage / salons.edit & Owner)
  router.get('/neighborhoods', requirePermission('salons.view', 'salons.edit', 'salons.manage'), async (c: AppContext) => {
    const neighborhoods = await listNeighborhoods(c.env.DB, false);
    return c.json({ neighborhoods });
  });

  router.post('/neighborhoods', requirePermission('salons.edit', 'salons.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    await ensureNeighborhoodsTable(c.env.DB);
    const body = await readJsonBody(c);
    const name = String(body?.name ?? '').trim();
    if (name.length < 2 || name.length > 60) {
      return c.json(
        { error: 'invalid_name', message: 'نام محله باید بین ۲ تا ۶۰ کاراکتر باشد.' },
        400
      );
    }

    const existing = await c.env.DB.prepare(
      `SELECT id FROM shiraz_neighborhoods WHERE name = ?`
    )
      .bind(name)
      .first<{ id: string }>();

    if (existing) {
      return c.json(
        { error: 'duplicate_neighborhood', message: 'محله‌ای با این نام قبلاً ثبت شده است.' },
        409
      );
    }

    const coords = normalizeIranCoords(body?.lat, body?.lng);
    const sortOrderRaw = Number(body?.sortOrder);
    const sortOrder = Number.isFinite(sortOrderRaw)
      ? Math.max(0, Math.min(9999, Math.floor(sortOrderRaw)))
      : 100;
    const cityType = body?.cityType === 'nearby_city' ? 'nearby_city' : 'shiraz_neighborhood';
    const normalized = normalizePersianNeighborhoodName(name);
    const id = `nh-${newUlid().toLowerCase().slice(-10)}`;
    const now = nowUtcIso();

    try {
      await c.env.DB.prepare(
        `INSERT INTO shiraz_neighborhoods (id, name, lat, lng, sort_order, is_active, city_type, normalized_name, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
      )
        .bind(id, name, coords.lat, coords.lng, sortOrder, cityType, normalized, now, now)
        .run();
    } catch {
      await c.env.DB.prepare(
        `INSERT INTO shiraz_neighborhoods (id, name, lat, lng, sort_order, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
      )
        .bind(id, name, coords.lat, coords.lng, sortOrder, now, now)
        .run();
    }

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'NEIGHBORHOOD_CREATED',
      targetType: 'shiraz_neighborhoods',
      targetId: id,
      metadata: { name, lat: coords.lat, lng: coords.lng, sortOrder, cityType },
    });

    return c.json(
      {
        neighborhood: {
          id,
          name,
          lat: coords.lat,
          lng: coords.lng,
          sortOrder,
          isActive: true,
          cityType,
        },
      },
      201
    );
  });

  router.patch('/neighborhoods/:id', requirePermission('salons.edit', 'salons.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    await ensureNeighborhoodsTable(c.env.DB);
    const id = c.req.param('id') ?? '';

    const existing = await c.env.DB.prepare(
      `SELECT id, name, lat, lng, sort_order, is_active FROM shiraz_neighborhoods WHERE id = ?`
    )
      .bind(id)
      .first<{
        id: string;
        name: string;
        lat: number;
        lng: number;
        sort_order: number;
        is_active: number;
      }>();

    if (!existing) {
      return c.json({ error: 'not_found', message: 'محله مورد نظر یافت نشد.' }, 404);
    }

    const body = await readJsonBody(c);
    const nextName =
      typeof body?.name === 'string' && body.name.trim().length > 0 ? body.name.trim() : existing.name;
    if (nextName.length < 2 || nextName.length > 60) {
      return c.json(
        { error: 'invalid_name', message: 'نام محله باید بین ۲ تا ۶۰ کاراکتر باشد.' },
        400
      );
    }

    if (nextName !== existing.name) {
      const collision = await c.env.DB.prepare(
        `SELECT id FROM shiraz_neighborhoods WHERE name = ? AND id != ?`
      )
        .bind(nextName, id)
        .first<{ id: string }>();
      if (collision) {
        return c.json(
          { error: 'duplicate_neighborhood', message: 'محله دیگری با این نام وجود دارد.' },
          409
        );
      }
    }

    const nextCoords =
      body?.lat !== undefined || body?.lng !== undefined
        ? normalizeIranCoords(body?.lat ?? existing.lat, body?.lng ?? existing.lng)
        : normalizeIranCoords(existing.lat, existing.lng);

    const nextSortOrder =
      typeof body?.sortOrder === 'number' && Number.isFinite(body.sortOrder)
        ? Math.max(0, Math.min(9999, Math.floor(body.sortOrder)))
        : Number(existing.sort_order ?? 100);

    const nextActive =
      typeof body?.isActive === 'boolean' ? (body.isActive ? 1 : 0) : Number(existing.is_active);

    const now = nowUtcIso();
    const stmts = [
      c.env.DB.prepare(
        `UPDATE shiraz_neighborhoods
         SET name = ?, lat = ?, lng = ?, sort_order = ?, is_active = ?, updated_at = ?
         WHERE id = ?`
      ).bind(nextName, nextCoords.lat, nextCoords.lng, nextSortOrder, nextActive, now, id),
    ];

    if (nextName !== existing.name) {
      stmts.push(
        c.env.DB.prepare(
          `UPDATE salons SET neighborhood = ?, updated_at = ? WHERE neighborhood = ?`
        ).bind(nextName, now, existing.name)
      );
    }

    await c.env.DB.batch(stmts);

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'NEIGHBORHOOD_UPDATED',
      targetType: 'shiraz_neighborhoods',
      targetId: id,
      metadata: {
        previousName: existing.name,
        name: nextName,
        isActive: nextActive === 1,
      },
    });

    return c.json({
      neighborhood: {
        id,
        name: nextName,
        lat: nextCoords.lat,
        lng: nextCoords.lng,
        sortOrder: nextSortOrder,
        isActive: nextActive === 1,
      },
    });
  });

  router.delete('/neighborhoods/:id', requirePermission('salons.edit', 'salons.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    await ensureNeighborhoodsTable(c.env.DB);
    const id = c.req.param('id') ?? '';

    const existing = await c.env.DB.prepare(
      `SELECT id, name FROM shiraz_neighborhoods WHERE id = ?`
    )
      .bind(id)
      .first<{ id: string; name: string }>();

    if (!existing) {
      return c.json({ error: 'not_found', message: 'محله مورد نظر یافت نشد.' }, 404);
    }

    const used = await c.env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM salons WHERE neighborhood = ? AND deleted_at IS NULL`
    )
      .bind(existing.name)
      .first<{ cnt: number }>();

    if (Number(used?.cnt ?? 0) > 0) {
      return c.json(
        {
          error: 'neighborhood_in_use',
          message:
            'این محله در حال حاضر به یک یا چند آرایشگاه متصل است؛ ابتدا آن را غیرفعال کنید یا محله سالن‌ها را تغییر دهید.',
        },
        409
      );
    }

    await c.env.DB.prepare(`DELETE FROM shiraz_neighborhoods WHERE id = ?`).bind(id).run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'NEIGHBORHOOD_DELETED',
      targetType: 'shiraz_neighborhoods',
      targetId: id,
      metadata: { name: existing.name },
    });

    return c.json({ ok: true });
  });
}
