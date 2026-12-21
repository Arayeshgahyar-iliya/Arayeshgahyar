import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MediaUploader } from '../../MediaUploader';
import { SafeImage } from '../../SafeImage';
import { StatusAlert } from '../../StatusAlert';
import { ProductKeywordsModal } from './ProductKeywordsModal';
import { useApp } from '../../../context/AppContext';
import { formatToman, IMAGES, STORE_CATEGORIES, toFaDigits } from '../../../data/mockData';
import {
  apiFetch,
  apiUploadFormData,
  formatJalaliDateTime,
  type AdminDashboardPayload,
  type ProductCategoryItem,
  type StoreOrderRow,
} from '../../../lib/api';
import { parseKeywordList } from '../../../lib/search';

type StoreTab = 'overview' | 'products' | 'add' | 'categories' | 'orders';
type ProductFilter = 'all' | 'warehouse' | 'partner' | 'low_stock' | 'inactive';
type OrderStatusFilter = 'all' | 'pending' | 'confirmed' | 'preparing' | 'shipped' | 'delivered' | 'canceled';

const ORDER_STATUS_FA: Record<string, string> = {
  pending: 'در انتظار تأیید',
  confirmed: 'تأییدشده',
  preparing: 'در حال آماده‌سازی',
  shipped: 'ارسال‌شده',
  delivered: 'تحویل‌داده‌شده',
  canceled: 'لغوشده',
};

const ORDER_STATUS_STYLE: Record<string, string> = {
  pending: 'ay-badge-warning',
  confirmed: 'bg-primary/15 border-primary/40 text-primary',
  preparing: 'bg-[#58A6FF]/15 border-[#58A6FF]/40 text-[#58A6FF]',
  shipped: 'bg-[#A78BFA]/15 border-[#A78BFA]/40 text-[#A78BFA]',
  delivered: 'ay-badge-success',
  canceled: 'ay-badge-error',
};

const DELIVERY_METHOD_FA: Record<string, string> = {
  courier: 'پیک شهری شیراز',
  post: 'پست پیشتاز',
  pickup: 'تحویل حضوری',
};

export interface StoreManagementPanelProps {
  initialTab?: StoreTab;
  onDataChanged?: () => void;
}

