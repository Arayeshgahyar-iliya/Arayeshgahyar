export type UserRole = 'customer' | 'barber' | 'admin' | 'owner';
export type SalonMemberRole = 'salon_owner' | 'salon_manager' | 'barber' | 'seller';
export type DeliveryMethod = 'city_courier' | 'salon_pickup';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const ERROR_MESSAGES_FA: Record<string, string> = {
  rate_limited: 'تعداد درخواست‌ها بیش از حد مجاز است. لطفاً کمی بعد دوباره تلاش کنید.',
  turnstile_failed: 'تأیید امنیتی انجام نشد؛ لطفاً دوباره بررسی امنیتی را کامل کنید.',
  bot_check_failed: 'تأیید امنیتی منقضی یا ناموفق بود؛ لطفاً دوباره اقدام کنید.',
  policies_required: 'مطالعه و پذیرش قوانین، شرایط استفاده و سیاست کوکی‌ها الزامی است.',
  invalid_credentials: 'ایمیل یا رمز عبور نادرست است.',
  account_locked: 'حساب شما به دلیل تلاش‌های ناموفق موقتاً قفل شده است.',
  account_exists: 'حسابی با این ایمیل یا شماره تماس قبلاً ثبت شده است.',
  owner_already_exists: 'مالک پلتفرم قبلاً راه‌اندازی شده است.',
  unauthorized: 'برای دسترسی به این بخش ابتدا وارد حساب کاربری خود شوید.',
  auth_required: 'برای ادامه وارد حساب کاربری شوید.',
  forbidden: 'شما مجوز دسترسی به این بخش را ندارید.',
  slot_unavailable: 'این بازه زمانی دیگر آزاد نیست. لطفاً ساعت دیگری انتخاب کنید.',
  insufficient_stock: 'موجودی این کالا برای تعداد انتخابی کافی نیست.',
  out_of_stock: 'موجودی این کالا به پایان رسیده است.',
  feature_disabled: 'این بخش در حال حاضر توسط مدیریت غیرفعال است.',
  page_disabled: 'این صفحه موقتاً در حال به‌روزرسانی است و به‌زودی در دسترس قرار می‌گیرد.',
  invalid_totp: 'کد تأیید دو مرحله‌ای نادرست یا منقضی است.',
  invalid_challenge: 'نشست تأیید دو مرحله‌ای منقضی شده است. دوباره وارد شوید.',
  invalid_file_signature: 'محتوای فایل معتبر نیست یا با فرمت انتخاب‌شده هم‌خوانی ندارد.',
  storage_unconfigured: 'فضای ذخیره‌سازی فایل روی سرور پیکربندی نشده است.',
  duplicate_neighborhood: 'محله‌ای با این نام قبلاً ثبت شده است.',
  neighborhood_in_use: 'این محله به یک یا چند آرایشگاه متصل است؛ ابتدا آن را غیرفعال کنید یا محله سالن‌ها را تغییر دهید.',
  salon_archived: 'این آرایشگاه در حال حاضر بایگانی شده و امکان ثبت نوبت جدید ندارد.',
  invalid_transition: 'تغییر وضعیت به مرحله انتخاب‌شده مجاز نیست.',
  rejection_reason_required: 'ثبت دلیل لغو یا رد سفارش الزامی است.',
  salon_has_records:
    'این آرایشگاه دارای سوابق نوبت، سفارش یا محصول است و برای حفظ سوابق، می‌توانید از حذف از سایت استفاده کنید.',
  owner_only: 'این عملیات فقط توسط مالک اصلی پلتفرم قابل انجام است.',
  invalid_claim_code: 'فرمت کد اختصاصی آرایشگاه معتبر نیست.',
  claim_code_not_found: 'کد واردشده معتبر نیست یا آرایشگاه مرتبط حذف شده است.',
  claim_code_used: 'این کد اختصاصی قبلاً استفاده شده و غیرفعال است.',
  claim_code_revoked: 'این کد توسط مدیریت ابطال شده است.',
  claim_code_expired: 'مهلت استفاده از این کد به پایان رسیده است.',
  claim_phone_mismatch: 'این کد فقط با شماره موبایل ثبت‌شده توسط مدیریت قابل فعال‌سازی است.',
  db_migration_required:
    'ساختار پایگاه داده سرور هنوز به‌روزرسانی نشده است. لطفاً ابتدا مهاجرت‌های جدید پایگاه داده را روی سرور اجرا کنید.',
};

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (
    options.body !== undefined &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  let res: Response;
  try {
    res = await fetch(path.startsWith('/') ? path : `/api/v1/${path}`, {
      ...options,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError(0, 'network_error', 'ارتباط با سرور برقرار نشد. لطفاً اتصال اینترنت را بررسی کنید.');
  }

  let payload: Record<string, unknown> | null = null;
  const contentType = res.headers.get('Content-Type') || '';
  if (contentType.includes('application/json')) {
    try {
      payload = (await res.json()) as Record<string, unknown>;
    } catch {
      payload = null;
    }
  }

  if (!res.ok) {
    const code = String(payload?.error || `http_${res.status}`);
    const message = String(
      payload?.message || ERROR_MESSAGES_FA[code] || 'خطایی در پردازش درخواست رخ داد.'
    );
    throw new ApiError(res.status, code, message);
  }

  return (payload ?? {}) as T;
}

export async function apiUploadFormData<T>(
  path: string,
  formData: FormData
): Promise<T> {
  return apiFetch<T>(path, {
    method: 'POST',
    body: formData,
  });
}

export function formatJalaliDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(d);
  } catch {
    return iso;
  }
}

