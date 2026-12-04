import React, { createContext, useContext, useState } from 'react';
import {
  Appointment,
  DEFAULT_SERVICES,
  INITIAL_PRODUCTS,
  Product,
  SALONS,
  Salon,
  ServiceItem,
} from '../data/mockData';

export interface NavigationTarget {
  salon: string;
  address: string;
  lat: number;
  lng: number;
}

interface AppContextValue {
  salons: Salon[];
  products: Product[];
  customerAppointments: Appointment[];
  barberRequests: Appointment[];
  barberServices: ServiceItem[];
  navTarget: NavigationTarget | null;
  openNavigation: (target: NavigationTarget) => void;
  closeNavigation: () => void;
  addBooking: (appt: Omit<Appointment, 'id' | 'status'>) => void;
  updateBarberRequestStatus: (id: string, status: 'approved' | 'rejected') => void;
  markCustomerAppointmentReviewed: (id: string) => void;
  updateBarberService: (id: string, durationMins: number, price: number) => void;
  addBarberProduct: (name: string, price: number, category: string) => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

const INITIAL_CUSTOMER_APPOINTMENTS: Appointment[] = [
  {
    id: 'cust-1',
    salonId: 'aria',
    salonName: 'باربرشاپ آریا • معالی‌آباد',
    neighborhood: 'معالی‌آباد',
    servicesText: 'اصلاح سر و ریش',
    barberName: 'آریا رستگار',
    dateTimeText: 'دوشنبه ۱۴ آذر ساعت ۱۸:۳۰',
    price: 250000,
    status: 'upcoming',
    customerName: 'رضا کریمی',
    customerPhone: '09171234567',
  },
  {
    id: 'cust-2',
    salonId: 'royal',
    salonName: 'سالن رویال • قصردشت',
    neighborhood: 'قصردشت',
    servicesText: 'اصلاح سر',
    barberName: 'سعید محمدی',
    dateTimeText: '۲۸ آبان ساعت ۱۷:۰۰',
    price: 180000,
    status: 'completed',
    customerName: 'رضا کریمی',
    customerPhone: '09171234567',
    reviewed: false,
  },
  {
    id: 'cust-3',
    salonId: 'pars',
    salonName: 'پارس مدرن • زرگری',
    neighborhood: 'زرگری',
    servicesText: 'اصلاح ریش',
    barberName: 'پارسا احمدی',
    dateTimeText: '۱۵ آبان ساعت ۱۹:۰۰',
    price: 90000,
    status: 'canceled',
    customerName: 'رضا کریمی',
    customerPhone: '09171234567',
  },
];

const INITIAL_BARBER_REQUESTS: Appointment[] = [
  {
    id: 'req-1',
    salonId: 'aria',
    salonName: 'باربرشاپ آریا',
    neighborhood: 'معالی‌آباد',
    servicesText: 'اصلاح سر و ریش',
    barberName: 'هر آرایشگر',
    dateTimeText: 'امروز ساعت ۱۸:۳۰',
    price: 250000,
    status: 'pending',
    customerName: 'رضا کریمی',
    customerPhone: '09171234567',
  },
  {
    id: 'req-2',
    salonId: 'aria',
    salonName: 'باربرشاپ آریا',
    neighborhood: 'معالی‌آباد',
    servicesText: 'پاکسازی پوست',
    barberName: 'پویا کریمی',
    dateTimeText: 'امروز ساعت ۱۹:۱۵',
    price: 450000,
    status: 'pending',
    customerName: 'نیما افشاری',
    customerPhone: '09179876543',
  },
];

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [products, setProducts] = useState<Product[]>(INITIAL_PRODUCTS);
  const [customerAppointments, setCustomerAppointments] = useState<Appointment[]>(INITIAL_CUSTOMER_APPOINTMENTS);
  const [barberRequests, setBarberRequests] = useState<Appointment[]>(INITIAL_BARBER_REQUESTS);
  const [barberServices, setBarberServices] = useState<ServiceItem[]>(DEFAULT_SERVICES);
  const [navTarget, setNavTarget] = useState<NavigationTarget | null>(null);

  const openNavigation = (target: NavigationTarget) => setNavTarget(target);
  const closeNavigation = () => setNavTarget(null);

  const addBooking = (appt: Omit<Appointment, 'id' | 'status'>) => {
    const id = `appt-${Date.now()}`;
    setCustomerAppointments((prev) => [{ ...appt, id, status: 'upcoming' }, ...prev]);
    setBarberRequests((prev) => [{ ...appt, id, status: 'pending' }, ...prev]);
  };

  const updateBarberRequestStatus = (id: string, status: 'approved' | 'rejected') => {
    setBarberRequests((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
  };

  const markCustomerAppointmentReviewed = (id: string) => {
    setCustomerAppointments((prev) => prev.map((a) => (a.id === id ? { ...a, reviewed: true } : a)));
  };

  const updateBarberService = (id: string, durationMins: number, price: number) => {
    setBarberServices((prev) =>
      prev.map((s) => (s.id === id ? { ...s, durationMins, price } : s))
    );
  };

  const addBarberProduct = (name: string, price: number, category: string) => {
    const newProduct: Product = {
      id: `custom-${Date.now()}`,
      name,
      category,
      price,
      sellerId: 'aria',
      sellerName: 'باربرشاپ آریا',
      sellerRatingFa: '۴٫۸',
      sellerLocation: 'شیراز، معالی‌آباد',
      image: INITIAL_PRODUCTS[0].image,
      gallery: INITIAL_PRODUCTS[0].gallery,
      description: 'کالای اضافه‌شده توسط باربرشاپ آریا (تأییدشده).',
      specs: [
        { label: 'عرضه‌کننده', value: 'باربرشاپ آریا' },
        { label: 'وضعیت', value: 'موجود در انبار آرایشگاه' },
      ],
      popularity: 65,
    };
    setProducts((prev) => [newProduct, ...prev]);
  };

  return (
    <AppContext.Provider
      value={{
        salons: SALONS,
        products,
        customerAppointments,
        barberRequests,
        barberServices,
        navTarget,
        openNavigation,
        closeNavigation,
        addBooking,
        updateBarberRequestStatus,
        markCustomerAppointmentReviewed,
        updateBarberService,
        addBarberProduct,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
