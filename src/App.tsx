/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Component, Suspense, lazy, useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { HomePage } from './pages/HomePage';

const SalonsPage = lazy(() => import('./pages/SalonsPage').then((m) => ({ default: m.SalonsPage })));
const SalonDetailPage = lazy(() =>
  import('./pages/SalonDetailPage').then((m) => ({ default: m.SalonDetailPage }))
);
const BookingPage = lazy(() => import('./pages/BookingPage'));
const StorePage = lazy(() => import('./pages/StorePage'));
const ProductDetailPage = lazy(() => import('./pages/ProductDetailPage'));
const VerifiedPage = lazy(() => import('./pages/VerifiedPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));
const ContactPage = lazy(() => import('./pages/ContactPage'));
const ComplaintsPage = lazy(() => import('./pages/ComplaintsPage'));
const PartnerRegisterPage = lazy(() => import('./pages/PartnerRegisterPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const BarberPanelPage = lazy(() => import('./pages/BarberPanelPage'));
const AdminPanelPage = lazy(() => import('./pages/AdminPanelPage'));

class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-surface text-pearl flex flex-col items-center justify-center p-6 text-center gap-4">
          <h1 className="text-xl font-bold">خطا در بارگذاری صفحه</h1>
          <p className="text-on-surface-variant text-sm">لطفاً صفحه را یک‌بار تازه کنید.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-6 py-2.5 rounded-full bg-primary text-on-primary font-semibold"
          >
            بارگذاری مجدد
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function PageLoader() {
  return (
    <div className="min-h-screen bg-surface text-on-surface flex items-center justify-center">
      <div className="w-10 h-10 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
    </div>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <HashRouter>
          <ScrollToTop />
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/salons" element={<SalonsPage />} />
              <Route path="/salon" element={<SalonDetailPage />} />
              <Route path="/salon/:id" element={<SalonDetailPage />} />
              <Route path="/booking" element={<BookingPage />} />
              <Route path="/booking/:salonId" element={<BookingPage />} />
              <Route path="/store" element={<StorePage />} />
              <Route path="/product" element={<ProductDetailPage />} />
              <Route path="/product/:id" element={<ProductDetailPage />} />
              <Route path="/verified" element={<VerifiedPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route path="/complaints" element={<ComplaintsPage />} />
              <Route path="/partner-register" element={<PartnerRegisterPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/barber-panel" element={<BarberPanelPage />} />
              <Route path="/admin" element={<AdminPanelPage />} />
              <Route path="/admin/:section" element={<AdminPanelPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </HashRouter>
      </AppProvider>
    </ErrorBoundary>
  );
}
