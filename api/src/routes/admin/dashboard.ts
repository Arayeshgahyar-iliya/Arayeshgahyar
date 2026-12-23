import {
  signDocumentToken,
  timingSafeEqualStr,
} from '../../auth';
import { ensureComplaintsEmailColumn } from '../../db/complaints';
import { ensureContactMessagesReplyColumns } from '../../db/contactMessages';
import {
  ensureProductCatalogEnhancements,
  generateNextProductSku,
  getDefaultCommissionRate,
  listProductCategories,
} from '../../db/storeCatalog';
import {
  requireAnyAdminPermission,
  requirePermission,
  writeAuditLog,
} from '../../security';
import { readPrivateDocument } from '../../storage';
import { listNeighborhoods } from '../../neighborhoods';
import type { AppContext } from '../../types';
import { hasPerm } from './shared';
import type { AdminRouter } from './shared';

export function registerAdminDashboardRoutes(router: AdminRouter): void {
  // Main admin dashboard overview (strictly scoped by admin's granted granular permissions)
  router.get('/dashboard', requireAnyAdminPermission(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const canSalons =
      hasPerm(user, 'salons.view') ||
      hasPerm(user, 'salons.manage') ||
      hasPerm(user, 'barbers.assign') ||
      hasPerm(user, 'barbers.manage');
    const canPartners = hasPerm(user, 'salons.manage') || hasPerm(user, 'salons.verify');
    const canAppts = hasPerm(user, 'appointments.view') || hasPerm(user, 'appointments.manage') || hasPerm(user, 'reports.view');
    const canOrders = hasPerm(user, 'orders.view') || hasPerm(user, 'orders.manage');
    const canProducts =
      hasPerm(user, 'products.view') ||
      hasPerm(user, 'products.create') ||
      hasPerm(user, 'products.edit') ||
      hasPerm(user, 'products.delete') ||
      hasPerm(user, 'reports.view');
    const canReviews = hasPerm(user, 'reviews.moderate') || hasPerm(user, 'reports.view');
    const canComplaints = hasPerm(user, 'complaints.manage');
    const canManageUsers = hasPerm(user, 'users.manage') || hasPerm(user, 'customers.manage');
    const canNotify = hasPerm(user, 'notifications.send');
    const canReports = hasPerm(user, 'reports.view');

    if (canComplaints) {
      await Promise.all([
        ensureComplaintsEmailColumn(c.env.DB),
        ensureContactMessagesReplyColumns(c.env.DB),
      ]);
    }
    if (canProducts) {
      await ensureProductCatalogEnhancements(c.env.DB);
    }

    const [salons, partners, partnerDocs, appointments, orders, products, reviews, complaints, messages, users, ledger, neighborhoods, productCategories, nextProductSku, defaultCommissionRate] =
      await Promise.all([
        canSalons || canReports || canProducts
          ? c.env.DB.prepare(
              `SELECT id, slug, owner_user_id, name, short_label, neighborhood, address, lat, lng, gender_target,
                      phone, telegram_handle, rating, review_count, base_price, is_open, hours_label,
                      cover_image_key, COALESCE(logo_image_key, '') AS logo_image_key,
                      is_verified, status, COALESCE(is_archived, 0) AS is_archived, archived_at, created_at
               FROM salons WHERE deleted_at IS NULL ORDER BY COALESCE(is_archived, 0) ASC, created_at DESC`
            ).all()
          : Promise.resolve({ results: [] }),
        canPartners
          ? c.env.DB.prepare(
              `SELECT id, salon_name, owner_name, phone, neighborhood, address, telegram_id,
                      instagram_id, docs_summary, status, admin_note, approved_salon_id,
                      CASE WHEN applicant_user_id IS NOT NULL THEN 1 ELSE 0 END AS has_account,
                      reviewed_at, created_at, updated_at
               FROM partner_applications WHERE deleted_at IS NULL ORDER BY created_at DESC`
            ).all()
          : Promise.resolve({ results: [] }),
        canPartners
          ? c.env.DB.prepare(
              `SELECT id, application_id, doc_type, original_filename, mime_type, size_bytes, created_at
               FROM partner_documents WHERE deleted_at IS NULL`
            ).all()
          : Promise.resolve({ results: [] }),
        canAppts
          ? c.env.DB.prepare(
              `SELECT a.id, a.booking_code, a.salon_id, s.name AS salon_name, s.neighborhood,
                      a.barber_name, a.services_text, a.customer_name, a.customer_phone,
                      a.start_at, a.duration_mins, a.price, a.status, a.created_at
               FROM appointments a
               JOIN salons s ON s.id = a.salon_id
               WHERE a.deleted_at IS NULL ORDER BY a.created_at DESC LIMIT 200`
            ).all()
          : Promise.resolve({ results: [] }),
        canOrders
          ? c.env.DB.prepare(
              `SELECT id, order_code, order_group_id, product_id, product_name, quantity,
                      unit_price, total_price, supply_type, commission_rate, commission_amount,
                      platform_net_share, seller_payout, seller_salon_id, seller_name,
                      customer_name, customer_phone, delivery_address, delivery_method,
                      channel, payment_status,
                      COALESCE(NULLIF(fulfillment_stage, ''), status) AS status,
                      tracking_note, tracking_code_post, rejection_reason, status_history_json, created_at
               FROM store_orders WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 200`
            ).all()
          : Promise.resolve({ results: [] }),
        canProducts
          ? c.env.DB.prepare(
              `SELECT id, slug, sku, name, category, description, price, discount_price, COALESCE(discount_percent, 0) AS discount_percent,
                      supply_type, commission_rate, seller_salon_id, seller_name,
                      cover_image_key, stock_qty, popularity, is_active, COALESCE(search_keywords, '') AS search_keywords, created_at
               FROM products WHERE deleted_at IS NULL ORDER BY popularity DESC`
            ).all()
          : Promise.resolve({ results: [] }),
        canReviews
          ? c.env.DB.prepare(
              `SELECT r.id, r.salon_id, s.name AS salon_name, r.author_name, r.rating,
                      r.comment, r.moderation_status, r.created_at
               FROM reviews r
               JOIN salons s ON s.id = r.salon_id
               WHERE r.deleted_at IS NULL ORDER BY r.created_at DESC LIMIT 100`
            ).all()
          : Promise.resolve({ results: [] }),
        canComplaints
          ? c.env.DB.prepare(
              `SELECT id, tracking_code, type, salon_name, topic, description,
                      sender_user_id, sender_name, sender_phone, sender_email, status, admin_reply, created_at, updated_at
               FROM complaints WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 100`
            ).all()
          : Promise.resolve({ results: [] }),
        canComplaints
          ? c.env.DB.prepare(
              `SELECT id, name, phone, message, is_read, sender_user_id, admin_reply, replied_by, replied_at, created_at
               FROM contact_messages WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 100`
            ).all()
          : Promise.resolve({ results: [] }),
        canManageUsers
          ? c.env.DB.prepare(
              `SELECT id, email, phone, full_name, role, salon_id, is_active, totp_enabled, email_verified_at, last_login_at, created_at
               FROM users WHERE role != 'owner' AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 200`
            ).all()
          : canNotify
            ? c.env.DB.prepare(
                `SELECT id, NULL AS email, NULL AS phone, full_name, role, NULL AS salon_id, is_active, 0 AS totp_enabled, NULL AS email_verified_at, NULL AS last_login_at, created_at
                 FROM users WHERE role != 'owner' AND is_active = 1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 200`
              ).all()
            : Promise.resolve({ results: [] }),
        canReports && canOrders
          ? c.env.DB.prepare(
              `SELECT id, entry_type, order_id, salon_id, gross_amount, commission_amount,
                      net_platform_amount, seller_payout_amount, status, note, created_at
               FROM financial_ledger ORDER BY created_at DESC LIMIT 200`
            ).all()
          : Promise.resolve({ results: [] }),
        canSalons || canReports ? listNeighborhoods(c.env.DB, false) : Promise.resolve([]),
        canProducts ? listProductCategories(c.env.DB, false) : Promise.resolve([]),
        canProducts ? generateNextProductSku(c.env.DB) : Promise.resolve('AY-1001'),
        canProducts ? getDefaultCommissionRate(c.env.DB) : Promise.resolve(12),
      ]);

    const secret = c.env.R2_SIGNED_URL_SECRET || c.env.SESSION_PEPPER;
    const exp = Math.floor(Date.now() / 1000) + 300;
    const docsWithLinks =
      canPartners
        ? await Promise.all(
            partnerDocs.results.map(async (d) => {
              const docId = String(d.id);
              const sig = await signDocumentToken(docId, exp, secret);
              return {
                ...d,
                signedUrl: `/api/v1/admin/documents/${docId}/download?exp=${exp}&sig=${sig}`,
              };
            })
          )
        : [];

    return c.json({
      salons: salons.results,
      partnerApplications: partners.results,
      partnerDocuments: docsWithLinks,
      appointments: appointments.results,
      orders: orders.results,
      products: products.results,
      reviews: reviews.results,
      complaints: complaints.results,
      contactMessages: messages.results,
      users: users.results,
      ledger: ledger.results,
      neighborhoods,
      productCategories,
      nextProductSku,
      defaultCommissionRate,
    });
  });

  // Private R2 Document Signed Download (Admin/Owner with salons.manage only)
  router.get('/documents/:docId/download', requirePermission('salons.manage', 'salons.verify'), async (c: AppContext) => {
    const docId = c.req.param('docId') ?? '';
    const exp = Number.parseInt(c.req.query('exp') ?? '', 10);
    const sig = String(c.req.query('sig') ?? '');
    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
      return c.json({ error: 'link_expired', message: 'لینک امن منقضی شده است.' }, 403);
    }

    const secret = c.env.R2_SIGNED_URL_SECRET || c.env.SESSION_PEPPER;
    const expected = await signDocumentToken(docId, exp, secret);
    if (!timingSafeEqualStr(sig, expected)) {
      return c.json({ error: 'invalid_signature' }, 403);
    }

    const docRow = await c.env.DB.prepare(
      `SELECT id, storage_key, storage_provider, original_filename, mime_type FROM partner_documents WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(docId)
      .first<{
        id: string;
        storage_key: string;
        storage_provider: string;
        original_filename: string;
        mime_type: string;
      }>();

    if (!docRow) return c.json({ error: 'not_found' }, 404);

    const bytes = await readPrivateDocument(c.env, docRow);
    if (!bytes) return c.json({ error: 'file_missing', message: 'فایل در فضای ذخیره‌سازی یافت نشد.' }, 404);

    const user = c.get('authUser')!;
    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'PRIVATE_DOCUMENT_ACCESSED',
      targetType: 'partner_documents',
      targetId: docId,
    });

    const safeFilename = docRow.original_filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const bodyBuf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    return new Response(bodyBuf, {
      headers: {
        'Content-Type': docRow.mime_type || 'application/octet-stream',
        'Content-Disposition': `inline; filename="${safeFilename}"`,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cache-Control': 'no-store',
      },
    });
  });
}
