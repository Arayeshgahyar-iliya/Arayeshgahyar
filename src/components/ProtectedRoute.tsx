import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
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

  // Wait for server-side session verification before deciding access
  if (authLoading) {
    return (
      <div className="min-h-screen bg-surface flex flex-col items-center justify-center gap-3 p-6 text-pearl">
        <span className="w-10 h-10 rounded-full border-2 border-primary border-t-transparent animate-spin" />
        <p className="font-body text-body-md text-on-surface-variant">در حال احراز هویت و بررسی مجوز...</p>
      </div>
    );
  }

  // Send guests to login and back to the page they asked for afterwards.
  if (!authUser) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/login?next=${next}`} replace />;
  }

  const hasSalonMembership =
    (authUser.salon_memberships?.length ?? 0) > 0 || Boolean(authUser.salon_id);
  const roleAllowed =
    !roles ||
    roles.includes(authUser.role) ||
    (roles.includes('barber') && hasSalonMembership);
  const permAllowed = !permission || authUser.role === 'owner' || hasPermission(permission);

  // Reject unauthorized roles/permissions back to the homepage immediately
  if (!roleAllowed || !permAllowed) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
