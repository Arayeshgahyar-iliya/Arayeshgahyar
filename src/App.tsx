import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { PageGate } from './components/PageGate';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AppProvider } from './context/AppContext';
import { PORTAL_ROUTES } from './lib/routes';
import { HomePage } from './pages/HomePage';

// Code-split secondary & privileged management bundles so unauthorized visitors
// never download Admin/Owner/Barber JS bundles and initial load stays fast.
const SalonsPage = lazy(() => import('./pages/SalonsPage').then((m) => ({ default: m.SalonsPage })));
const SalonDetailPage = lazy(() =>
  import('./pages/SalonDetailPage').then((m) => ({ default: m.SalonDetailPage }))
);
const BookingPage = lazy(() => import('./pages/BookingPage'));
const StorePage = lazy(() => import('./pages/StorePage'));
const ProductDetailPage = lazy(() => import('./pages/ProductDetailPage'));
const VerifiedPage = lazy(() => import('./pages/VerifiedPage'));
const ComplaintsPage = lazy(() => import('./pages/ComplaintsPage'));
const PartnerRegisterPage = lazy(() => import('./pages/PartnerRegisterPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));
const ContactPage = lazy(() => import('./pages/ContactPage'));
const LegalPage = lazy(() => import('./pages/LegalPage'));
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const AccountPage = lazy(() =>
  import('./pages/AccountPage').then((m) => ({ default: m.AccountPage }))
);
const BarberPanelPage = lazy(() => import('./pages/BarberPanelPage'));
const AdminPanelPage = lazy(() => import('./pages/AdminPanelPage'));
const OwnerPanelPage = lazy(() => import('./pages/OwnerPanelPage'));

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
          <a
            href="/"
            className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-lg inline-flex items-center"
          >
            بازگشت به خانه
          </a>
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
                path="/contact"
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
              <Route path="/login" element={<LoginPage />} />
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
