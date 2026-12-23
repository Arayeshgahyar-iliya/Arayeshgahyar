import type { D1DatabaseLike } from './client';
import { newUlid, nowUtcIso } from './client';
import type { AuthUser, SalonMemberRole, SalonMembershipInfo } from '../types';

export async function getUserSalonMemberships(
  db: D1DatabaseLike,
  userId: string
): Promise<SalonMembershipInfo[]> {
  try {
    const [memRes, ownerSalonsRes, barberRes] = await Promise.all([
      db
        .prepare(
          `SELECT sm.salon_id, s.slug AS salon_slug, s.name AS salon_name, s.is_archived, sm.role, sm.barber_profile_id
           FROM salon_memberships sm
           JOIN salons s ON s.id = sm.salon_id
           WHERE sm.user_id = ? AND sm.is_active = 1 AND s.deleted_at IS NULL`
        )
        .bind(userId)
        .all<{
          salon_id: string;
          salon_slug: string;
          salon_name: string;
          is_archived: number;
          role: SalonMemberRole;
          barber_profile_id: string | null;
        }>(),
      db
        .prepare(
          `SELECT id AS salon_id, slug AS salon_slug, name AS salon_name, COALESCE(is_archived, 0) AS is_archived
           FROM salons
           WHERE owner_user_id = ? AND deleted_at IS NULL`
        )
        .bind(userId)
        .all<{
          salon_id: string;
          salon_slug: string;
          salon_name: string;
          is_archived: number;
        }>(),
      db
        .prepare(
          `SELECT sb.id AS barber_profile_id, sb.salon_id, s.slug AS salon_slug, s.name AS salon_name,
                  COALESCE(s.is_archived, 0) AS is_archived
           FROM salon_barbers sb
           JOIN salons s ON s.id = sb.salon_id
           WHERE sb.user_id = ? AND sb.is_active = 1 AND sb.deleted_at IS NULL AND s.deleted_at IS NULL`
        )
        .bind(userId)
        .all<{
          barber_profile_id: string;
          salon_id: string;
          salon_slug: string;
          salon_name: string;
          is_archived: number;
        }>(),
    ]);

    const bySalon = new Map<string, SalonMembershipInfo>();

    const upsert = (
      salonId: string,
      salonSlug: string,
      salonName: string,
      isArchived: boolean,
      role: SalonMemberRole,
      barberProfileId: string | null = null
    ) => {
      const existing = bySalon.get(salonId);
      if (existing) {
        if (!existing.roles.includes(role)) {
          existing.roles.push(role);
        }
        if (!existing.barberProfileId && barberProfileId) {
          existing.barberProfileId = barberProfileId;
        }
      } else {
        bySalon.set(salonId, {
          salonId,
          salonSlug,
          salonName,
          isArchived,
          roles: [role],
          barberProfileId,
        });
      }
    };

    for (const r of memRes.results) {
      upsert(r.salon_id, r.salon_slug, r.salon_name, Number(r.is_archived) === 1, r.role, r.barber_profile_id);
    }
    for (const s of ownerSalonsRes.results) {
      upsert(s.salon_id, s.salon_slug, s.salon_name, Number(s.is_archived) === 1, 'salon_owner', null);
    }
    for (const b of barberRes.results) {
      upsert(b.salon_id, b.salon_slug, b.salon_name, Number(b.is_archived) === 1, 'barber', b.barber_profile_id);
    }

    return Array.from(bySalon.values());
  } catch {
    // Graceful fallback if table hasn't been migrated yet in an older snapshot
    const rows = await db
      .prepare(
        `SELECT sb.id AS barber_profile_id, sb.salon_id, s.slug AS salon_slug, s.name AS salon_name
         FROM salon_barbers sb
         JOIN salons s ON s.id = sb.salon_id
         WHERE sb.user_id = ? AND sb.is_active = 1 AND sb.deleted_at IS NULL AND s.deleted_at IS NULL`
      )
      .bind(userId)
      .all<{
        barber_profile_id: string;
        salon_id: string;
        salon_slug: string;
        salon_name: string;
      }>();
    return rows.results.map((r) => ({
      salonId: r.salon_id,
      salonSlug: r.salon_slug,
      salonName: r.salon_name,
      isArchived: false,
      roles: ['barber'],
      barberProfileId: r.barber_profile_id,
    }));
  }
}

export interface ResolvedSalonContext {
  salonId: string;
  salonSlug: string;
  salonName: string;
  roles: SalonMemberRole[];
  isSalonManager: boolean;
  barberProfileId: string | null;
  accessibleSalons: { id: string; slug: string; name: string; roles: SalonMemberRole[]; isArchived: boolean }[];
}