export function StoreManagementPanel({
  initialTab = 'overview',
  onDataChanged,
}: StoreManagementPanelProps) {
  const { hasPermission, siteSettings, refreshBootstrap } = useApp();

  const canCreate = hasPermission('products.create');
  const canEdit = hasPermission('products.edit');
  const canDelete = hasPermission('products.delete');
  const canViewProducts =
    hasPermission('products.view') || canCreate || canEdit || canDelete;
  const canOrders = hasPermission('orders.manage') || hasPermission('orders.view');
  const canManageOrders = hasPermission('orders.manage');

  const resolveSafeTab = useCallback(
    (tab: StoreTab): StoreTab => {
      if (tab === 'add' && !canCreate) return canViewProducts ? 'products' : 'orders';
      if (tab === 'products' && !canViewProducts) return 'orders';
      if (tab === 'categories' && !canViewProducts) return 'orders';
      if (tab === 'orders' && !canOrders) return canViewProducts ? 'products' : 'overview';
      return tab;
    },
    [canCreate, canOrders, canViewProducts]
  );

  const [activeTab, setActiveTab] = useState<StoreTab>(() => resolveSafeTab(initialTab));
  useEffect(() => {
    setActiveTab(resolveSafeTab(initialTab));
  }, [initialTab, resolveSafeTab]);

  const [data, setData] = useState<AdminDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedCodeKey, setCopiedCodeKey] = useState<string | null>(null);
  const alertAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (errorMsg || notice) {
      alertAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [errorMsg, notice]);

  const copyTrackingText = (key: string, text: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedCodeKey(key);
    setTimeout(() => setCopiedCodeKey((prev) => (prev === key ? null : prev)), 2200);
  };

  // Products state
  const [productQuery, setProductQuery] = useState('');
  const [productFilter, setProductFilter] = useState<ProductFilter>('all');
  const [productCategoryFilter, setProductCategoryFilter] = useState<string>('all');
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [confirmDeleteProdId, setConfirmDeleteProdId] = useState<string | null>(null);

  // Inline edit draft
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState(STORE_CATEGORIES[0].id);
  const [editDescription, setEditDescription] = useState('');
  const [editSku, setEditSku] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editDiscountPrice, setEditDiscountPrice] = useState('');
  const [editStock, setEditStock] = useState('');
  const [editCommission, setEditCommission] = useState('');
  const [editKeywords, setEditKeywords] = useState<string[]>([]);

  // Search keywords modal state
  const [keywordsModalTarget, setKeywordsModalTarget] = useState<'add' | 'edit' | null>(null);

  // Category manager state
  const [newCatName, setNewCatName] = useState('');
  const [newCatShortLabel, setNewCatShortLabel] = useState('');
  const [newCatOrder, setNewCatOrder] = useState('70');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatShortLabel, setEditCatShortLabel] = useState('');
  const [editCatOrder, setEditCatOrder] = useState('10');
  const [deletingCatId, setDeletingCatId] = useState<string | null>(null);
  const [reassignCatName, setReassignCatName] = useState('');

  // Add new product form (single-step with upfront images)
  const [newName, setNewName] = useState('');
  const [newCat, setNewCat] = useState(STORE_CATEGORIES[1]?.id || STORE_CATEGORIES[0].id);
  const [newSupply, setNewSupply] = useState<'warehouse' | 'partner'>('warehouse');
  const [newSellerId, setNewSellerId] = useState('');
  const [newSku, setNewSku] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newDiscountPrice, setNewDiscountPrice] = useState('');
  const [newStock, setNewStock] = useState('10');
  const [newCommission, setNewCommission] = useState(() =>
    String(siteSettings.defaultCommissionRate ?? 12)
  );
  const [newDescription, setNewDescription] = useState('');
  const [newKeywords, setNewKeywords] = useState<string[]>([]);
  const [creatingProd, setCreatingProd] = useState(false);
  const [createProgressText, setCreateProgressText] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string>('');
  const [galleryFiles, setGalleryFiles] = useState<{ id: string; file: File; previewUrl: string }[]>([]);
  const [coverDragging, setCoverDragging] = useState(false);
  const [galleryDragging, setGalleryDragging] = useState(false);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

  useEffect(() => {
    return () => {
      if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    };
  }, [coverPreviewUrl]);

  const galleryPreviewsRef = useRef(galleryFiles);
  galleryPreviewsRef.current = galleryFiles;
  useEffect(() => {
    return () => {
      for (const item of galleryPreviewsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const pickCoverFile = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setErrorMsg(`فایل «${file.name}» مجاز نیست. فقط فرمت‌های تصویر استاندارد پذیرفته می‌شوند.`);
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setErrorMsg(`حجم تصویر «${file.name}» نباید بیشتر از ۵ مگابایت باشد.`);
      return;
    }
    setErrorMsg(null);
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    setCoverFile(file);
    setCoverPreviewUrl(URL.createObjectURL(file));
    if (coverInputRef.current) coverInputRef.current.value = '';
  };

  const clearCoverFile = () => {
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    setCoverFile(null);
    setCoverPreviewUrl('');
    if (coverInputRef.current) coverInputRef.current.value = '';
  };

  const addGalleryFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remainingSlots = Math.max(0, 6 - galleryFiles.length);
    if (remainingSlots === 0) {
      setErrorMsg('حداکثر ۶ تصویر برای گالری محصول قابل انتخاب است.');
      return;
    }
    const added: { id: string; file: File; previewUrl: string }[] = [];
    for (const file of Array.from(files).slice(0, remainingSlots)) {
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        setErrorMsg(`فایل «${file.name}» مجاز نیست. فقط فرمت‌های تصویر استاندارد پذیرفته می‌شوند.`);
        continue;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setErrorMsg(`حجم تصویر «${file.name}» بیشتر از ۵ مگابایت است.`);
        continue;
      }
      added.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }
    if (added.length > 0) {
      setErrorMsg(null);
      setGalleryFiles((prev) => [...prev, ...added]);
    }
    if (galleryInputRef.current) galleryInputRef.current.value = '';
  };

  const removeGalleryFile = (id: string) => {
    setGalleryFiles((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  // Orders state
  const [orderQuery, setOrderQuery] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<OrderStatusFilter>('all');
  const [orderSupplyFilter, setOrderSupplyFilter] = useState<'all' | 'warehouse' | 'partner'>('all');
  const [orderNoteDrafts, setOrderNoteDrafts] = useState<Record<string, string>>({});
  const [orderPostCodeDrafts, setOrderPostCodeDrafts] = useState<Record<string, string>>({});
  const [orderCancelDrafts, setOrderCancelDrafts] = useState<Record<string, string>>({});
  const [confirmCancelOrderId, setConfirmCancelOrderId] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setNotice(msg);
    setErrorMsg(null);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const loadStoreData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const payload = await apiFetch<AdminDashboardPayload>('/api/v1/admin/dashboard');
      setData(payload);
      if (payload.salons.length > 0) {
        setNewSellerId((prev) => prev || String(payload.salons[0].id));
      }
      if (payload.nextProductSku) {
        setNewSku((prev) => prev.trim() || payload.nextProductSku || '');
      }
      if (typeof payload.defaultCommissionRate === 'number') {
        setNewCommission(String(payload.defaultCommissionRate));
      }
      if (Array.isArray(payload.productCategories) && payload.productCategories.length > 0) {
        const activeNames = payload.productCategories.filter((c) => c.isActive).map((c) => c.name);
        if (activeNames.length > 0) {
          setNewCat((prev) => (activeNames.includes(prev) ? prev : activeNames[0]));
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'دریافت اطلاعات فروشگاه انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStoreData();
  }, [loadStoreData]);

  const products = useMemo(() => data?.products ?? [], [data]);
  const orders = useMemo(() => data?.orders ?? [], [data]);
  const salons = useMemo(() => data?.salons ?? [], [data]);
  const managedCategories: ProductCategoryItem[] = useMemo(
    () =>
      data?.productCategories && data.productCategories.length > 0
        ? data.productCategories
        : STORE_CATEGORIES.map((c, idx) => ({
            id: `default-cat-${idx + 1}`,
            name: c.id,
            shortLabel: c.shortLabel,
            sortOrder: (idx + 1) * 10,
            isActive: true,
            productCount: 0,
          })),
    [data]
  );
  const configuredCommissionRate =
    typeof data?.defaultCommissionRate === 'number'
      ? data.defaultCommissionRate
      : siteSettings.defaultCommissionRate ?? 12;

  const metrics = useMemo(() => {
    const totalProducts = products.length;
    const activeProducts = products.filter((p) => Number(p.is_active) === 1).length;
    const lowStockProducts = products.filter(
      (p) => Number(p.is_active) === 1 && Number(p.stock_qty) <= 5
    );
    const inactiveProducts = products.filter((p) => Number(p.is_active) !== 1).length;

    const pendingOrders = orders.filter((o) => o.status === 'pending').length;
    const activeOrders = orders.filter((o) =>
      ['pending', 'confirmed', 'preparing', 'shipped'].includes(o.status)
    ).length;
    const deliveredOrders = orders.filter((o) => o.status === 'delivered').length;
    const canceledOrders = orders.filter((o) => o.status === 'canceled').length;

    let grossRevenue = 0;
    let platformShare = 0;
    let sellerPayout = 0;
    for (const o of orders) {
      if (o.status === 'canceled') continue;
      grossRevenue += Number(o.total_price || 0);
      platformShare += Number(o.platform_net_share || 0);
      sellerPayout += Number(o.seller_payout || 0);
    }

    return {
      totalProducts,
      activeProducts,
      lowStockProducts,
      inactiveProducts,
      totalOrders: orders.length,
      pendingOrders,
      activeOrders,
      deliveredOrders,
      canceledOrders,
      grossRevenue,
      platformShare,
      sellerPayout,
    };
  }, [products, orders]);

  const productCategories = useMemo(() => {
    const set = new Set<string>();
    for (const c of managedCategories) {
      if (c.name && c.name !== 'همه') set.add(c.name);
    }
    for (const p of products) {
      const cat = String(p.category || '').trim();
      if (cat) set.add(cat);
    }
    return Array.from(set);
  }, [managedCategories, products]);

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (productFilter === 'warehouse' && p.supply_type !== 'warehouse') return false;
      if (productFilter === 'partner' && p.supply_type !== 'partner') return false;
      if (productFilter === 'low_stock' && Number(p.stock_qty) > 5) return false;
      if (productFilter === 'inactive' && Number(p.is_active) === 1) return false;
      if (productCategoryFilter !== 'all' && String(p.category || '') !== productCategoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.sku || '').toLowerCase().includes(q) ||
        String(p.seller_name || '').toLowerCase().includes(q) ||
        String(p.category || '').toLowerCase().includes(q)
      );
    });
  }, [products, productQuery, productFilter, productCategoryFilter]);

  const filteredOrders = useMemo(() => {
    const q = orderQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
      if (orderSupplyFilter !== 'all' && o.supply_type !== orderSupplyFilter) return false;
      if (!q) return true;
      return (
        String(o.order_code || '').toLowerCase().includes(q) ||
        String(o.customer_name || '').toLowerCase().includes(q) ||
        String(o.customer_phone || '').includes(q) ||
        String(o.product_name || '').toLowerCase().includes(q)
      );
    });
  }, [orders, orderQuery, orderStatusFilter, orderSupplyFilter]);

  const openEditProduct = (p: Record<string, unknown>) => {
    const pid = String(p.id);
    if (editingProdId === pid) {
      setEditingProdId(null);
      return;
    }
    setEditingProdId(pid);
    setEditName(String(p.name || ''));
    setEditCategory(String(p.category || STORE_CATEGORIES[1]?.id || STORE_CATEGORIES[0].id));
    setEditDescription(String(p.description || ''));
    setEditSku(String(p.sku || ''));
    setEditPrice(String(p.price ?? ''));
    setEditDiscountPrice(p.discount_price ? String(p.discount_price) : '');
    setEditStock(String(p.stock_qty ?? 0));
    setEditCommission(String(p.commission_rate ?? 0));
    setEditKeywords(parseKeywordList(String(p.search_keywords || '')));
  };

  const handleSaveProductEdit = async (pid: string, supplyType: string) => {
    setBusyId(pid);
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/admin/products/${encodeURIComponent(pid)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          category: editCategory,
          description: editDescription.trim(),
          sku: editSku.trim(),
          price: Number(editPrice),
          discountPrice: editDiscountPrice.trim() ? Number(editDiscountPrice) : null,
          stockQty: Number(editStock),
          commissionRate: supplyType === 'warehouse' ? 0 : Number(editCommission),
          searchKeywords: editKeywords,
        }),
      });
      setEditingProdId(null);
      showToast('اطلاعات و کلمات کلیدی محصول با موفقیت ذخیره شد.');
      await loadStoreData();
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ذخیره تغییرات محصول انجام نشد.');
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickAdjustStock = async (p: Record<string, unknown>, delta: number) => {
    const pid = String(p.id);
    const nextQty = Math.max(0, Number(p.stock_qty || 0) + delta);
    setBusyId(`stock-${pid}`);
    try {
      await apiFetch(`/api/v1/admin/products/${encodeURIComponent(pid)}`, {
        method: 'PATCH',
        body: JSON.stringify({ stockQty: nextQty }),
      });
      await loadStoreData();
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'به‌روزرسانی موجودی انجام نشد.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleProductActive = async (p: Record<string, unknown>) => {
    const pid = String(p.id);
    const nextActive = Number(p.is_active) !== 1;
    setBusyId(`active-${pid}`);
    try {
      await apiFetch(`/api/v1/admin/products/${encodeURIComponent(pid)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: nextActive }),
      });
      showToast(nextActive ? 'محصول در فروشگاه فعال شد.' : 'محصول از فروشگاه پنهان شد.');
      await loadStoreData();
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت محصول انجام نشد.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteProduct = async (pid: string) => {
    setBusyId(`del-${pid}`);
    try {
      await apiFetch(`/api/v1/admin/products/${encodeURIComponent(pid)}`, { method: 'DELETE' });
      setConfirmDeleteProdId(null);
      if (editingProdId === pid) setEditingProdId(null);
      showToast('محصول با موفقیت حذف شد.');
      await loadStoreData();
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حذف محصول انجام نشد.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingProd) return;
    setErrorMsg(null);

    const parsedPrice = Number(newPrice);
    if (!newName.trim() || newName.trim().length < 2) {
      setErrorMsg('لطفاً نام محصول (حداقل ۲ حرف) را وارد کنید.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 10000) {
      setErrorMsg('قیمت اصلی محصول باید حداقل ۱۰٬۰۰۰ تومان باشد.');
      return;
    }
    if (newDiscountPrice.trim()) {
      const parsedDiscount = Number(newDiscountPrice);
      if (!Number.isFinite(parsedDiscount) || parsedDiscount <= 0 || parsedDiscount >= parsedPrice) {
        setErrorMsg('قیمت با تخفیف باید کمتر از قیمت اصلی و بیشتر از صفر باشد.');
        return;
      }
    }

    setCreatingProd(true);
    setCreateProgressText('در حال ثبت اطلاعات محصول...');
    const productTitle = newName.trim();
    const uploadWarnings: string[] = [];

    try {
      const res = await apiFetch<{ id: string; slug: string; sku?: string; commissionRate?: number }>(
        '/api/v1/admin/products',
        {
          method: 'POST',
          body: JSON.stringify({
            name: productTitle,
            category: newCat,
            supplyType: newSupply,
            sellerSalonId: newSupply === 'partner' ? newSellerId : undefined,
            sku: newSku.trim() || undefined,
            price: parsedPrice,
            discountPrice: newDiscountPrice.trim() ? Number(newDiscountPrice) : null,
            stockQty: Math.max(0, Math.floor(Number(newStock) || 0)),
            commissionRate:
              newSupply === 'warehouse'
                ? 0
                : newCommission.trim() !== ''
                  ? Number(newCommission)
                  : configuredCommissionRate,
            description: newDescription.trim() || undefined,
            searchKeywords: newKeywords,
          }),
        }
      );

      if (coverFile) {
        setCreateProgressText('در حال بارگذاری تصویر اصلی محصول...');
        try {
          const fd = new FormData();
          fd.append('file', coverFile);
          fd.append('entityType', 'product_cover');
          fd.append('entityId', res.id);
          fd.append('altText', productTitle);
          fd.append('sortOrder', '0');
          await apiUploadFormData('/api/v1/media/upload', fd);
        } catch (upErr) {
          uploadWarnings.push(
            upErr instanceof Error ? `تصویر اصلی: ${upErr.message}` : 'بارگذاری تصویر اصلی ناموفق بود.'
          );
        }
      }

      if (galleryFiles.length > 0) {
        for (let i = 0; i < galleryFiles.length; i += 1) {
          setCreateProgressText(
            `در حال بارگذاری تصاویر گالری (${toFaDigits(i + 1)} از ${toFaDigits(galleryFiles.length)})...`
          );
          try {
            const fd = new FormData();
            fd.append('file', galleryFiles[i].file);
            fd.append('entityType', 'product_gallery');
            fd.append('entityId', res.id);
            fd.append('altText', `${productTitle} - تصویر ${toFaDigits(i + 1)}`);
            fd.append('sortOrder', String(i));
            await apiUploadFormData('/api/v1/media/upload', fd);
          } catch (upErr) {
            uploadWarnings.push(
              upErr instanceof Error
                ? `تصویر گالری ${toFaDigits(i + 1)}: ${upErr.message}`
                : `بارگذاری تصویر گالری ${toFaDigits(i + 1)} ناموفق بود.`
            );
          }
        }
      }

      // Clean form completely and prepare next auto SKU / commission
      setNewName('');
      setNewSku('');
      setNewPrice('');
      setNewDiscountPrice('');
      setNewDescription('');
      setNewKeywords([]);
      setNewStock('10');
      setNewCommission(String(configuredCommissionRate));
      clearCoverFile();
      for (const item of galleryFiles) URL.revokeObjectURL(item.previewUrl);
      setGalleryFiles([]);

      await loadStoreData();
      void refreshBootstrap();
      onDataChanged?.();
      setActiveTab('products');

      if (uploadWarnings.length > 0) {
        setErrorMsg(
          `محصول «${productTitle}» با کد ${res.sku || 'خودکار'} ثبت شد، اما در بارگذاری برخی تصاویر خطا رخ داد: ${uploadWarnings.join(' | ')}`
        );
      } else {
        showToast(
          `محصول «${productTitle}» با کد ${res.sku || 'خودکار'} و تمام اطلاعات و تصاویر با موفقیت ثبت و منتشر شد.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'افزودن محصول انجام نشد.');
    } finally {
      setCreatingProd(false);
      setCreateProgressText('');
    }
  };

  // Category CRUD handlers
  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newCatName.trim();
    if (cleanName.length < 2) {
      setErrorMsg('نام دسته‌بندی باید حداقل ۲ حرف باشد.');
      return;
    }
    setBusyId('cat-create');
    setErrorMsg(null);
    try {
      await apiFetch('/api/v1/admin/store/categories', {
        method: 'POST',
        body: JSON.stringify({
          name: cleanName,
          shortLabel: newCatShortLabel.trim() || cleanName,
          sortOrder: Number(newCatOrder) || 70,
        }),
      });
      setNewCatName('');
      setNewCatShortLabel('');
      setNewCatOrder(String((managedCategories.length + 2) * 10));
      showToast(`دسته‌بندی «${cleanName}» با موفقیت اضافه شد.`);
      await loadStoreData();
      await refreshBootstrap();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ثبت دسته‌بندی انجام نشد.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveCategoryEdit = async (cat: ProductCategoryItem) => {
    const cleanName = editCatName.trim();
    if (cleanName.length < 2) {
      setErrorMsg('نام دسته‌بندی باید حداقل ۲ حرف باشد.');
      return;
    }
    setBusyId(`cat-${cat.id}`);
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/admin/store/categories/${encodeURIComponent(cat.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: cleanName,
          shortLabel: editCatShortLabel.trim() || cleanName,
          sortOrder: Number(editCatOrder) || 10,
        }),
      });
      setEditingCatId(null);
      showToast('دسته‌بندی با موفقیت به‌روزرسانی شد و محصولات مرتبط هم هماهنگ شدند.');
      await loadStoreData();
      await refreshBootstrap();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ویرایش دسته‌بندی انجام نشد.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleCategoryActive = async (cat: ProductCategoryItem) => {
    setBusyId(`cat-act-${cat.id}`);
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/admin/store/categories/${encodeURIComponent(cat.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !cat.isActive }),
      });
      showToast(
        !cat.isActive ? `دسته‌بندی «${cat.name}» فعال شد.` : `دسته‌بندی «${cat.name}» موقتاً پنهان شد.`
      );
      await loadStoreData();
      await refreshBootstrap();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت دسته‌بندی انجام نشد.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteCategory = async (cat: ProductCategoryItem) => {
    setBusyId(`cat-del-${cat.id}`);
    setErrorMsg(null);
    try {
      const qs =
        cat.productCount > 0 && reassignCatName
          ? `?reassignTo=${encodeURIComponent(reassignCatName)}`
          : '';
      await apiFetch(`/api/v1/admin/store/categories/${encodeURIComponent(cat.id)}${qs}`, {
        method: 'DELETE',
      });
      setDeletingCatId(null);
      setReassignCatName('');
      showToast(`دسته‌بندی «${cat.name}» با موفقیت حذف شد.`);
      await loadStoreData();
      await refreshBootstrap();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حذف دسته‌بندی انجام نشد.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOrderStatus = async (
    ord: StoreOrderRow,
    status: Exclude<OrderStatusFilter, 'all'>
  ) => {
    setBusyId(`ord-${ord.id}`);
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/admin/orders/${encodeURIComponent(ord.id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          trackingNote: (orderNoteDrafts[ord.id] ?? ord.tracking_note ?? '').trim() || undefined,
          trackingCodePost:
            (orderPostCodeDrafts[ord.id] ?? ord.tracking_code_post ?? '').trim() || undefined,
          rejectionReason:
            status === 'canceled'
              ? (orderCancelDrafts[ord.id] ?? '').trim() || undefined
              : undefined,
        }),
      });
      setConfirmCancelOrderId(null);
      showToast(
        status === 'canceled'
          ? 'سفارش لغو شد و موجودی کالا به انبار بازگردانده شد.'
          : status === ord.status
            ? 'یادداشت پیگیری و کد رهگیری مرسوله با موفقیت ذخیره شد.'
            : `وضعیت سفارش به «${ORDER_STATUS_FA[status]}» تغییر یافت.`
      );
      await loadStoreData();
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت سفارش انجام نشد.');
    } finally {
      setBusyId(null);
    }
  };

  const navTabs: { id: StoreTab; label: string; icon: string; badge?: number }[] = [
    { id: 'overview', label: 'نمای کلی و آمار', icon: 'analytics' },
    ...(canViewProducts
      ? [
          {
            id: 'products' as StoreTab,
            label: 'مدیریت محصولات',
            icon: 'inventory_2',
            badge: metrics.totalProducts,
          },
        ]
      : []),
    ...(canCreate
      ? [{ id: 'add' as StoreTab, label: 'افزودن محصول', icon: 'add_box' }]
      : []),
    ...(canViewProducts
      ? [
          {
            id: 'categories' as StoreTab,
            label: 'مدیریت دسته‌بندی‌ها',
            icon: 'category',
            badge: managedCategories.length,
          },
        ]
      : []),
    ...(canOrders
      ? [
          {
            id: 'orders' as StoreTab,
            label: 'مدیریت سفارش‌ها',
            icon: 'local_shipping',
            badge: metrics.pendingOrders > 0 ? metrics.pendingOrders : undefined,
          },
        ]
      : []),
  ];

  return (
    <section className="flex flex-col gap-gutter-md">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-pearl">
            پنل تخصصی مدیریت فروشگاه
          </h1>
          <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
            افزودن و ویرایش محصولات، مدیریت موجودی و تصاویر، بررسی کمیسیون و پیگیری کامل سفارش‌ها
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadStoreData()}
            className="min-h-[40px] px-3.5 rounded-xl bg-surface-container border border-outline-variant text-pearl font-label text-label-sm inline-flex items-center gap-1.5 hover:border-primary disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              refresh
            </span>
            <span>به‌روزرسانی</span>
          </button>
          <Link
            to="/store"
            className="min-h-[40px] px-4 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm inline-flex items-center gap-1.5 hover:bg-primary hover:text-on-primary transition-colors"
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              open_in_new
            </span>
            <span>مشاهده فروشگاه</span>
          </Link>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-outline-variant pb-3">
        {navTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[40px] px-4 rounded-xl border font-label text-label-sm inline-flex items-center gap-2 transition-colors ${
              activeTab === tab.id
                ? 'bg-primary text-on-primary border-primary'
                : 'bg-surface-container border-outline-variant text-pearl hover:border-primary'
            }`}
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              {tab.icon}
            </span>
            <span>{tab.label}</span>
            {tab.badge !== undefined && (
              <span
                className={`px-1.5 py-0.5 rounded-md text-label-sm tabular-nums ${
                  activeTab === tab.id
                    ? 'bg-on-primary/20 text-on-primary'
                    : tab.id === 'orders' && metrics.pendingOrders > 0
                      ? 'bg-[#F4B860]/20 text-[#F4B860]'
                      : 'bg-surface-container-low text-on-surface-variant'
                }`}
              >
                {toFaDigits(tab.badge)}
              </span>
            )}
          </button>
        ))}
      </div>

      <div ref={alertAnchorRef} className="flex flex-col gap-2">
        {notice && (
          <StatusAlert variant="success" message={notice} onDismiss={() => setNotice(null)} />
        )}
        {errorMsg && (
          <StatusAlert variant="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
        )}
      </div>

      {loading && !data ? (
        <div className="bg-surface-container border border-outline-variant rounded-2xl p-10 text-center text-on-surface-variant">
          در حال بارگذاری اطلاعات فروشگاه...
        </div>
      ) : (
        <>
          {/* 1. STORE OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="flex flex-col gap-gutter-md">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-surface-container border border-outline-variant flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">محصولات فعال</span>
                  <span className="font-headline text-headline-sm text-pearl tabular-nums">
                    {toFaDigits(metrics.activeProducts)}{' '}
                    <span className="font-body text-body-sm text-on-surface-variant">
                      از {toFaDigits(metrics.totalProducts)}
                    </span>
                  </span>
                </div>
                <div className="p-4 rounded-2xl bg-surface-container border border-[#F4B860]/35 flex flex-col gap-1">
                  <span className="font-label text-label-sm text-[#F4B860]">سفارش در انتظار</span>
                  <span className="font-headline text-headline-sm text-pearl tabular-nums">
                    {toFaDigits(metrics.pendingOrders)}
                  </span>
                </div>
                <div className="p-4 rounded-2xl bg-surface-container border border-primary/35 flex flex-col gap-1">
                  <span className="font-label text-label-sm text-primary">فروش کل (غیرلغوشده)</span>
                  <span className="font-title text-title-lg text-pearl tabular-nums">
                    {formatToman(metrics.grossRevenue)}
                  </span>
                </div>
                <div className="p-4 rounded-2xl bg-surface-container border border-[#32C48D]/35 flex flex-col gap-1">
                  <span className="font-label text-label-sm text-[#32C48D]">سهم خالص پلتفرم</span>
                  <span className="font-title text-title-lg text-pearl tabular-nums">
                    {formatToman(metrics.platformShare)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-on-surface-variant">کل سفارش‌ها</span>
                  <span className="font-title text-title-md text-pearl tabular-nums">
                    {toFaDigits(metrics.totalOrders)}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-on-surface-variant">تحویل‌شده</span>
                  <span className="font-title text-title-md text-[#32C48D] tabular-nums">
                    {toFaDigits(metrics.deliveredOrders)}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-on-surface-variant">سهم همکاران</span>
                  <span className="font-title text-title-md text-pearl tabular-nums">
                    {formatToman(metrics.sellerPayout)}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-on-surface-variant">کالاهای کم‌موجود</span>
                  <span
                    className={`font-title text-title-md tabular-nums ${
                      metrics.lowStockProducts.length > 0 ? 'text-[#F4B860]' : 'text-pearl'
                    }`}
                  >
                    {toFaDigits(metrics.lowStockProducts.length)}
                  </span>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="flex flex-wrap gap-2.5">
                {canCreate && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('add')}
                    className="min-h-[42px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                      add
                    </span>
                    <span>افزودن محصول جدید</span>
                  </button>
                )}
                {canOrders && (
                  <button
                    type="button"
                    onClick={() => {
                      setOrderStatusFilter('pending');
                      setActiveTab('orders');
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-surface-container border border-outline-variant text-pearl font-label text-label-sm hover:border-primary"
                  >
                    بررسی سفارش‌های منتظر تأیید ({toFaDigits(metrics.pendingOrders)})
                  </button>
                )}
                {canViewProducts && metrics.lowStockProducts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setProductFilter('low_stock');
                      setActiveTab('products');
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-[#F4B860]/10 border border-[#F4B860]/40 text-[#F4B860] font-label text-label-sm"
                  >
                    مدیریت کالاهای کم‌موجود ({toFaDigits(metrics.lowStockProducts.length)})
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Low Stock Alerts */}
                <div className="bg-surface-container border border-outline-variant rounded-2xl p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-title text-title-md text-pearl">هشدار کمبود موجودی</h2>
                    {canViewProducts && (
                      <button
                        type="button"
                        onClick={() => {
                          setProductFilter('low_stock');
                          setActiveTab('products');
                        }}
                        className="font-label text-label-sm text-primary hover:underline"
                      >
                        مشاهده همه
                      </button>
                    )}
                  </div>
                  {metrics.lowStockProducts.length === 0 ? (
                    <p className="font-body text-body-sm text-[#32C48D]">
                      موجودی تمامی محصولات فعال در سطح مناسب است.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {metrics.lowStockProducts.slice(0, 5).map((p) => (
                        <div
                          key={String(p.id)}
                          className="p-3 rounded-xl bg-surface-container-low border border-outline-variant flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="font-body text-body-md text-pearl truncate">
                              {String(p.name)}
                            </p>
                            <p className="font-label text-label-sm text-on-surface-variant truncate">
                              {String(p.seller_name)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-label text-label-sm text-[#F4B860] tabular-nums">
                              موجودی: {toFaDigits(Number(p.stock_qty))}
                            </span>
                            {canEdit && (
                              <button
                                type="button"
                                disabled={busyId === `stock-${String(p.id)}`}
                                onClick={() => void handleQuickAdjustStock(p, 5)}
                                className="min-h-[32px] px-2.5 rounded-lg bg-primary/15 border border-primary/40 text-primary font-label text-label-sm"
                              >
                                +۵
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Recent Orders */}
                <div className="bg-surface-container border border-outline-variant rounded-2xl p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-title text-title-md text-pearl">آخرین سفارش‌های فروشگاه</h2>
                    {canOrders && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('orders')}
                        className="font-label text-label-sm text-primary hover:underline"
                      >
                        مدیریت سفارش‌ها
                      </button>
                    )}
                  </div>
                  {orders.length === 0 ? (
                    <p className="font-body text-body-sm text-on-surface-variant">
                      هنوز سفارشی در فروشگاه ثبت نشده است.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {orders.slice(0, 5).map((ord) => (
                        <div
                          key={ord.id}
                          className="p-3 rounded-xl bg-surface-container-low border border-outline-variant flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="font-body text-body-md text-pearl truncate">
                              {ord.product_name} ({toFaDigits(ord.quantity)})
                            </p>
                            <p className="font-label text-label-sm text-on-surface-variant tabular-nums">
                              {ord.customer_name} · {formatToman(ord.total_price)}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-md border font-label text-label-sm shrink-0 ${
                              ORDER_STATUS_STYLE[ord.status] ||
                              'bg-surface-container border-outline-variant text-on-surface-variant'
                            }`}
                          >
                            {ORDER_STATUS_FA[ord.status] || ord.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 2. PRODUCTS MANAGEMENT */}
          {activeTab === 'products' && canViewProducts && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="search"
                  placeholder="جست‌وجو در نام کالا، کد کالا، فروشنده یا دسته‌بندی..."
                  value={productQuery}
                  onChange={(e) => setProductQuery(e.target.value)}
                  className="flex-1 min-h-[44px] px-3.5 bg-surface-container border border-outline-variant rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
                <select
                  value={productCategoryFilter}
                  onChange={(e) => setProductCategoryFilter(e.target.value)}
                  className="min-h-[44px] px-3.5 bg-surface-container border border-outline-variant rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                >
                  <option value="all">همه دسته‌بندی‌ها</option>
                  {productCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'all', label: `همه (${toFaDigits(products.length)})` },
                    { id: 'warehouse', label: 'انبار مرکزی' },
                    { id: 'partner', label: 'فروشندگان همکار' },
                    {
                      id: 'low_stock',
                      label: `کم‌موجود (${toFaDigits(metrics.lowStockProducts.length)})`,
                    },
                    {
                      id: 'inactive',
                      label: `غیرفعال (${toFaDigits(metrics.inactiveProducts)})`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setProductFilter(f.id)}
                    className={`min-h-[36px] px-3.5 rounded-xl border font-label text-label-sm ${
                      productFilter === f.id
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-container border-outline-variant text-pearl hover:border-primary'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {filteredProducts.length === 0 ? (
                <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center text-on-surface-variant">
                  محصولی مطابق فیلتر انتخاب‌شده یافت نشد.
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {filteredProducts.map((p) => {
                    const pid = String(p.id);
                    const editing = editingProdId === pid;
                    const confirmingDel = confirmDeleteProdId === pid;
                    const isActive = Number(p.is_active) === 1;
                    const stockQty = Number(p.stock_qty || 0);
                    const supplyType = String(p.supply_type || 'warehouse');

                    return (
                      <article
                        key={pid}
                        className={`bg-surface-container border rounded-2xl p-4 flex flex-col gap-3 ${
                          !isActive ? 'border-outline-variant opacity-80' : 'border-outline-variant'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <SafeImage
                              src={String(p.cover_image_key || IMAGES.productSkincare)}
                              alt={String(p.name)}
                              className="w-16 h-16 rounded-xl object-cover border border-outline-variant shrink-0 bg-surface-container-low"
                            />
                            <div className="min-w-0 flex flex-col gap-1">
                              <div className="flex items-center flex-wrap gap-2">
                                <h2 className="font-title text-title-md text-pearl truncate">
                                  {String(p.name)}
                                </h2>
                                <span
                                  className={`font-label text-label-sm px-2 py-0.5 rounded-md border ${
                                    isActive
                                      ? 'bg-[#32C48D]/15 border-[#32C48D]/40 text-[#32C48D]'
                                      : 'bg-surface-container-low border-outline-variant text-on-surface-variant'
                                  }`}
                                >
                                  {isActive ? 'فعال' : 'پنهان'}
                                </span>
                                {stockQty <= 5 && (
                                  <span className="font-label text-label-sm px-2 py-0.5 rounded-md bg-[#F4B860]/15 border border-[#F4B860]/40 text-[#F4B860]">
                                    کم‌موجود
                                  </span>
                                )}
                              </div>
                              <p className="font-label text-label-sm text-on-surface-variant tabular-nums flex flex-wrap gap-x-2 gap-y-0.5">
                                <span>{String(p.category || 'عمومی')}</span>
                                <span>· {String(p.seller_name)}</span>
                                <span>· قیمت: {formatToman(Number(p.price))}</span>
                                {p.discount_price ? (
                                  <span className="text-primary">
                                    · با تخفیف: {formatToman(Number(p.discount_price))}
                                  </span>
                                ) : null}
                                <span>· کمیسیون: {toFaDigits(Number(p.commission_rate || 0))}٪</span>
                                {p.sku ? <span dir="ltr">· {String(p.sku)}</span> : null}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center flex-wrap gap-2 shrink-0">
                            {canEdit && (
                              <div className="inline-flex items-center rounded-xl bg-surface-container-low border border-outline-variant overflow-hidden">
                                <button
                                  type="button"
                                  disabled={busyId === `stock-${pid}` || stockQty <= 0}
                                  onClick={() => void handleQuickAdjustStock(p, -1)}
                                  className="min-h-[36px] px-2.5 text-pearl hover:bg-surface-container disabled:opacity-40"
                                  aria-label="کاهش موجودی"
                                >
                                  −
                                </button>
                                <span className="px-2.5 font-label text-label-sm text-pearl tabular-nums">
                                  {toFaDigits(stockQty)} عدد
                                </span>
                                <button
                                  type="button"
                                  disabled={busyId === `stock-${pid}`}
                                  onClick={() => void handleQuickAdjustStock(p, 1)}
                                  className="min-h-[36px] px-2.5 text-primary hover:bg-surface-container disabled:opacity-40"
                                  aria-label="افزایش موجودی"
                                >
                                  +
                                </button>
                              </div>
                            )}

                            {canEdit && (
                              <button
                                type="button"
                                disabled={busyId === `active-${pid}`}
                                onClick={() => void handleToggleProductActive(p)}
                                className="min-h-[36px] px-3 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary"
                              >
                                {isActive ? 'پنهان کردن' : 'نمایش'}
                              </button>
                            )}

                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditProduct(p)}
                                className="min-h-[36px] px-3 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm"
                              >
                                {editing ? 'بستن' : 'ویرایش و تصاویر'}
                              </button>
                            )}

                            {canDelete && (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDeleteProdId(confirmingDel ? null : pid)
                                }
                                className="min-h-[36px] px-3 rounded-xl bg-surface-container-low border border-error/40 text-error font-label text-label-sm"
                              >
                                حذف
                              </button>
                            )}
                          </div>
                        </div>

                        {confirmingDel && (
                          <div className="p-3 rounded-xl bg-error/10 border border-error/35 flex items-center justify-between flex-wrap gap-2">
                            <span className="font-body text-body-sm text-pearl">
                              آیا از حذف «{String(p.name)}» از فروشگاه مطمئن هستید؟
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteProdId(null)}
                                className="min-h-[34px] px-3 rounded-lg bg-surface-container border border-outline text-pearl font-label text-label-sm"
                              >
                                انصراف
                              </button>
                              <button
                                type="button"
                                disabled={busyId === `del-${pid}`}
                                onClick={() => void handleDeleteProduct(pid)}
                                className="min-h-[34px] px-3 rounded-lg bg-error text-on-primary font-label text-label-sm"
                              >
                                تأیید حذف
                              </button>
                            </div>
                          </div>
                        )}

                        {editing && (
                          <div className="flex flex-col gap-3 pt-3 border-t border-outline-variant">
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                              <div className="flex flex-col gap-1">
                                <label className="font-label text-label-sm text-on-surface-variant">
                                  نام محصول
                                </label>
                                <input
                                  type="text"
                                  value={editName}
                                  onChange={(e) => setEditName(e.target.value)}
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label className="font-label text-label-sm text-on-surface-variant">
                                  دسته‌بندی
                                </label>
                                <select
                                  value={editCategory}
                                  onChange={(e) => setEditCategory(e.target.value)}
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface"
                                >
                                  {productCategories.map((cat) => (
                                    <option key={cat} value={cat}>
                                      {cat}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="flex flex-col gap-1">
                                <label className="font-label text-label-sm text-on-surface-variant">
                                  کد کالا
                                </label>
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={editSku}
                                  onChange={(e) => setEditSku(e.target.value)}
                                  className="min-h-[40px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-xl text-on-surface"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label className="font-label text-label-sm text-on-surface-variant">
                                  موجودی
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  value={editStock}
                                  onChange={(e) => setEditStock(e.target.value)}
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface tabular-nums"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label className="font-label text-label-sm text-on-surface-variant">
                                  قیمت اصلی (تومان)
                                </label>
                                <input
                                  type="number"
                                  min={1000}
                                  value={editPrice}
                                  onChange={(e) => setEditPrice(e.target.value)}
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface tabular-nums"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label className="font-label text-label-sm text-on-surface-variant">
                                  قیمت با تخفیف (اختیاری)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  value={editDiscountPrice}
                                  onChange={(e) => setEditDiscountPrice(e.target.value)}
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface tabular-nums"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label className="font-label text-label-sm text-on-surface-variant">
                                  درصد کمیسیون پلتفرم
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  max={50}
                                  disabled={supplyType === 'warehouse'}
                                  value={editCommission}
                                  onChange={(e) => setEditCommission(e.target.value)}
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface tabular-nums disabled:opacity-50"
                                />
                              </div>
                              <div className="flex items-end">
                                <button
                                  type="button"
                                  disabled={busyId === pid}
                                  onClick={() => void handleSaveProductEdit(pid, supplyType)}
                                  className="w-full min-h-[40px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
                                >
                                  {busyId === pid ? 'در حال ذخیره...' : 'ذخیره تغییرات'}
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-col gap-1">
                              <label className="font-label text-label-sm text-on-surface-variant">
                                توضیحات محصول
                              </label>
                              <textarea
                                rows={2}
                                value={editDescription}
                                onChange={(e) => setEditDescription(e.target.value)}
                                className="p-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface font-body text-body-sm"
                              />
                            </div>

                            {/* Search keywords trigger for edit */}
                            <div className="rounded-xl bg-surface-container-low border border-outline-variant p-3 flex items-center justify-between flex-wrap gap-2">
                              <div className="flex flex-col gap-0.5 min-w-0">
                                <span className="font-label text-label-sm text-pearl">
                                  کلمات کلیدی و حالت‌های جستجو ({toFaDigits(editKeywords.length)})
                                </span>
                                <span className="font-body text-[12px] text-on-surface-variant truncate">
                                  {editKeywords.length > 0
                                    ? editKeywords.slice(0, 6).join('، ')
                                    : 'هنوز واژه جایگزینی برای راحت‌تر پیدا شدن محصول ثبت نشده است.'}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setKeywordsModalTarget('edit')}
                                className="min-h-[38px] px-3.5 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm inline-flex items-center gap-1.5 shrink-0"
                              >
                                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                                  manage_search
                                </span>
                                <span>تنظیم حالت‌های جستجو</span>
                              </button>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              <MediaUploader
                                entityType="product_cover"
                                entityId={pid}
                                currentUrl={p.cover_image_key ? String(p.cover_image_key) : undefined}
                                label="تصویر اصلی محصول"
                                onUploaded={() => void loadStoreData()}
                              />
                              <MediaUploader
                                entityType="product_gallery"
                                entityId={pid}
                                label="گالری تصاویر محصول"
                                multiple
                                onUploaded={() => void loadStoreData()}
                              />
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 3. ADD NEW PRODUCT (SINGLE STEP WITH IMAGES) */}
          {activeTab === 'add' && canCreate && (
            <form
              onSubmit={handleCreateProduct}
              className="bg-surface-container border border-outline-variant rounded-2xl p-5 flex flex-col gap-5"
            >
              <div className="flex items-start justify-between flex-wrap gap-2">
                <div>
                  <h2 className="font-title text-title-lg text-pearl">ثبت سریع و یک‌مرحله‌ای محصول جدید</h2>
                  <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                    اطلاعات محصول و تصاویر آن را همین‌جا در یک مرحله وارد کنید تا بلافاصله در فروشگاه منتشر شود.
                  </p>
                </div>
              </div>

              {/* Essential Fields + Cover Image */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 flex flex-col gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="font-label text-label-sm text-on-surface">
                      نام محصول <span className="text-error">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="مثلاً روغن آرگان مراقبت ریش"
                      className="min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="flex flex-col gap-1.5">
                      <label className="font-label text-label-sm text-on-surface">
                        دسته‌بندی <span className="text-error">*</span>
                      </label>
                      <select
                        value={newCat}
                        onChange={(e) => setNewCat(e.target.value)}
                        className="min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface focus:border-primary focus:outline-none"
                      >
                        {productCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="font-label text-label-sm text-on-surface">
                        موجودی اولیه (عدد) <span className="text-error">*</span>
                      </label>
                      <input
                        type="number"
                        required
                        min={0}
                        value={newStock}
                        onChange={(e) => setNewStock(e.target.value)}
                        placeholder="۱۰"
                        className="min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface tabular-nums focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="flex flex-col gap-1.5">
                      <label className="font-label text-label-sm text-on-surface">
                        قیمت فروش (تومان) <span className="text-error">*</span>
                      </label>
                      <input
                        type="number"
                        required
                        min={10000}
                        value={newPrice}
                        onChange={(e) => setNewPrice(e.target.value)}
                        placeholder="مثلاً ۲۵۰۰۰۰"
                        className="min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface tabular-nums focus:border-primary focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="font-label text-label-sm text-on-surface-variant">
                        قیمت با تخفیف (اختیاری)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={newDiscountPrice}
                        onChange={(e) => setNewDiscountPrice(e.target.value)}
                        placeholder="کمتر از قیمت اصلی"
                        className="min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface tabular-nums focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="font-label text-label-sm text-on-surface-variant">
                      توضیحات محصول (اختیاری)
                    </label>
                    <textarea
                      rows={3}
                      value={newDescription}
                      onChange={(e) => setNewDescription(e.target.value)}
                      placeholder="ویژگی‌های اصلی، حجم، برند و نحوه مصرف محصول..."
                      className="p-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                  </div>

                  {/* Dedicated search keywords launcher */}
                  <div className="rounded-xl bg-surface-container-low border border-primary/35 p-3.5 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-label text-label-sm text-pearl flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-primary text-title-sm" aria-hidden="true">
                            manage_search
                          </span>
                          <span>کلمات کلیدی و حالت‌های مختلف جستجو</span>
                        </span>
                        <span className="font-body text-[12px] text-on-surface-variant">
                          نام‌های جایگزین، غلط‌های رایج و مدل‌های انگلیسی را وارد کنید تا مشتری سریع‌تر پیدایش کند.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setKeywordsModalTarget('add')}
                        className="min-h-[38px] px-4 rounded-xl bg-primary/15 border border-primary/45 text-primary font-label text-label-sm inline-flex items-center gap-1.5 shrink-0 hover:bg-primary/25"
                      >
                        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                          open_in_new
                        </span>
                        <span>
                          {newKeywords.length > 0
                            ? `ویرایش عبارت‌ها (${toFaDigits(newKeywords.length)})`
                            : 'باز کردن صفحه کلمات جستجو'}
                        </span>
                      </button>
                    </div>
                    {newKeywords.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {newKeywords.slice(0, 10).map((kw) => (
                          <span
                            key={kw}
                            className="px-2.5 py-1 rounded-lg bg-surface-container border border-outline-variant text-pearl font-body text-[11px]"
                          >
                            {kw}
                          </span>
                        ))}
                        {newKeywords.length > 10 && (
                          <span className="px-2.5 py-1 rounded-lg bg-surface-container border border-outline-variant text-on-surface-variant font-body text-[11px]">
                            + {toFaDigits(newKeywords.length - 10)} مورد دیگر
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Cover Image Dropzone */}
                <div className="lg:col-span-5 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-label text-label-sm text-on-surface">
                      تصویر اصلی محصول
                    </label>
                    <span className="font-body text-[11px] text-on-surface-variant">
                      حداکثر ۵ مگابایت
                    </span>
                  </div>
                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => pickCoverFile(e.target.files)}
                  />
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setCoverDragging(true);
                    }}
                    onDragLeave={() => setCoverDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setCoverDragging(false);
                      pickCoverFile(e.dataTransfer.files);
                    }}
                    className={`flex-1 min-h-[220px] rounded-2xl border-2 border-dashed p-4 flex flex-col items-center justify-center gap-3 transition-colors ${
                      coverDragging
                        ? 'border-primary bg-primary/10'
                        : 'border-outline bg-surface-container-low hover:border-primary/60'
                    }`}
                  >
                    {coverPreviewUrl ? (
                      <div className="w-full flex flex-col items-center gap-3">
                        <div className="w-full max-w-[240px] aspect-square rounded-xl overflow-hidden border border-outline bg-surface-container">
                          <img
                            src={coverPreviewUrl}
                            alt="پیش‌نمایش تصویر اصلی محصول"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => coverInputRef.current?.click()}
                            className="min-h-[36px] px-3.5 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm"
                          >
                            تعویض تصویر
                          </button>
                          <button
                            type="button"
                            onClick={clearCoverFile}
                            className="min-h-[36px] px-3.5 rounded-xl bg-error/10 border border-error/40 text-error font-label text-label-sm"
                          >
                            حذف
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="w-12 h-12 rounded-2xl bg-surface-container border border-outline flex items-center justify-center text-primary">
                          <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                            add_photo_alternate
                          </span>
                        </div>
                        <div className="text-center">
                          <p className="font-body text-body-sm text-pearl">
                            تصویر اصلی را بکشید و رها کنید
                          </p>
                          <p className="font-body text-[12px] text-on-surface-variant mt-0.5">
                            یا از دستگاه خود انتخاب کنید
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => coverInputRef.current?.click()}
                          className="min-h-[40px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm inline-flex items-center gap-1.5"
                        >
                          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                            upload
                          </span>
                          <span>انتخاب تصویر اصلی</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Optional Gallery + Supply / SKU */}
              <div className="pt-4 border-t border-outline-variant flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="font-label text-label-sm text-on-surface-variant">
                      منبع تأمین کالا
                    </label>
                    <select
                      value={newSupply}
                      onChange={(e) => {
                        const val = e.target.value as 'warehouse' | 'partner';
                        setNewSupply(val);
                        setNewCommission(val === 'partner' ? String(configuredCommissionRate) : '0');
                      }}
                      className="min-h-[42px] px-3.5 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface"
                    >
                      <option value="warehouse">انبار مرکزی آرایشگاه‌یار (کمیسیون صفر)</option>
                      <option value="partner">
                        عرضه‌شده توسط سالن همکار (کمیسیون خودکار {toFaDigits(configuredCommissionRate)}٪)
                      </option>
                    </select>
                  </div>

                  {newSupply === 'partner' && (
                    <>
                      <div className="flex flex-col gap-1.5">
                        <label className="font-label text-label-sm text-on-surface-variant">
                          سالن فروشنده
                        </label>
                        <select
                          required
                          value={newSellerId}
                          onChange={(e) => setNewSellerId(e.target.value)}
                          className="min-h-[42px] px-3.5 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface"
                        >
                          {salons.map((s) => (
                            <option key={String(s.id)} value={String(s.id)}>
                              {String(s.name)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="font-label text-label-sm text-on-surface-variant">
                            درصد کمیسیون پلتفرم
                          </label>
                          <button
                            type="button"
                            onClick={() => setNewCommission(String(configuredCommissionRate))}
                            className="font-label text-[11px] text-primary hover:underline"
                          >
                            اعمال نرخ تنظیمات ({toFaDigits(configuredCommissionRate)}٪)
                          </button>
                        </div>
                        <input
                          type="number"
                          min={0}
                          max={50}
                          value={newCommission}
                          onChange={(e) => setNewCommission(e.target.value)}
                          className="min-h-[42px] px-3.5 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface tabular-nums"
                        />
                        <span className="font-body text-[11px] text-on-surface-variant">
                          به‌طور خودکار از نرخ کمیسیون پیش‌فرض تنظیمات شما خوانده شده است.
                        </span>
                      </div>
                    </>
                  )}

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-label text-label-sm text-on-surface-variant">
                        کد کالا (تولید خودکار)
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          if (data?.nextProductSku && newSku !== data.nextProductSku) {
                            setNewSku(data.nextProductSku);
                          } else {
                            setNewSku(`AY-${Math.floor(1000 + Math.random() * 9000)}`);
                          }
                        }}
                        className="font-label text-[11px] text-primary hover:underline"
                      >
                        تولید کد جدید
                      </button>
                    </div>
                    <input
                      type="text"
                      dir="ltr"
                      value={newSku}
                      onChange={(e) => setNewSku(e.target.value)}
                      placeholder={data?.nextProductSku || 'AY-1001'}
                      className="min-h-[42px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-xl text-on-surface font-mono"
                    />
                    <span className="font-body text-[11px] text-on-surface-variant">
                      اگر خالی بگذارید، سرور به‌صورت خودکار کد یکتا می‌سازد.
                    </span>
                  </div>
                </div>

                {/* Gallery Dropzone */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <label className="font-label text-label-sm text-on-surface-variant">
                      تصاویر گالری بیشتر (اختیاری · حداکثر ۶ تصویر)
                    </label>
                    <button
                      type="button"
                      disabled={galleryFiles.length >= 6}
                      onClick={() => galleryInputRef.current?.click()}
                      className="min-h-[34px] px-3 rounded-lg bg-surface-container-low border border-outline-variant text-primary font-label text-label-sm hover:border-primary disabled:opacity-40"
                    >
                      افزودن عکس به گالری ({toFaDigits(galleryFiles.length)} از ۶)
                    </button>
                  </div>
                  <input
                    ref={galleryInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    className="hidden"
                    onChange={(e) => addGalleryFiles(e.target.files)}
                  />
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setGalleryDragging(true);
                    }}
                    onDragLeave={() => setGalleryDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setGalleryDragging(false);
                      addGalleryFiles(e.dataTransfer.files);
                    }}
                    className={`rounded-xl border border-dashed p-3 transition-colors ${
                      galleryDragging
                        ? 'border-primary bg-primary/10'
                        : 'border-outline-variant bg-surface-container-low'
                    }`}
                  >
                    {galleryFiles.length === 0 ? (
                      <p className="text-center font-body text-body-sm text-on-surface-variant py-2">
                        می‌توانید چند عکس دیگر از زوایای مختلف محصول را اینجا بکشید و رها کنید یا از دکمه بالا انتخاب کنید.
                      </p>
                    ) : (
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                        {galleryFiles.map((item) => (
                          <div
                            key={item.id}
                            className="relative rounded-xl overflow-hidden border border-outline bg-surface-container aspect-square group"
                          >
                            <img
                              src={item.previewUrl}
                              alt="تصویر گالری"
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => removeGalleryFile(item.id)}
                              aria-label="حذف تصویر"
                              className="absolute top-1 left-1 w-7 h-7 rounded-lg bg-surface/90 border border-error/50 text-error flex items-center justify-center"
                            >
                              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                close
                              </span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between flex-wrap gap-3 pt-2">
                <span className="font-body text-body-sm text-on-surface-variant">
                  {createProgressText || 'تمام اطلاعات و تصاویر انتخاب‌شده به‌صورت یکجا ذخیره می‌شوند.'}
                </span>
                <button
                  type="submit"
                  disabled={creatingProd}
                  className="min-h-[46px] px-7 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center gap-2 disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                    {creatingProd ? 'hourglass_top' : 'check_circle'}
                  </span>
                  <span>
                    {creatingProd ? createProgressText || 'در حال ذخیره...' : 'ذخیره و انتشار محصول'}
                  </span>
                </button>
              </div>
            </form>
          )}

          {/* 3.5. CATEGORIES MANAGEMENT */}
          {activeTab === 'categories' && canViewProducts && (
            <div className="flex flex-col gap-4">
              {canCreate && (
                <form
                  onSubmit={handleCreateCategory}
                  className="bg-surface-container border border-outline-variant rounded-2xl p-5 flex flex-col gap-3.5"
                >
                  <div>
                    <h2 className="font-title text-title-md text-pearl">افزودن دسته‌بندی جدید فروشگاه</h2>
                    <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                      هر دسته‌ای که اضافه، ویرایش یا پنهان کنید بلافاصله در فیلترهای فروشگاه مشتریان و فرم محصولات اعمال می‌شود.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-5 flex flex-col gap-1">
                      <label className="font-label text-label-sm text-on-surface">
                        نام کامل دسته‌بندی <span className="text-error">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={newCatName}
                        onChange={(e) => setNewCatName(e.target.value)}
                        placeholder="مثلاً ماشین اصلاح حرفه‌ای"
                        className="min-h-[42px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface"
                      />
                    </div>
                    <div className="sm:col-span-3 flex flex-col gap-1">
                      <label className="font-label text-label-sm text-on-surface-variant">
                        نام کوتاه (اختیاری)
                      </label>
                      <input
                        type="text"
                        value={newCatShortLabel}
                        onChange={(e) => setNewCatShortLabel(e.target.value)}
                        placeholder="نمایش روی فیلتر"
                        className="min-h-[42px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface"
                      />
                    </div>
                    <div className="sm:col-span-2 flex flex-col gap-1">
                      <label className="font-label text-label-sm text-on-surface-variant">
                        ترتیب نمایش
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={9999}
                        value={newCatOrder}
                        onChange={(e) => setNewCatOrder(e.target.value)}
                        className="min-h-[42px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface tabular-nums"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        disabled={busyId === 'cat-create'}
                        className="w-full min-h-[42px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                      >
                        {busyId === 'cat-create' ? 'در حال ثبت...' : 'افزودن دسته'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 gap-2.5">
                {managedCategories.map((cat) => {
                  const isEditing = editingCatId === cat.id;
                  const isDeleting = deletingCatId === cat.id;
                  const otherCategoryNames = managedCategories
                    .filter((c) => c.id !== cat.id)
                    .map((c) => c.name);

                  return (
                    <article
                      key={cat.id}
                      className={`rounded-2xl bg-surface-container border p-4 flex flex-col gap-3 ${
                        cat.isActive ? 'border-outline-variant' : 'border-outline opacity-75'
                      }`}
                    >
                      <div className="flex items-center justify-between flex-wrap gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-primary/12 border border-primary/30 text-primary flex items-center justify-center shrink-0">
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              category
                            </span>
                          </div>
                          <div className="flex flex-col min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-title text-title-sm text-pearl">{cat.name}</span>
                              {!cat.isActive && (
                                <span className="px-2 py-0.5 rounded-md bg-surface-container-low border border-outline text-on-surface-variant font-label text-[11px]">
                                  مخفی در فروشگاه
                                </span>
                              )}
                            </div>
                            <span className="font-body text-[12px] text-on-surface-variant tabular-nums">
                              نام کوتاه: {cat.shortLabel} · ترتیب: {toFaDigits(cat.sortOrder)} ·{' '}
                              {toFaDigits(cat.productCount)} محصول
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                disabled={busyId === `cat-act-${cat.id}`}
                                onClick={() => void handleToggleCategoryActive(cat)}
                                className="min-h-[36px] px-3 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary"
                              >
                                {cat.isActive ? 'مخفی کردن' : 'نمایش'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (isEditing) {
                                    setEditingCatId(null);
                                  } else {
                                    setEditingCatId(cat.id);
                                    setEditCatName(cat.name);
                                    setEditCatShortLabel(cat.shortLabel);
                                    setEditCatOrder(String(cat.sortOrder));
                                  }
                                }}
                                className="min-h-[36px] px-3 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm"
                              >
                                {isEditing ? 'بستن' : 'ویرایش'}
                              </button>
                            </>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => {
                                if (isDeleting) {
                                  setDeletingCatId(null);
                                  setReassignCatName('');
                                } else {
                                  setDeletingCatId(cat.id);
                                  setReassignCatName(otherCategoryNames[0] || '');
                                }
                              }}
                              className="min-h-[36px] px-3 rounded-xl bg-surface-container-low border border-error/40 text-error font-label text-label-sm"
                            >
                              حذف
                            </button>
                          )}
                        </div>
                      </div>

                      {isEditing && (
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-3 border-t border-outline-variant items-end">
                          <div className="sm:col-span-5 flex flex-col gap-1">
                            <label className="font-label text-label-sm text-on-surface-variant">
                              نام جدید
                            </label>
                            <input
                              type="text"
                              value={editCatName}
                              onChange={(e) => setEditCatName(e.target.value)}
                              className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface"
                            />
                          </div>
                          <div className="sm:col-span-3 flex flex-col gap-1">
                            <label className="font-label text-label-sm text-on-surface-variant">
                              نام کوتاه
                            </label>
                            <input
                              type="text"
                              value={editCatShortLabel}
                              onChange={(e) => setEditCatShortLabel(e.target.value)}
                              className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface"
                            />
                          </div>
                          <div className="sm:col-span-2 flex flex-col gap-1">
                            <label className="font-label text-label-sm text-on-surface-variant">
                              ترتیب
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={9999}
                              value={editCatOrder}
                              onChange={(e) => setEditCatOrder(e.target.value)}
                              className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface tabular-nums"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <button
                              type="button"
                              disabled={busyId === `cat-${cat.id}`}
                              onClick={() => void handleSaveCategoryEdit(cat)}
                              className="w-full min-h-[40px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                            >
                              ذخیره
                            </button>
                          </div>
                        </div>
                      )}

                      {isDeleting && (
                        <div className="p-3 rounded-xl bg-error/10 border border-error/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex flex-col gap-1">
                            <span className="font-body text-body-sm text-pearl">
                              {cat.productCount > 0
                                ? `این دسته شامل ${toFaDigits(cat.productCount)} محصول است. پیش از حذف، مقصد انتقال محصولات را انتخاب کنید:`
                                : `آیا از حذف دسته‌بندی «${cat.name}» مطمئن هستید؟`}
                            </span>
                            {cat.productCount > 0 && (
                              <select
                                value={reassignCatName}
                                onChange={(e) => setReassignCatName(e.target.value)}
                                className="min-h-[38px] max-w-xs px-3 rounded-lg bg-surface-container border border-outline text-pearl"
                              >
                                {otherCategoryNames.map((name) => (
                                  <option key={name} value={name}>
                                    انتقال به: {name}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setDeletingCatId(null);
                                setReassignCatName('');
                              }}
                              className="min-h-[36px] px-3 rounded-lg bg-surface-container border border-outline text-pearl font-label text-label-sm"
                            >
                              انصراف
                            </button>
                            <button
                              type="button"
                              disabled={
                                busyId === `cat-del-${cat.id}` ||
                                (cat.productCount > 0 && !reassignCatName)
                              }
                              onClick={() => void handleDeleteCategory(cat)}
                              className="min-h-[36px] px-4 rounded-lg bg-error text-on-primary font-label text-label-sm disabled:opacity-50"
                            >
                              تأیید حذف
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. ORDERS MANAGEMENT */}
          {activeTab === 'orders' && canOrders && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="search"
                  placeholder="جست‌وجوی کد سفارش، نام خریدار، شماره تماس یا نام کالا..."
                  value={orderQuery}
                  onChange={(e) => setOrderQuery(e.target.value)}
                  className="flex-1 min-h-[44px] px-3.5 bg-surface-container border border-outline-variant rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
                <div className="flex gap-2">
                  {(
                    [
                      { id: 'all', label: 'همه' },
                      { id: 'warehouse', label: 'انبار مرکزی' },
                      { id: 'partner', label: 'همکار' },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setOrderSupplyFilter(s.id)}
                      className={`min-h-[44px] px-3.5 rounded-xl border font-label text-label-sm whitespace-nowrap ${
                        orderSupplyFilter === s.id
                          ? 'bg-primary text-on-primary border-primary'
                          : 'bg-surface-container border-outline-variant text-pearl hover:border-primary'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'all', label: `همه (${toFaDigits(orders.length)})` },
                    { id: 'pending', label: `در انتظار (${toFaDigits(metrics.pendingOrders)})` },
                    { id: 'confirmed', label: 'تأییدشده' },
                    { id: 'preparing', label: 'آماده‌سازی' },
                    { id: 'shipped', label: 'ارسال‌شده' },
                    { id: 'delivered', label: `تحویل‌شده (${toFaDigits(metrics.deliveredOrders)})` },
                    { id: 'canceled', label: `لغوشده (${toFaDigits(metrics.canceledOrders)})` },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setOrderStatusFilter(st.id)}
                    className={`min-h-[34px] px-3.5 rounded-xl border font-label text-label-sm ${
                      orderStatusFilter === st.id
                        ? 'bg-primary/20 text-primary border-primary'
                        : 'bg-surface-container border-outline-variant text-on-surface-variant hover:border-primary'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              {filteredOrders.length === 0 ? (
                <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center text-on-surface-variant">
                  سفارشی مطابق فیلتر انتخاب‌شده یافت نشد.
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {filteredOrders.map((ord) => {
                    const isTerminal = ord.status === 'delivered' || ord.status === 'canceled';
                    const isConfirmingCancel = confirmCancelOrderId === ord.id;
                    return (
                      <article
                        key={ord.id}
                        className="bg-surface-container border border-outline-variant rounded-2xl p-4 flex flex-col gap-3"
                      >
                        <div className="flex items-start justify-between flex-wrap gap-2">
                          <div className="flex flex-col gap-0.5">
                            <div className="flex items-center flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => copyTrackingText(`ord-${ord.id}`, ord.order_code)}
                                title="کپی کد سفارش"
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border font-label text-label-sm transition-colors ${
                                  copiedCodeKey === `ord-${ord.id}`
                                    ? 'ay-badge-success'
                                    : 'bg-primary/10 border-primary/35 text-primary hover:bg-primary/20'
                                }`}
                              >
                                <span dir="ltr">{ord.order_code}</span>
                                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                  {copiedCodeKey === `ord-${ord.id}` ? 'check' : 'content_copy'}
                                </span>
                              </button>
                              <span className="font-title text-title-md text-pearl">
                                {ord.product_name} ({toFaDigits(ord.quantity)} عدد)
                              </span>
                            </div>
                            <span className="font-label text-label-sm text-on-surface-variant">
                              {formatJalaliDateTime(ord.created_at)} ·{' '}
                              {ord.supply_type === 'partner' ? ord.seller_name : 'انبار مرکزی'}
                              {ord.delivery_method
                                ? ` · ${DELIVERY_METHOD_FA[ord.delivery_method] || ord.delivery_method}`
                                : ''}
                            </span>
                          </div>
                          <span
                            className={`px-2.5 py-1 rounded-lg border font-label text-label-sm shrink-0 ${
                              ORDER_STATUS_STYLE[ord.status] ||
                              'bg-surface-container-low border-outline-variant text-pearl'
                            }`}
                          >
                            {ORDER_STATUS_FA[ord.status] || ord.status}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 p-3 rounded-xl bg-surface-container-low border border-outline-variant text-body-sm">
                          <div className="text-on-surface-variant">
                            خریدار: <span className="text-pearl">{ord.customer_name}</span> ·{' '}
                            <span dir="ltr" className="tabular-nums text-pearl">
                              {ord.customer_phone}
                            </span>
                            {ord.delivery_address && (
                              <p className="mt-1 text-on-surface-variant">
                                نشانی ارسال: <span className="text-pearl">{ord.delivery_address}</span>
                              </p>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 md:justify-end tabular-nums">
                            <span className="text-on-surface-variant">
                              کل: <strong className="text-pearl">{formatToman(ord.total_price)}</strong>
                            </span>
                            <span className="text-on-surface-variant">
                              پلتفرم:{' '}
                              <strong className="text-primary">
                                {formatToman(ord.platform_net_share)}
                              </strong>
                            </span>
                            <span className="text-on-surface-variant">
                              فروشنده:{' '}
                              <strong className="text-pearl">{formatToman(ord.seller_payout)}</strong>
                            </span>
                          </div>
                        </div>

                        {(ord.tracking_code_post || ord.tracking_note || ord.rejection_reason) && (
                          <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1.5 text-body-sm">
                            {ord.tracking_code_post && (
                              <div className="flex items-center justify-between flex-wrap gap-2">
                                <span className="text-on-surface-variant">
                                  کد رهگیری مرسوله:{' '}
                                  <strong dir="ltr" className="text-pearl tabular-nums">
                                    {ord.tracking_code_post}
                                  </strong>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => copyTrackingText(`post-${ord.id}`, ord.tracking_code_post || '')}
                                  className={`min-h-[28px] px-2.5 rounded-lg border font-label text-label-sm inline-flex items-center gap-1 ${
                                    copiedCodeKey === `post-${ord.id}`
                                      ? 'ay-badge-success'
                                      : 'bg-surface-container border-outline text-pearl hover:border-primary'
                                  }`}
                                >
                                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                    {copiedCodeKey === `post-${ord.id}` ? 'check' : 'content_copy'}
                                  </span>
                                  {copiedCodeKey === `post-${ord.id}` ? 'کپی شد' : 'کپی کد'}
                                </button>
                              </div>
                            )}
                            {ord.tracking_note && (
                              <p className="text-on-surface-variant">
                                یادداشت پیگیری: <span className="text-pearl">{ord.tracking_note}</span>
                              </p>
                            )}
                            {ord.rejection_reason && (
                              <p className="text-[#fda4af]">
                                دلیل لغو: <span>{ord.rejection_reason}</span>
                              </p>
                            )}
                          </div>
                        )}

                        {(() => {
                          let history: { from?: string; to?: string; at?: string; note?: string }[] = [];
                          try {
                            const parsed = JSON.parse(ord.status_history_json || '[]');
                            if (Array.isArray(parsed)) history = parsed;
                          } catch {
                            history = [];
                          }
                          if (history.length === 0) return null;
                          return (
                            <details className="bg-surface-container-low border border-outline-variant rounded-xl px-3 py-2">
                              <summary className="cursor-pointer font-label text-label-sm text-primary select-none">
                                تاریخچه و مراحل پیگیری سفارش ({toFaDigits(history.length)} رویداد)
                              </summary>
                              <div className="mt-2.5 pt-2 border-t border-outline-variant flex flex-col gap-1.5 text-label-sm">
                                {history.map((ev, idx) => (
                                  <div key={`${ord.id}-hist-${idx}`} className="flex items-start justify-between gap-2 text-on-surface-variant">
                                    <span className="text-pearl">
                                      • {ORDER_STATUS_FA[String(ev.to || '')] || String(ev.to || 'به‌روزرسانی')}
                                      {ev.note ? ` — ${ev.note}` : ''}
                                    </span>
                                    {ev.at && (
                                      <span className="tabular-nums shrink-0">{formatJalaliDateTime(ev.at)}</span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </details>
                          );
                        })()}

                        {canManageOrders && !isTerminal && (
                          <>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="text"
                                placeholder="یادداشت پیگیری سفارش..."
                                value={orderNoteDrafts[ord.id] ?? ord.tracking_note ?? ''}
                                onChange={(e) =>
                                  setOrderNoteDrafts((prev) => ({
                                    ...prev,
                                    [ord.id]: e.target.value,
                                  }))
                                }
                                className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface text-body-sm"
                              />
                              <input
                                type="text"
                                dir="ltr"
                                placeholder="کد رهگیری مرسوله پستی یا پیک"
                                value={orderPostCodeDrafts[ord.id] ?? ord.tracking_code_post ?? ''}
                                onChange={(e) =>
                                  setOrderPostCodeDrafts((prev) => ({
                                    ...prev,
                                    [ord.id]: e.target.value,
                                  }))
                                }
                                className="min-h-[40px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-xl text-on-surface text-body-sm tabular-nums"
                              />
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === `ord-${ord.id}`}
                                onClick={() =>
                                  void handleOrderStatus(
                                    ord,
                                    (ord.status as Exclude<OrderStatusFilter, 'all'>) || 'pending'
                                  )
                                }
                                className="min-h-[38px] px-3.5 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm inline-flex items-center gap-1 hover:border-primary hover:text-primary disabled:opacity-60"
                              >
                                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                  save
                                </span>
                                ذخیره یادداشت و کد رهگیری
                              </button>
                              {(['confirmed', 'preparing', 'shipped', 'delivered'] as const).map(
                                (st) => (
                                  <button
                                    key={st}
                                    type="button"
                                    disabled={busyId === `ord-${ord.id}`}
                                    onClick={() => void handleOrderStatus(ord, st)}
                                    className={`min-h-[38px] px-3.5 rounded-xl border font-label text-label-sm disabled:opacity-60 ${
                                      st === 'delivered'
                                        ? ord.status === st
                                          ? 'ay-btn-success font-semibold'
                                          : 'bg-[#10b981]/12 border-[#34d399]/40 text-[#6ee7b7] hover:bg-[#10b981]/25'
                                        : ord.status === st
                                          ? 'bg-primary text-on-primary border-primary'
                                          : 'bg-surface-container-low border-outline-variant text-pearl hover:border-primary'
                                    }`}
                                  >
                                    {ORDER_STATUS_FA[st]}
                                  </button>
                                )
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmCancelOrderId(isConfirmingCancel ? null : ord.id)
                                }
                                className="min-h-[38px] px-3.5 rounded-xl ay-btn-danger font-label text-label-sm"
                              >
                                لغو و بازگشت موجودی
                              </button>
                            </div>

                            {isConfirmingCancel && (
                              <div className="ay-alert ay-alert-error flex-col gap-2">
                                <input
                                  type="text"
                                  placeholder="دلیل لغو سفارش (اختیاری)..."
                                  value={orderCancelDrafts[ord.id] ?? ''}
                                  onChange={(e) =>
                                    setOrderCancelDrafts((prev) => ({
                                      ...prev,
                                      [ord.id]: e.target.value,
                                    }))
                                  }
                                  className="min-h-[38px] w-full px-3 bg-surface-container border border-outline-variant rounded-lg text-on-surface text-body-sm"
                                />
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setConfirmCancelOrderId(null)}
                                    className="min-h-[34px] px-3 rounded-lg bg-surface-container border border-outline text-pearl font-label text-label-sm"
                                  >
                                    انصراف
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyId === `ord-${ord.id}`}
                                    onClick={() => void handleOrderStatus(ord, 'canceled')}
                                    className="min-h-[34px] px-4 rounded-lg bg-[#e11d48] text-white font-label text-label-sm font-semibold hover:bg-[#be123c]"
                                  >
                                    تأیید لغو و بازگرداندن موجودی
                                  </button>
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      <ProductKeywordsModal
        open={keywordsModalTarget !== null}
        productName={keywordsModalTarget === 'edit' ? editName : newName}
        productCategory={keywordsModalTarget === 'edit' ? editCategory : newCat}
        productSku={keywordsModalTarget === 'edit' ? editSku : newSku}
        value={keywordsModalTarget === 'edit' ? editKeywords : newKeywords}
        onClose={() => setKeywordsModalTarget(null)}
        onSave={(next) => {
          if (keywordsModalTarget === 'edit') {
            setEditKeywords(next);
          } else {
            setNewKeywords(next);
          }
        }}
      />
    </section>
  );
}
