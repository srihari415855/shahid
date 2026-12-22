import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../api/client';

interface ProtectedRouteProps {
  allowedRole: UserRole;
  requireOnboarding?: boolean;
  children: React.ReactNode;
}

const ROLE_DASHBOARD: Record<UserRole, string> = {
  FARMER: '/farmer/dashboard',
  BUYER: '/buyer/dashboard',
  CONSUMER: '/consumer/dashboard',
};

const ROLE_LOGIN: Record<UserRole, string> = {
  FARMER: '/farmer/login',
  BUYER: '/buyer/login',
  CONSUMER: '/consumer/login',
};

export function ProtectedRoute({
  allowedRole,
  requireOnboarding = true,
  children,
}: ProtectedRouteProps) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50" role="status">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-agri-600 border-t-transparent" />
          <p className="text-sm text-stone-600">Verifying session...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to={ROLE_LOGIN[allowedRole]} state={{ from: location.pathname }} replace />;
  }

  if (user.role !== allowedRole) {
    return <Navigate to={ROLE_DASHBOARD[user.role]} replace />;
  }

  if (requireOnboarding && !user.onboardingCompleted) {
    return <Navigate to={`/${allowedRole.toLowerCase()}/onboarding`} replace />;
  }

  return <>{children}</>;
}
