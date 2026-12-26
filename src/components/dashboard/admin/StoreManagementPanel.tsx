import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusAlert } from '../../StatusAlert';
import { CardPaymentPanel } from './CardPaymentPanel';
import { StoreAddProductSection } from './store/StoreAddProductSection';
import { StoreCategoriesSection } from './store/StoreCategoriesSection';
import { StoreOrdersSection } from './store/StoreOrdersSection';
import { StoreOverviewSection } from './store/StoreOverviewSection';
import { StoreProductsSection } from './store/StoreProductsSection';
import {
  ORDER_STATUS_FA,
  type OrderStatusFilter,
  type ProductFilter,
  type StoreTab,
} from './store/shared';
import { useApp } from '../../../context/AppContext';
import { STORE_CATEGORIES, toFaDigits, type ImageFocal } from '../../../data/mockData';
import { DEFAULT_FOCAL, uploadCardImage } from '../../ProductImageEditor';
import {
  apiFetch,
  apiUploadFormData,
  type AdminDashboardPayload,
  type ProductCategoryItem,
  type StoreOrderRow,
} from '../../../lib/api';
import { parseKeywordList } from '../../../lib/search';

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
      if (tab === 'receipts' && !canManageOrders) return canViewProducts ? 'products' : 'overview';
      return tab;
    },
    [canCreate, canManageOrders, canOrders, canViewProducts]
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
  const [newBrand, setNewBrand] = useState('');
  const [newDeliveryType, setNewDeliveryType] = useState<'physical' | 'digital' | 'service'>('physical');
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
  const [galleryFiles, setGalleryFiles] = useState<{ id: string; file: File; previewUrl: string; focal: ImageFocal }[]>([]);
  const [coverFocal, setCoverFocal] = useState<ImageFocal>({ ...DEFAULT_FOCAL });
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
    const added: { id: string; file: File; previewUrl: string; focal: ImageFocal }[] = [];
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
        focal: { ...DEFAULT_FOCAL },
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

  // Press-and-hold stock stepper: steps paint optimistically in the
  // stepper; writes coalesce per product into one in-flight PATCH with
  // the latest absolute quantity, then the list reloads once.
  const stockDesiredRef = useRef(new Map<string, number>());
  const stockSyncRef = useRef(new Map<string, Promise<void>>());
  const handleQuickAdjustStock = (p: Record<string, unknown>, nextQty: number): Promise<void> => {
    const pid = String(p.id);
    stockDesiredRef.current.set(pid, Math.max(0, Math.trunc(nextQty) || 0));
    const existing = stockSyncRef.current.get(pid);
    if (existing) return existing;
    setBusyId(`stock-${pid}`);
    const run = (async () => {
      try {
        while (stockDesiredRef.current.has(pid)) {
          const qty = stockDesiredRef.current.get(pid)!;
          stockDesiredRef.current.delete(pid);
          await apiFetch(`/api/v1/admin/products/${encodeURIComponent(pid)}`, {
            method: 'PATCH',
            body: JSON.stringify({ stockQty: qty }),
          });
        }
        await loadStoreData();
        onDataChanged?.();
      } catch (err) {
        stockDesiredRef.current.delete(pid);
        setErrorMsg(err instanceof Error ? err.message : 'به‌روزرسانی موجودی انجام نشد.');
        await loadStoreData().catch(() => undefined);
        throw err;
      } finally {
        stockSyncRef.current.delete(pid);
        setBusyId((prev) => (prev === `stock-${pid}` ? null : prev));
      }
    })();
    stockSyncRef.current.set(pid, run);
    return run;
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
    if (!newName.trim() || newName.trim().length < 2 || newName.trim().length > 60) {
      setErrorMsg('نام محصول باید بین ۲ تا ۶۰ نویسه باشد؛ جزئیات بیشتر را در توضیحات بنویسید.');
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
            brand: newBrand.trim() || undefined,
            deliveryType: newDeliveryType,
            searchKeywords: newKeywords,
          }),
        }
      );

      if (coverFile) {
        setCreateProgressText('در حال آپلود تصویر اصلی محصول…');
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

      const uploadedGallery: Array<{ id: string; focal: ImageFocal }> = [];
      if (galleryFiles.length > 0) {
        for (let i = 0; i < galleryFiles.length; i += 1) {
          setCreateProgressText(
            `در حال آپلود تصاویر گالری (${toFaDigits(i + 1)} از ${toFaDigits(galleryFiles.length)})…`
          );
          try {
            const fd = new FormData();
            fd.append('file', galleryFiles[i].file);
            fd.append('entityType', 'product_gallery');
            fd.append('entityId', res.id);
            fd.append('altText', `${productTitle} - تصویر ${toFaDigits(i + 1)}`);
            fd.append('sortOrder', String(i));
            const up = await apiUploadFormData<{ id: string }>('/api/v1/media/upload', fd);
            if (up?.id) uploadedGallery.push({ id: up.id, focal: galleryFiles[i].focal });
          } catch (upErr) {
            uploadWarnings.push(
              upErr instanceof Error
                ? `تصویر گالری ${toFaDigits(i + 1)}: ${upErr.message}`
                : `بارگذاری تصویر گالری ${toFaDigits(i + 1)} ناموفق بود.`
            );
          }
        }
      }

      try {
        await apiFetch(`/api/v1/media/product-images/${encodeURIComponent(res.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ cover: coverFocal, gallery: uploadedGallery.map((g) => ({ id: g.id, ...g.focal })) }),
        });
        if (coverPreviewUrl) await uploadCardImage(res.id, coverPreviewUrl, coverFocal).catch(() => false);
      } catch { uploadWarnings.push('تنظیم نقطه تمرکز عکس‌ها ذخیره نشد؛ از ویرایش محصول دوباره تنظیم کنید.'); }
      // Clean form completely and prepare next auto SKU / commission
      setNewName('');
      setNewSku('');
      setNewPrice('');
      setNewDiscountPrice('');
      setNewDescription('');
      setNewBrand('');
      setNewDeliveryType('physical');
      setNewKeywords([]);
      setNewStock('10');
      setNewCommission(String(configuredCommissionRate));
      clearCoverFile();
      setCoverFocal({ ...DEFAULT_FOCAL });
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
            icon: 'grid_view',
            badge: managedCategories.length,
          },
        ]
      : []),
    ...(canManageOrders
      ? [{ id: 'receipts' as StoreTab, label: 'رسیدهای کارت‌به‌کارت', icon: 'receipt_long' }]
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
            <StoreOverviewSection
              setActiveTab={setActiveTab}
              busyId={busyId}
              setProductFilter={setProductFilter}
              setOrderStatusFilter={setOrderStatusFilter}
              canCreate={canCreate}
              canEdit={canEdit}
              canViewProducts={canViewProducts}
              canOrders={canOrders}
              products={products}
              orders={orders}
              metrics={metrics}
              handleQuickAdjustStock={handleQuickAdjustStock}
            />
          )}

          {/* 2. PRODUCTS MANAGEMENT */}
          {activeTab === 'products' && canViewProducts && (
            <StoreProductsSection
              busyId={busyId}
              productQuery={productQuery}
              setProductQuery={setProductQuery}
              productFilter={productFilter}
              setProductFilter={setProductFilter}
              productCategoryFilter={productCategoryFilter}
              setProductCategoryFilter={setProductCategoryFilter}
              editingProdId={editingProdId}
              confirmDeleteProdId={confirmDeleteProdId}
              setConfirmDeleteProdId={setConfirmDeleteProdId}
              editName={editName}
              setEditName={setEditName}
              editCategory={editCategory}
              setEditCategory={setEditCategory}
              editDescription={editDescription}
              setEditDescription={setEditDescription}
              editSku={editSku}
              setEditSku={setEditSku}
              editPrice={editPrice}
              setEditPrice={setEditPrice}
              editDiscountPrice={editDiscountPrice}
              setEditDiscountPrice={setEditDiscountPrice}
              editStock={editStock}
              setEditStock={setEditStock}
              editCommission={editCommission}
              setEditCommission={setEditCommission}
              editKeywords={editKeywords}
              setEditKeywords={setEditKeywords}
              canEdit={canEdit}
              canDelete={canDelete}
              loadStoreData={loadStoreData}
              products={products}
              metrics={metrics}
              productCategories={productCategories}
              filteredProducts={filteredProducts}
              openEditProduct={openEditProduct}
              handleSaveProductEdit={handleSaveProductEdit}
              handleQuickAdjustStock={handleQuickAdjustStock}
              handleToggleProductActive={handleToggleProductActive}
              handleDeleteProduct={handleDeleteProduct}
            />
          )}

          {/* 3. ADD NEW PRODUCT (SINGLE STEP WITH IMAGES) */}
          {activeTab === 'add' && canCreate && (
            <StoreAddProductSection
              data={data}
              loading={loading}
              setNewKeywords={setNewKeywords}
              newName={newName}
              setNewName={setNewName}
              newCat={newCat}
              setNewCat={setNewCat}
              newBrand={newBrand}
              setNewBrand={setNewBrand}
              newDeliveryType={newDeliveryType}
              setNewDeliveryType={setNewDeliveryType}
              newSupply={newSupply}
              setNewSupply={setNewSupply}
              newSellerId={newSellerId}
              setNewSellerId={setNewSellerId}
              newSku={newSku}
              setNewSku={setNewSku}
              newPrice={newPrice}
              setNewPrice={setNewPrice}
              newDiscountPrice={newDiscountPrice}
              setNewDiscountPrice={setNewDiscountPrice}
              newStock={newStock}
              setNewStock={setNewStock}
              newCommission={newCommission}
              setNewCommission={setNewCommission}
              newDescription={newDescription}
              setNewDescription={setNewDescription}
              newKeywords={newKeywords}
              creatingProd={creatingProd}
              createProgressText={createProgressText}
              coverPreviewUrl={coverPreviewUrl}
              galleryFiles={galleryFiles}
              setGalleryFiles={setGalleryFiles}
              coverFocal={coverFocal}
              setCoverFocal={setCoverFocal}
              coverDragging={coverDragging}
              setCoverDragging={setCoverDragging}
              galleryDragging={galleryDragging}
              setGalleryDragging={setGalleryDragging}
              coverInputRef={coverInputRef}
              galleryInputRef={galleryInputRef}
              pickCoverFile={pickCoverFile}
              clearCoverFile={clearCoverFile}
              addGalleryFiles={addGalleryFiles}
              removeGalleryFile={removeGalleryFile}
              salons={salons}
              configuredCommissionRate={configuredCommissionRate}
              productCategories={productCategories}
              handleCreateProduct={handleCreateProduct}
            />
          )}

          {/* 4. CARD-TO-CARD RECEIPTS */}
          {activeTab === 'receipts' && canManageOrders && <CardPaymentPanel />}

          {/* 5. ORDERS MANAGEMENT */}
          {/* 3.5. CATEGORIES MANAGEMENT */}
          {activeTab === 'categories' && canViewProducts && (
            <StoreCategoriesSection
              busyId={busyId}
              newCatName={newCatName}
              setNewCatName={setNewCatName}
              newCatShortLabel={newCatShortLabel}
              setNewCatShortLabel={setNewCatShortLabel}
              newCatOrder={newCatOrder}
              setNewCatOrder={setNewCatOrder}
              editingCatId={editingCatId}
              setEditingCatId={setEditingCatId}
              editCatName={editCatName}
              setEditCatName={setEditCatName}
              editCatShortLabel={editCatShortLabel}
              setEditCatShortLabel={setEditCatShortLabel}
              editCatOrder={editCatOrder}
              setEditCatOrder={setEditCatOrder}
              deletingCatId={deletingCatId}
              setDeletingCatId={setDeletingCatId}
              reassignCatName={reassignCatName}
              setReassignCatName={setReassignCatName}
              canCreate={canCreate}
              canEdit={canEdit}
              canDelete={canDelete}
              managedCategories={managedCategories}
              handleCreateCategory={handleCreateCategory}
              handleSaveCategoryEdit={handleSaveCategoryEdit}
              handleToggleCategoryActive={handleToggleCategoryActive}
              handleDeleteCategory={handleDeleteCategory}
            />
          )}

          {/* 4. ORDERS MANAGEMENT */}
          {activeTab === 'orders' && canOrders && (
            <StoreOrdersSection
              busyId={busyId}
              copiedCodeKey={copiedCodeKey}
              orderQuery={orderQuery}
              setOrderQuery={setOrderQuery}
              orderStatusFilter={orderStatusFilter}
              setOrderStatusFilter={setOrderStatusFilter}
              orderSupplyFilter={orderSupplyFilter}
              setOrderSupplyFilter={setOrderSupplyFilter}
              orderNoteDrafts={orderNoteDrafts}
              setOrderNoteDrafts={setOrderNoteDrafts}
              orderPostCodeDrafts={orderPostCodeDrafts}
              setOrderPostCodeDrafts={setOrderPostCodeDrafts}
              orderCancelDrafts={orderCancelDrafts}
              setOrderCancelDrafts={setOrderCancelDrafts}
              confirmCancelOrderId={confirmCancelOrderId}
              setConfirmCancelOrderId={setConfirmCancelOrderId}
              canManageOrders={canManageOrders}
              copyTrackingText={copyTrackingText}
              orders={orders}
              metrics={metrics}
              filteredOrders={filteredOrders}
              handleOrderStatus={handleOrderStatus}
            />
          )}
        </>
      )}

    </section>
  );
}
