import type { ImageFocal } from '../../../../data/mockData';
export type StoreTab = 'overview' | 'products' | 'add' | 'categories' | 'receipts' | 'orders';
export type ProductFilter = 'all' | 'warehouse' | 'partner' | 'low_stock' | 'inactive';
export type OrderStatusFilter = 'all' | 'pending' | 'confirmed' | 'preparing' | 'shipped' | 'delivered' | 'canceled';

export const ORDER_STATUS_FA: Record<string, string> = {
  pending: 'در انتظار تأیید',
  confirmed: 'تأییدشده',
  preparing: 'در حال آماده‌سازی',
  shipped: 'ارسال‌شده',
  delivered: 'تحویل‌داده‌شده',
  canceled: 'لغوشده',
};

export const ORDER_STATUS_STYLE: Record<string, string> = {
  pending: 'ay-badge-warning',
  confirmed: 'bg-primary/15 border-primary/40 text-primary',
  preparing: 'bg-[#58A6FF]/15 border-[#58A6FF]/40 text-[#58A6FF]',
  shipped: 'bg-[#A78BFA]/15 border-[#A78BFA]/40 text-[#A78BFA]',
  delivered: 'ay-badge-success',
  canceled: 'ay-badge-error',
};

export const DELIVERY_METHOD_FA: Record<string, string> = {
  courier: 'پیک شهری شیراز',
  post: 'پست پیشتاز',
  pickup: 'تحویل حضوری',
};

export interface StoreMetrics {
  totalProducts: number;
  activeProducts: number;
  lowStockProducts: Record<string, unknown>[];
  inactiveProducts: number;
  totalOrders: number;
  pendingOrders: number;
  activeOrders: number;
  deliveredOrders: number;
  canceledOrders: number;
  grossRevenue: number;
  platformShare: number;
  sellerPayout: number;
}

export interface GalleryImageFile {
  id: string;
  file: File;
  previewUrl: string;
  focal: ImageFocal;
}