export function formatJalaliDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return iso;
  }
}

export function formatJalaliTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return iso;
  }
}

export function getJalaliDayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(d);
  } catch {
    return iso.slice(0, 10);
  }
}

export interface SecurityConfig {
  mode: 'turnstile' | 'click_verify';
  turnstileSiteKey: string | null;
  policyVersion: string;
  onlinePaymentEnabled: boolean;
  emailOtpReady?: boolean;
  googleClientId?: string | null;
  googleSignInEnabled?: boolean;
}

export interface BotProtectionPayload {
  turnstile_token?: string;
  captcha_token?: string;
  pow_nonce?: string;
  math_answer?: number;
  hp_website?: string;
}

export interface CookieConsentState {
  accepted: boolean;
  policyVersion: string;
  cookiesEssential: boolean;
  cookiesPreferences: boolean;
  acceptedAt: string;
}

export interface SalonMembershipInfo {
  salonId: string;
  salonSlug: string;
  salonName: string;
  isArchived: boolean;
  roles: SalonMemberRole[];
  barberProfileId: string | null;
}

export interface AuthUser {
  id: string;
  email: string | null;
  phone: string | null;
  full_name: string;
  role: UserRole;
  salon_id: string | null;
  salon_name?: string | null;
  avatar_url?: string;
  email_verified_at: string | null;
  totp_enabled: boolean;
  otp_2fa_enabled?: boolean;
  permissions: string[];
  salon_memberships?: SalonMembershipInfo[];
  created_at?: string | null;
  last_login_at?: string | null;
  password_changed_at?: string | null;
  accepted_terms_at?: string | null;
  has_password?: boolean;
}

export type SitePageKey =
  | 'home'
  | 'salons'
  | 'booking'
  | 'store'
  | 'partner_register'
  | 'verified'
  | 'complaints'
  | 'contact'
  | 'about'
  | 'legal'
  | 'account'
  | 'barber_panel';

export interface PageControlEntry {
  enabled: boolean;
  message?: string;
}

export type ButtonThemePreset = 'luxury_gold' | 'modern_cobalt' | 'classic_emerald';

export interface SiteTestimonialItem {
  id: string;
  author: string;
  neighborhood: string;
  text: string;
}

export interface ThemeColorSet {
  primary: string;
  secondary: string;
  background: string;
  card: string;
  text: string;
  button: string;
}