export async function resolveAuthorizedSalonContext(
  db: D1DatabaseLike,
  user: AuthUser,
  requestedSalonKey?: string | null
): Promise<ResolvedSalonContext | null> {
  // Platform-wide salon access is owner-only, or an admin explicitly granted
  // salons.manage. A low-permission admin must not become manager of every
  // salon (customer PII, orders, team) by virtue of the admin role alone.
  const isPlatformPriv =
    user.role === 'owner' ||
    (user.role === 'admin' &&
      (user.permissions.includes('*') || user.permissions.includes('salons.manage')));

  if (isPlatformPriv) {
    const allSalonsRes = await db
      .prepare(
        `SELECT id, slug, name, COALESCE(is_archived, 0) AS is_archived
         FROM salons WHERE deleted_at IS NULL ORDER BY created_at ASC`
      )
      .all<{ id: string; slug: string; name: string; is_archived: number }>();

    const accessibleSalons = allSalonsRes.results.map((s) => ({
      id: s.id,
      slug: s.slug,
      name: s.name,
      roles: ['salon_owner', 'salon_manager'] as SalonMemberRole[],
      isArchived: Number(s.is_archived) === 1,
    }));

    if (accessibleSalons.length === 0) return null;

    const cleanKey = requestedSalonKey?.trim();
    const matched = cleanKey
      ? accessibleSalons.find((s) => s.id === cleanKey || s.slug === cleanKey)
      : (user.salon_id ? accessibleSalons.find((s) => s.id === user.salon_id) : undefined) ?? accessibleSalons[0];

    if (!matched) return null;

    return {
      salonId: matched.id,
      salonSlug: matched.slug,
      salonName: matched.name,
      roles: ['salon_owner', 'salon_manager'],
      isSalonManager: true,
      barberProfileId: null,
      accessibleSalons,
    };
  }

  const memberships = user.salon_memberships ?? (await getUserSalonMemberships(db, user.id));

  // Fallback legacy user.salon_id if membership table had missing backfill
  if (memberships.length === 0 && user.salon_id) {
    const sRow = await db
      .prepare(
        `SELECT id, slug, name, owner_user_id, COALESCE(is_archived, 0) AS is_archived
         FROM salons WHERE id = ? AND deleted_at IS NULL`
      )
      .bind(user.salon_id)
      .first<{ id: string; slug: string; name: string; owner_user_id: string | null; is_archived: number }>();
    if (sRow) {
      const roles: SalonMemberRole[] = sRow.owner_user_id === user.id ? ['salon_owner', 'barber'] : ['barber'];
      memberships.push({
        salonId: sRow.id,
        salonSlug: sRow.slug,
        salonName: sRow.name,
        isArchived: Number(sRow.is_archived) === 1,
        roles,
        barberProfileId: null,
      });
    }
  }

  if (memberships.length === 0) return null;

  const accessibleSalons = memberships.map((m) => ({
    id: m.salonId,
    slug: m.salonSlug,
    name: m.salonName,
    roles: m.roles,
    isArchived: m.isArchived,
  }));

  const cleanKey = requestedSalonKey?.trim();
  if (cleanKey) {
    const explicit = memberships.find((m) => m.salonId === cleanKey || m.salonSlug === cleanKey);
    if (!explicit) return null; // Strictly block accessing unrelated salons!
    return {
      salonId: explicit.salonId,
      salonSlug: explicit.salonSlug,
      salonName: explicit.salonName,
      roles: explicit.roles,
      isSalonManager: explicit.roles.includes('salon_owner') || explicit.roles.includes('salon_manager'),
      barberProfileId: explicit.barberProfileId,
      accessibleSalons,
    };
  }

  const preferred = (user.salon_id ? memberships.find((m) => m.salonId === user.salon_id) : undefined) ?? memberships[0];
  return {
    salonId: preferred.salonId,
    salonSlug: preferred.salonSlug,
    salonName: preferred.salonName,
    roles: preferred.roles,
    isSalonManager: preferred.roles.includes('salon_owner') || preferred.roles.includes('salon_manager'),
    barberProfileId: preferred.barberProfileId,
    accessibleSalons,
  };
}

export async function recordOrderStatusEvent(
  db: D1DatabaseLike,
  params: {
    orderId: string;
    fromStatus: string | null;
    toStatus: string;
    actorUserId?: string | null;
    actorRole?: string;
    note?: string;
  }
): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO order_status_events (id, order_id, from_status, to_status, actor_user_id, actor_role, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        newUlid(),
        params.orderId,
        params.fromStatus,
        params.toStatus,
        params.actorUserId ?? null,
        params.actorRole ?? 'system',
        params.note ?? '',
        nowUtcIso()
      )
      .run();
  } catch {
    // Non-fatal if pre-migration table not created
  }
}
