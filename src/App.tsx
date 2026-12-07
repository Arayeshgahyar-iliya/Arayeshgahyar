import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AppProvider } from './context/AppContext';
import AboutPage from './pages/AboutPage';
import { AccountPage } from './pages/AccountPage';
import AdminPanelPage from './pages/AdminPanelPage';
import BarberPanelPage from './pages/BarberPanelPage';
import BookingPage from './pages/BookingPage';
import ComplaintsPage from './pages/ComplaintsPage';
import ContactPage from './pages/ContactPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import OwnerPanelPage from './pages/OwnerPanelPage';
import PartnerRegisterPage from './pages/PartnerRegisterPage';
import ProductDetailPage from './pages/ProductDetailPage';
import { SalonDetailPage } from './pages/SalonDetailPage';
import { SalonsPage } from './pages/SalonsPage';
import StorePage from './pages/StorePage';
import VerifiedPage from './pages/VerifiedPage';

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
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/salons" element={<SalonsPage />} />
            <Route path="/salon/:id" element={<SalonDetailPage />} />
            <Route path="/booking" element={<BookingPage />} />
            <Route path="/booking/:salonId" element={<BookingPage />} />
            <Route path="/store" element={<StorePage />} />
            <Route path="/product/:id" element={<ProductDetailPage />} />
            <Route path="/verified" element={<VerifiedPage />} />
            <Route path="/complaints" element={<ComplaintsPage />} />
            <Route path="/partner-register" element={<PartnerRegisterPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route
              path="/barber-panel"
              element={
                <ProtectedRoute roles={['barber', 'admin', 'owner']}>
                  <BarberPanelPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <ProtectedRoute roles={['admin', 'owner']}>
                  <AdminPanelPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/:section"
              element={
                <ProtectedRoute roles={['admin', 'owner']}>
                  <AdminPanelPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner"
              element={
                <ProtectedRoute roles={['owner']}>
                  <OwnerPanelPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/:section"
              element={
                <ProtectedRoute roles={['owner']}>
                  <OwnerPanelPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AppProvider>
    </AppErrorBoundary>
  );
}

export default App;
