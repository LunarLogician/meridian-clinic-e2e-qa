import {useCallback, useEffect, useState} from 'react';
import {Layout} from './components/Layout';
import {Toaster} from './components/Toaster';
import {ProtectedRoute} from './components/ProtectedRoute';
import {AuthProvider} from './context/AuthContext';
import {AdminUsersPage} from './pages/AdminUsersPage';
import {AppointmentsPage} from './pages/AppointmentsPage';
import {DoctorSchedulePage} from './pages/DoctorSchedulePage';
import {DoctorsPage} from './pages/DoctorsPage';
import {LoginPage} from './pages/LoginPage';
import {NotificationsPage} from './pages/NotificationsPage';
import {ManagementDashboardPage} from './pages/ManagementDashboardPage';
import {RegisterPage} from './pages/RegisterPage';
import {StaffSlotsPage} from './pages/StaffSlotsPage';

function normalizePath(pathname: string): string {
  // Opening the site (http://localhost:3000/) shows the Sign In page first.
  if (!pathname || pathname === '/') return '/login';
  return pathname.length > 1 && pathname.endsWith('/')
    ? pathname.slice(0, -1)
    : pathname;
}

export default function App() {
  const [currentPath, setCurrentPath] = useState<string>(() =>
    normalizePath(window.location.pathname)
  );

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(normalizePath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((to: string) => {
    const nextPath = normalizePath(to);
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setCurrentPath(nextPath);
    window.scrollTo({top: 0, behavior: 'auto'});
  }, []);

  const renderRoute = () => {
    if (currentPath === '/login') {
      return (
        // Full-screen split layout, no sidebar (see components/AuthShell.tsx)
        <LoginPage onNavigate={navigate} />
      );
    }

    if (currentPath === '/register') {
      return (
        <RegisterPage onNavigate={navigate} />
      );
    }

    if (currentPath === '/appointments') {
      return (
        <ProtectedRoute
          allowedRoles={['patient', 'staff', 'admin']}
          onNavigate={navigate}
        >
          <Layout
            currentPath={currentPath}
            onNavigate={navigate}
            title="Your appointments"
            subtitle="Upcoming and past visits. You can cancel or move a visit up to two hours before it starts."
          >
            <AppointmentsPage onNavigate={navigate} />
          </Layout>
        </ProtectedRoute>
      );
    }

    if (currentPath === '/notifications') {
      return (
        <ProtectedRoute
          allowedRoles={['patient', 'staff', 'admin']}
          onNavigate={navigate}
        >
          <Layout
            currentPath={currentPath}
            onNavigate={navigate}
            title="Your emails"
            subtitle="Every email the clinic sent about your appointments, and whether it was delivered."
          >
            <NotificationsPage />
          </Layout>
        </ProtectedRoute>
      );
    }

    if (currentPath === '/doctor/schedule') {
      return (
        <ProtectedRoute allowedRoles={['doctor']} onNavigate={navigate}>
          <Layout
            currentPath={currentPath}
            onNavigate={navigate}
            title="Your schedule"
            subtitle="The patients booked with you, in order."
          >
            <DoctorSchedulePage />
          </Layout>
        </ProtectedRoute>
      );
    }

    if (currentPath === '/staff/slots') {
      return (
        <ProtectedRoute allowedRoles={['staff', 'admin']} onNavigate={navigate}>
          <Layout
            currentPath={currentPath}
            onNavigate={navigate}
            title="Doctor availability"
            subtitle="Add, move or remove 30-minute visit times for each doctor."
          >
            <StaffSlotsPage />
          </Layout>
        </ProtectedRoute>
      );
    }

    if (currentPath === '/admin/users') {
      return (
        <ProtectedRoute allowedRoles={['admin']} onNavigate={navigate}>
          <Layout
            currentPath={currentPath}
            onNavigate={navigate}
            title="Users & roles"
            subtitle="Create clinic accounts, change roles, and switch access on or off."
          >
            <AdminUsersPage />
          </Layout>
        </ProtectedRoute>
      );
    }

    if (currentPath === '/management/metrics') {
      return (
        <ProtectedRoute
          allowedRoles={['management', 'admin']}
          onNavigate={navigate}
        >
          <Layout
            currentPath={currentPath}
            onNavigate={navigate}
            title="Clinic at a glance"
            subtitle="How busy the clinic is, which specialties are in demand, and how emails are doing."
          >
            <ManagementDashboardPage />
          </Layout>
        </ProtectedRoute>
      );
    }

    return (
      <Layout
        currentPath="/doctors"
        onNavigate={navigate}
        title="Who would you like to see?"
        subtitle="Pick a doctor, circle a time, and you're booked. Take your time, there's no rush."
      >
        <DoctorsPage onNavigate={navigate} />
      </Layout>
    );
  };

  return (
    <AuthProvider>
      {renderRoute()}
      <Toaster />
    </AuthProvider>
  );
}
