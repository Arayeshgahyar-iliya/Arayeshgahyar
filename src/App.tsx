import React, { Suspense, lazy, useEffect, type ComponentType } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { PageGate } from './components/PageGate';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AppProvider } from './context/AppContext';
import { PORTAL_ROUTES } from './lib/routes';
import AboutPage from './pages/AboutPage';
import { AccountPage } from './pages/AccountPage';
import BookingPage from './pages/BookingPage';
import ComplaintsPage from './pages/ComplaintsPage';
import ContactPage from './pages/ContactPage';
import { HomePage } from './pages/HomePage';
import LegalPage from './pages/LegalPage';
import { LoginPage } from './pages/LoginPage';
import PartnerRegisterPage from './pages/PartnerRegisterPage';
import ProductDetailPage from './pages/ProductDetailPage';
import { SalonDetailPage } from './pages/SalonDetailPage';
import { SalonsPage } from './pages/SalonsPage';
import StorePage from './pages/StorePage';
import VerifiedPage from './pages/VerifiedPage';

const CHUNK_RELOAD_KEY = 'ay_chunk_reload_v1';

function lazyWithRetry<T extends ComponentType<Record<string, never>>>(
  importer: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      const mod = await importer();
      try {
        window.sessionStorage.removeItem(CHUNK_RELOAD_KEY);
      } catch {
        // Ignore storage error
      }
      return mod;
    } catch (err) {
      let alreadyReloaded = false;
      try {
        alreadyReloaded = window.sessionStorage.getItem(CHUNK_RELOAD_KEY) === '1';
        if (!alreadyReloaded) {
          window.sessionStorage.setItem(CHUNK_RELOAD_KEY, '1');
        }
      } catch {
        alreadyReloaded = true;
      }
      if (!alreadyReloaded && typeof window !== 'undefined') {
        window.location.reload();
        return new Promise<{ default: T }>(() => undefined);
      }
      throw err;
    }
  });
}

// Keep privileged management bundles code-split so unauthenticated visitors
// never download Barber/Admin/Owner JS code.
const BarberPanelPage = lazyWithRetry(() => import('./pages/BarberPanelPage'));
const AdminPanelPage = lazyWithRetry(() => import('./pages/AdminPanelPage'));
const OwnerPanelPage = lazyWithRetry(() => import('./pages/OwnerPanelPage'));

function RouteLoadingFallback() {
  return (
    <div className="min-h-screen bg-surface flex flex-col items-center justify-center gap-3 p-6 text-pearl">
      <span className="w-9 h-9 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      <p className="font-body text-body-md text-on-surface-variant">در حال بارگذاری صفحه...</p>
    </div>
  );
}

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.replace('#', ''));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname, hash]);
  return null;
}

