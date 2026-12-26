import type { Context } from 'hono';
import type { D1DatabaseLike, KVNamespaceLike, R2BucketLike } from './db/client';

export type UserRole = 'customer' | 'barber' | 'admin' | 'owner';
export type SalonMemberRole = 'salon_owner' | 'salon_manager' | 'barber' | 'seller';
export type DeliveryMethod = 'city_courier' | 'salon_pickup';

export const ADMIN_PERMISSIONS = [
  'salons.view',
  'salons.create',
  'salons.edit',
  'salons.archive',
  'salons.verify',
  'salons.manage',
  'barbers.assign',
  'barbers.manage',
  'appointments.view',
  'appointments.manage',
  'products.view',
  'products.create',
  'products.edit',
  'products.delete',
  'orders.view',
  'orders.manage',
  'customers.manage',
  'reviews.moderate',
  'complaints.manage',
  'notifications.send',
  'reports.view',
  'audit.view',
  'commissions.manage',
  'discounts.manage',
  'flags.manage',
  'pages.manage',
  'integrations.manage',
  'settings.manage',
  'users.manage',
  // Separate SEO permission: only owner + admins granted it (executive
  // manager preset includes every permission) reach the SEO panel.
  'seo.manage',
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number] | '*';

export interface SalonMembershipInfo {
  salonId: string;
  salonSlug: string;
  salonName: string;
  isArchived: boolean;
  roles: SalonMemberRole[];
  barberProfileId: string | null;
}

export type Env = {
  DB: D1DatabaseLike;
  R2?: R2BucketLike;
  KV?: KVNamespaceLike;
  APP_ORIGIN: string;
  ENVIRONMENT: string;
  SESSION_PEPPER: string;
  OTP_PEPPER?: string;
  TOTP_ENCRYPTION_KEY?: string;
  DATA_ENCRYPTION_KEY?: string;
  DATA_ENCRYPTION_KEY_PREVIOUS?: string;
  R2_SIGNED_URL_SECRET?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  SMS_ENABLED?: string;
  SMS_PROVIDER?: string;
  SMS_API_KEY?: string;
  EMAIL_ENABLED?: string;
  EMAIL_PROVIDER?: string;
  EMAIL_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_WEBHOOK_URL?: string;
  EMAIL_WEBHOOK_SECRET?: string;
  PAYMENT_ENABLED?: string;
  ZARINPAL_MERCHANT_ID?: string;
  ZARINPAL_SANDBOX?: string;
  TELEGRAM_ENABLED?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  // Optional Worker secret; enables direct Bot API calls (answering callback
  // queries, proactive messages). Webhook replies work without it.
  TELEGRAM_BOT_TOKEN?: string;
};

export interface AuthUser {
  id: string;
  email: string | null;
  phone: string | null;
  full_name: string;
  role: UserRole;
  salon_id: string | null;
  avatar_url?: string;
  email_verified_at: string | null;
  totp_enabled: boolean;
  otp_2fa_enabled?: boolean;
  created_at?: string;
  last_login_at?: string | null;
  password_changed_at?: string | null;
  accepted_terms_at?: string | null;
  has_password?: boolean;
  session_id: string;
  totp_verified: boolean;
  permissions: string[];
  salon_memberships?: SalonMembershipInfo[];
}

export type AppVariables = {
  authUser: AuthUser | null;
  guestSessionId: string | null;
};

export type AppContext = Context<{ Bindings: Env; Variables: AppVariables }>;
