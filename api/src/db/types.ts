export type UserRole = 'customer' | 'barber' | 'admin';
export type SalonStatus = 'pending' | 'active' | 'suspended';
export type SlotStatus = 'available' | 'held' | 'booked' | 'blocked';
export type AppointmentStatus =
  | 'pending'
  | 'approved'
  | 'upcoming'
  | 'completed'
  | 'canceled'
  | 'rejected';
export type ReviewModerationStatus = 'pending' | 'approved' | 'rejected';
export type ProductSupplyType = 'warehouse' | 'partner';
export type OrderStatus = 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'canceled';
export type PaymentStatus = 'unpaid' | 'pending' | 'paid' | 'failed' | 'refunded';
export type OrderChannel = 'online_web' | 'telegram_bot' | 'admin_manual';
export type DeliveryMethod = 'پیک شهری شیراز' | 'تحویل حضوری در سالن';
export type PartnerAppStatus = 'pending' | 'approved' | 'rejected';
export type PartnerDocType = 'license' | 'deed' | 'national_id' | 'salon_photo';
export type ComplaintType = 'complaint' | 'review' | 'feedback';
export type ComplaintStatus = 'new' | 'investigating' | 'resolved';
export type ComplaintEventType =
  | 'created'
  | 'status_changed'
  | 'admin_replied'
  | 'salon_queried';

export interface DbUser {
  id: string;
  phone: string;
  full_name: string;
  role: UserRole;
  salon_id: string | null;
  totp_secret_enc: string | null;
  totp_enabled: 0 | 1;
  is_active: 0 | 1;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface DbSession {
  id: string;
  user_id: string;
  token_hash: string;
  role: UserRole;
  totp_verified: 0 | 1;
  ip_address: string | null;
  user_agent: string | null;
  rotated_from_id: string | null;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
  last_seen_at: string;
}

export interface DbSalon {
  id: string;
  slug: string;
  owner_user_id: string | null;
  name: string;
  short_label: string;
  neighborhood: string;
  address: string;
  lat: number;
  lng: number;
  rating: number;
  review_count: number;
  base_price: number;
  is_open: 0 | 1;
  hours_label: string;
  eta_label: string;
  distance_km: number;
  telegram_handle: string;
  cover_image_key: string;
  is_verified: 0 | 1;
  status: SalonStatus;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface DbSalonService {
  id: string;
  salon_id: string;
  code: string;
  name: string;
  duration_mins: number;
  price: number;
  is_active: 0 | 1;
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface DbSalonBarber {
  id: string;
  salon_id: string;
  user_id: string | null;
  initial: string;
  name: string;
  experience_years: number;
  specialty: string;
  is_active: 0 | 1;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface DbTimeSlot {
  id: string;
  salon_id: string;
  barber_id: string;
  start_at: string;
  end_at: string;
  status: SlotStatus;
  held_until: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface DbAppointment {
  id: string;
  booking_code: string;
  salon_id: string;
  barber_id: string | null;
  slot_id: string | null;
  customer_user_id: string;
  customer_name: string;
  customer_phone: string;
  customer_telegram: string | null;
  notify_telegram: 0 | 1;
  customer_note: string | null;
  service_ids_json: string;
  services_text: string;
  barber_name: string;
  start_at: string;
  duration_mins: number;
  price: number;
  status: AppointmentStatus;
  status_history_json: string;
  reviewed: 0 | 1;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface DbProduct {
  id: string;
  slug: string;
  name: string;
  category: string;
  price: number;
  supply_type: ProductSupplyType;
  commission_rate: number;
  seller_salon_id: string | null;
  seller_name: string;
  description: string;
  specs_json: string;
  cover_image_key: string;
  stock_qty: number;
  popularity: number;
  is_active: 0 | 1;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface DbStoreOrder {
  id: string;
  order_code: string;
  idempotency_key: string | null;
  product_id: string;
  product_name: string;
  customer_user_id: string | null;
  quantity: number;
  unit_price: number;
  total_price: number;
  supply_type: ProductSupplyType;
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
  channel: OrderChannel;
  payment_status: PaymentStatus;
  zarinpal_authority: string | null;
  zarinpal_ref_id: string | null;
  paid_at: string | null;
  status: OrderStatus;
  tracking_note: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface DbSiteSettings {
  id: 'default';
  platform_name: string;
  city_label: string;
  support_telegram: string;
  store_bot_handle: string;
  support_email: string;
  instagram_handle: string;
  bale_handle: string;
  eitaa_handle: string;
  rubika_handle: string;
  free_registration_active: 0 | 1;
  women_section_notice: string;
  announcement_text: string;
  show_announcement: 0 | 1;
  default_commission_rate: number;
  updated_at: string;
  updated_by: string | null;
}
