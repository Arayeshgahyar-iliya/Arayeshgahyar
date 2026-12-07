import React from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import type { UserRole } from '../lib/api';

interface ProtectedRouteProps {
  children: React.ReactNode;
  roles?: UserRole[];
  permission?: string;
}

export function ProtectedRoute({ children, roles, permission }: ProtectedRouteProps) {
  const { authUser, authLoading, hasPermission } = useApp();
  const location = useLocation();

  if (authLoading) {
    return (
      <div className="min-h-screen bg-surface flex flex-col items-center justify-center gap-3 p-6 text-pearl">
        <span className="w-10 h-10 rounded-full border-2 border-primary border-t-transparent animate-spin" />
        <p className="font-body text-body-md text-on-surface-variant">در حال بررسی دسترسی و نشست امن...</p>
      </div>
    );
  }

  if (!authUser) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  }

  const roleAllowed = !roles || roles.includes(authUser.role);
  const permAllowed = !permission || authUser.role === 'owner' || hasPermission(permission);

  if (!roleAllowed || !permAllowed) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-surface-container border border-error/40 rounded-xl p-gutter-xl text-center flex flex-col items-center gap-4">
          <div className="w-14 h-14 rounded-full bg-error/15 border border-error/40 flex items-center justify-center text-error">
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              gpp_bad
            </span>
          </div>
          <h1 className="font-headline text-headline-md text-pearl">عدم دسترسی به این بخش</h1>
          <p className="font-body text-body-md text-on-surface-variant">
            حساب کاربری فعلی شما مجوز لازم برای ورود به این صفحه را ندارد.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/"
              className="min-h-[42px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center"
            >
              بازگشت به خانه
            </Link>
            <Link
              to="/account"
              className="min-h-[42px] px-5 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center"
            >
              حساب کاربری
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
