import React from 'react';
import {useAuth} from '../context/AuthContext';
import {UserRole} from '../types/api';

interface ProtectedRouteProps {
  allowedRoles?: UserRole[];
  onNavigate: (path: string) => void;
  children: React.ReactNode;
}

export function ProtectedRoute({
  allowedRoles,
  onNavigate,
  children,
}: ProtectedRouteProps) {
  const {user, loading} = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-500">Loading session...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="card p-8 max-w-md w-full">
          <h2 className="text-3xl text-slate-900">Sign in required</h2>
          <p className="mt-2 text-sm text-slate-600">
            Please sign in with your clinic account to access this section.
          </p>
          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="btn-primary cursor-pointer"
            >
              Go to sign in
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/doctors')}
              className="btn-ghost cursor-pointer"
            >
              Browse doctors
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="card p-8 max-w-md w-full">
          <h2 className="text-3xl text-slate-900" data-testid="access-restricted">Access restricted</h2>
          <p className="mt-2 text-sm text-slate-600">
            Your account role ({user.role}) does not have access to this page.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/doctors')}
            className="btn-primary mt-6 cursor-pointer"
          >
            Back to find a doctor
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