export interface SiteThemeColors {
  dark: ThemeColorSet;
  light: ThemeColorSet;
}

export interface SiteAppearanceConfig {
  buttonThemePreset: ButtonThemePreset;
  themeColors: SiteThemeColors;
  showAmbientGlow: boolean;
  glowColor: string;
  announcementBarColor: string;
  glowIntensity: number;
  glowSize: number;
  hideSiteLogo: boolean;
  brandTagline: string;
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  heroPrimaryCtaLabel: string;
  heroSecondaryCtaLabel: string;
  showHeroQuickSearch: boolean;
  showHeroFeaturedCard: boolean;
  showQuickLaunchers: boolean;
  showShowcaseTabs: boolean;
  showTestimonials: boolean;
  storeHeroTitle: string;
  storeHeroSubtitle: string;
  storeTelegramPaymentLabel: string;
  footerDescription: string;
  footerCopyright: string;
  showSupportTelegram: boolean;
  showStoreBot: boolean;
  showInstagram: boolean;
  showBale: boolean;
  showEitaa: boolean;
  showRubika: boolean;
  testimonials: SiteTestimonialItem[];
}

export interface SiteSettings {
  platformName: string;
  cityLabel: string;
  siteLogoUrl?: string;
  supportTelegram: string;
  storeBotHandle: string;
  supportEmail: string;
  instagramHandle: string;
  baleHandle: string;
  eitaaHandle: string;
  rubikaHandle: string;
  freeRegistrationActive: boolean;
  womenSectionNotice: string;
  announcementText: string;
  showAnnouncement: boolean;
  defaultCommissionRate: number;
  maintenanceMode?: boolean;
  maintenanceMessage?: string;
  pageStates?: Partial<Record<SitePageKey, PageControlEntry>>;
  appearance: SiteAppearanceConfig;
}

export interface IntegrationItem {
  provider: string;
  display_name: string;
  status: 'disabled' | 'pending_approval' | 'active';
  updated_at?: string;
}

export interface NeighborhoodItem {
  id: string;
  name: string;
  lat: number;
  lng: number;
  sortOrder?: number;
  isActive: boolean;
  cityType?: 'shiraz_neighborhood' | 'nearby_city';
}

export interface CartItem {
  productId: string;
  slug: string;
  name: string;
  unitPrice: number;
  originalPrice?: number;
  quantity: number;
  lineTotal: number;
  supplyType: 'warehouse' | 'partner';
  sellerName: string;
  image: string;
  stockQty: number;
}

export interface CartState {
  items: CartItem[];
  subtotal: number;
  shippingFee: number;
  discountAmount: number;
  totalAmount: number;
  deliveryMethod: DeliveryMethod;
  deliveryAddress: string;
}

export interface TimeSlotItem {
  id: string;
  barber_id: string;
  barber_name: string;
  start_at: string;
  end_at: string;
  status: 'available' | 'held' | 'booked' | 'blocked';
}

export interface MyAppointmentRow {
  id: string;
  booking_code: string;
  salon_id: string;
  salon_name: string;
  salon_neighborhood?: string;
  barber_id: string;
  slot_id: string | null;
  customer_name: string;
  customer_phone: string;
  services_text: string;
  barber_name: string;
  start_at: string;
  duration_mins: number;
  price: number;
  status: 'pending' | 'approved' | 'upcoming' | 'completed' | 'canceled' | 'rejected';
  reviewed: number;
  created_at: string;
}

export type OrderLifecycleStage =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'shipped'
  | 'delivered'
  | 'canceled';

export interface StoreOrderRow {
  id: string;
  order_code: string;
  order_group_id?: string | null;
  telegramStartPayload?: string | null;
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  supply_type: 'warehouse' | 'partner';
  commission_rate: number;
  commission_amount: number;
  platform_net_share: number;
  seller_payout: number;
  seller_salon_id: string | null;
  seller_name: string;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  delivery_method: DeliveryMethod;
  channel: string;
  payment_status: string;
  status: OrderLifecycleStage;
  tracking_note: string | null;
  tracking_code_post?: string | null;
  rejection_reason?: string | null;
  status_history_json?: string;
  created_at: string;
}