class AppErrorBoundary extends React.Component<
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

  componentDidCatch(error: unknown) {
    console.error('ArayeshgahYar UI Error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-surface text-pearl flex flex-col items-center justify-center p-6 text-center gap-4">
          <h1 className="font-headline text-headline-md">خطایی در نمایش صفحه رخ داد</h1>
          <p className="font-body text-body-md text-on-surface-variant">
            لطفاً صفحه را بازآوری کنید یا به صفحه اصلی بازگردید.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-6 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-lg inline-flex items-center hover:border-primary"
            >
              بارگذاری مجدد صفحه
            </button>
            <a
              href="/"
              className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-lg inline-flex items-center"
            >
              بازگشت به خانه
            </a>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  return (
    <AppErrorBoundary>
      <AppProvider>
        <BrowserRouter>
          <ScrollToTop />
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route
                path="/"
                element={
                  <PageGate pageKey="home">
                    <HomePage />
                  </PageGate>
                }
              />
              <Route path="/index.html" element={<Navigate to="/" replace />} />
              <Route
                path="/salons"
                element={
                  <PageGate pageKey="salons">
                    <SalonsPage />
                  </PageGate>
                }
              />
              <Route
                path="/salon/:id"
                element={
                  <PageGate pageKey="salons">
                    <SalonDetailPage />
                  </PageGate>
                }
              />
              <Route
                path="/booking"
                element={
                  <PageGate pageKey="booking">
                    <BookingPage />
                  </PageGate>
                }
              />
              <Route
                path="/booking/:salonId"
                element={
                  <PageGate pageKey="booking">
                    <BookingPage />
                  </PageGate>
                }
              />
              <Route
                path="/store"
                element={
                  <PageGate pageKey="store">
                    <StorePage />
                  </PageGate>
                }
              />
              <Route
                path="/product/:id"
                element={
                  <PageGate pageKey="store">
                    <ProductDetailPage />
                  </PageGate>
                }
              />
              <Route
                path="/verified"
                element={
                  <PageGate pageKey="verified">
                    <VerifiedPage />
                  </PageGate>
                }
              />
              <Route
                path="/complaints"
                element={
                  <PageGate pageKey="complaints">
                    <ComplaintsPage />
                  </PageGate>
                }
              />
              <Route
                path="/partner-register"
                element={
                  <PageGate pageKey="partner_register">
                    <PartnerRegisterPage />
                  </PageGate>
                }
              />
              <Route
                path="/about"
                element={
                  <PageGate pageKey="about">
                    <AboutPage />
                  </PageGate>
                }
              />
              <Route
                path="/about-us"
                element={
                  <PageGate pageKey="about">
                    <AboutPage />
                  </PageGate>
                }
              />
              <Route
                path="/contact"
                element={
                  <PageGate pageKey="contact">
                    <ContactPage />
                  </PageGate>
                }
              />
              <Route
                path="/contact-us"
                element={
                  <PageGate pageKey="contact">
                    <ContactPage />
                  </PageGate>
                }
              />
              <Route
                path="/support"
                element={
                  <PageGate pageKey="contact">
                    <ContactPage />
                  </PageGate>
                }
              />
              <Route
                path="/legal"
                element={
                  <PageGate pageKey="legal">
                    <LegalPage />
                  </PageGate>
                }
              />
              <Route
                path="/legal/:tab"
                element={
                  <PageGate pageKey="legal">
                    <LegalPage />
                  </PageGate>
                }
              />
              <Route
                path="/terms"
                element={
                  <PageGate pageKey="legal">
                    <LegalPage defaultTab="terms" />
                  </PageGate>
                }
              />
              <Route
                path="/privacy"
                element={
                  <PageGate pageKey="legal">
                    <LegalPage defaultTab="privacy" />
                  </PageGate>
                }
              />
              <Route path="/login" element={<LoginPage initialView="signin" />} />
              <Route path="/signin" element={<LoginPage initialView="signin" />} />
              <Route path="/auth" element={<LoginPage initialView="signin" />} />
              <Route path="/register" element={<LoginPage initialView="register" />} />
              <Route path="/signup" element={<LoginPage initialView="register" />} />
              <Route path="/forgot-password" element={<LoginPage initialView="forgot" />} />
              <Route path="/reset-password" element={<LoginPage initialView="forgot" />} />
              <Route
                path="/account"
                element={
                  <PageGate pageKey="account">
                    <AccountPage />
                  </PageGate>
                }
              />
              <Route
                path={PORTAL_ROUTES.barber}
                element={
                  <ProtectedRoute roles={['barber', 'admin', 'owner']}>
                    <PageGate pageKey="barber_panel">
                      <BarberPanelPage />
                    </PageGate>
                  </ProtectedRoute>
                }
              />
              <Route
                path={PORTAL_ROUTES.admin}
                element={
                  <ProtectedRoute roles={['admin', 'owner']}>
                    <AdminPanelPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path={`${PORTAL_ROUTES.admin}/:section`}
                element={
                  <ProtectedRoute roles={['admin', 'owner']}>
                    <AdminPanelPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path={PORTAL_ROUTES.owner}
                element={
                  <ProtectedRoute roles={['owner']}>
                    <OwnerPanelPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path={`${PORTAL_ROUTES.owner}/:section`}
                element={
                  <ProtectedRoute roles={['owner']}>
                    <OwnerPanelPage />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AppProvider>
    </AppErrorBoundary>
  );
}

export default App;
