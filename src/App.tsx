/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { HomePage } from './pages/HomePage';
import { SalonsPage } from './pages/SalonsPage';
import { SalonDetailPage } from './pages/SalonDetailPage';
import BookingPage from './pages/BookingPage';
import StorePage from './pages/StorePage';
import ProductDetailPage from './pages/ProductDetailPage';
import VerifiedPage from './pages/VerifiedPage';
import AboutPage from './pages/AboutPage';
import ContactPage from './pages/ContactPage';
import ComplaintsPage from './pages/ComplaintsPage';
import PartnerRegisterPage from './pages/PartnerRegisterPage';
import LoginPage from './pages/LoginPage';
import BarberPanelPage from './pages/BarberPanelPage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <AppProvider>
      <HashRouter>
        <ScrollToTop />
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
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </HashRouter>
    </AppProvider>
  );
}