export interface OrderStatusEvent {
  id: string;
  order_id: string;
  from_status: string | null;
  to_status: string;
  actor_role: string;
  note: string;
  created_at: string;
}

export interface UserAddressItem {
  id: string;
  title: string;
  recipient_name: string;
  phone: string;
  neighborhood: string;
  province?: string | null;
  city?: string | null;
  full_address: string;
  postal_code: string | null;
  is_default: number;
  created_at: string;
}

export interface SavedSalonItem {
  salon_id: string;
  slug: string;
  name: string;
  neighborhood: string;
  rating: number;
  cover_image_key: string | null;
  logo_image_key: string | null;
  created_at: string;
}

export interface UserSessionItem {
  id: string;
  ip_address: string | null;
  user_agent: string | null;
  totp_verified: number;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  isCurrent: boolean;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  status: 'sent' | 'read';
  read_at: string | null;
  created_at: string;
}

export interface MyReviewItem {
  id: string;
  salon_id: string;
  salon_slug: string | null;
  salon_name: string | null;
  rating: number;
  comment: string;
  salon_reply: string | null;
  salon_replied_at: string | null;
  moderation_status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

export interface MyComplaintItem {
  id: string;
  tracking_code: string;
  type: 'complaint' | 'review' | 'feedback';
  salon_name: string;
  topic: string;
  description: string;
  status: 'new' | 'investigating' | 'resolved';
  admin_reply: string | null;
  created_at: string;
  updated_at: string;
}

export interface ComplaintTrackResult {
  complaint: {
    id: string;
    tracking_code: string;
    type: string;
    salon_name: string;
    topic: string;
    status: 'new' | 'investigating' | 'resolved';
    admin_reply: string | null;
    created_at: string;
    updated_at: string;
  };
  events: {
    id: string;
    event_type: string;
    from_status: string | null;
    to_status: string;
    note: string;
    created_at: string;
  }[];
}

export interface PartnerDocumentMeta {
  id: string;
  application_id: string;
  doc_type: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  signedUrl: string;
}

export interface AdminDashboardPayload {
  salons: Record<string, unknown>[];
  partnerApplications: Record<string, unknown>[];
  partnerDocuments: PartnerDocumentMeta[];
  appointments: Record<string, unknown>[];
  orders: StoreOrderRow[];
  products: Record<string, unknown>[];
  reviews: Record<string, unknown>[];
  complaints: Record<string, unknown>[];
  contactMessages: Record<string, unknown>[];
  users: {
    id: string;
    email: string | null;
    phone: string | null;
    full_name: string;
    role: UserRole;
    salon_id: string | null;
    is_active: number;
    totp_enabled: number;
    email_verified_at?: string | null;
    last_login_at: string | null;
    created_at: string;
  }[];
  ledger: {
    id: string;
    entry_type: string;
    order_id: string | null;
    salon_id: string | null;
    gross_amount: number;
    commission_amount: number;
    net_platform_amount: number;
    seller_payout_amount: number;
    status: string;
    note: string;
    created_at: string;
  }[];
  neighborhoods?: NeighborhoodItem[];
  productCategories?: ProductCategoryItem[];
  nextProductSku?: string;
  defaultCommissionRate?: number;
}

export interface ProductCategoryItem {
  id: string;
  name: string;
  shortLabel: string;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
}

export interface BarberDashboardPayload {
  accessibleSalons?: {
    id: string;
    slug: string;
    name: string;
    roles: SalonMemberRole[];
    isArchived: boolean;
  }[];
  membershipRole?: {
    roles: SalonMemberRole[];
    isManager: boolean;
    barberProfileId: string | null;
  };
  salon: Record<string, unknown>;
  services: {
    id: string;
    code: string;
    name: string;
    duration_mins: number;
    price: number;
    image_key?: string;
  }[];
  barbers: {
    id: string;
    user_id?: string | null;
    initial: string;
    name: string;
    experience_years: number;
    specialty: string;
    avatar_image_key?: string;
    is_active?: number;
    created_at?: string;
    user_full_name?: string | null;
    user_phone?: string | null;
    user_email?: string | null;
    membership_role?: SalonMemberRole | null;
    total_appointments?: number;
    completed_appointments?: number;
    active_appointments?: number;
    cancelled_appointments?: number;
    revenue_total?: number;
    available_slots?: number;
  }[];
  workingHours: {
    id: string;
    weekday: number;
    open_time: string;
    close_time: string;
    is_closed: number;
  }[];
  slots: TimeSlotItem[];
  appointments: MyAppointmentRow[];
  products: Record<string, unknown>[];
  orders: StoreOrderRow[];
  reviews: {
    id: string;
    author_name: string;
    rating: number;
    comment: string;
    salon_reply: string | null;
    moderation_status: string;
    created_at: string;
  }[];
  complaints: {
    id: string;
    tracking_code: string;
    topic: string;
    description: string;
    status: string;
    admin_reply: string | null;
    created_at: string;
  }[];
}

export interface OwnerDashboardPayload {
  health: {
    dbOk: boolean;
    r2Bound: boolean;
    storageProvider?: 'd1' | 'r2';
    storageReady?: boolean;
    kvBound: boolean;
    environment: string;
    botProtectionMode?: 'turnstile' | 'click_verify';
    turnstileConfigured?: boolean;
    policyVersion?: string;
    availablePermissions: string[];
  };
  stats: {
    usersByRole: { role: string; cnt: number }[];
    salonsByStatus: { status: string; cnt: number }[];
    archivedSalonsCount?: number;
    appointmentsByStatus: { status: string; cnt: number }[];
    orders: {
      count: number;
      gross: number;
      net_platform: number;
      seller_payout: number;
    };
    telegramUpdatesCount: number;
    defaultCommissionRate?: number;
    pendingPartnersCount?: number;
    openComplaintsCount?: number;
    unreadMessagesCount?: number;
    pendingOrdersCount?: number;
  };
  admins: {
    id: string;
    email: string | null;
    phone: string | null;
    full_name: string;
    role: 'admin';
    is_active: number;
    totp_enabled: number;
    last_login_at: string | null;
    created_at: string;
    permissions: string[];
  }[];
  featureFlags: {
    key: string;
    label_fa: string;
    description: string;
    is_enabled: number;
    updated_at: string;
  }[];
  integrations: IntegrationItem[];
  auditLogs: {
    id: string;
    actor_user_id: string | null;
    actor_role: string;
    action: string;
    target_type: string | null;
    target_id: string | null;
    ip_address: string | null;
    metadata_json: string | null;
    created_at: string;
  }[];
  telegramUsers: {
    id: string;
    telegram_user_id: string;
    username: string | null;
    first_name: string | null;
    linked_user_id: string | null;
    created_at: string;
  }[];
  topSalons?: {
    id: string;
    slug: string;
    name: string;
    neighborhood: string;
    status: string;
    is_archived: number;
    is_verified: number;
    rating: number;
    appointment_count: number;
  }[];
  revenueTrend?: {
    day: string;
    order_count: number;
    gross: number;
    net_platform: number;
  }[];
  recentOrders?: StoreOrderRow[];
  salonsOverview?: {
    id: string;
    slug: string;
    name: string;
    neighborhood: string;
    status: string;
    is_archived: number;
    archived_at?: string | null;
    is_verified: number;
    is_open: number;
    phone: string;
    owner_user_id: string | null;
    created_at: string;
  }[];
  customersOverview?: {
    id: string;
    email: string | null;
    phone: string | null;
    full_name: string;
    role: UserRole;
    salon_id: string | null;
    is_active: number;
    totp_enabled: number;
    email_verified_at?: string | null;
    last_login_at: string | null;
    created_at: string;
  }[];
}
