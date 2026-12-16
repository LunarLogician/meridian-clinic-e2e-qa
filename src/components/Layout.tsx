import React, {useState} from 'react';
import {
  BarChart3,
  Calendar,
  CalendarClock,
  ClipboardList,
  Clock,
  LogOut,
  Mail,
  Menu,
  Search,
  Users,
  X,
} from 'lucide-react';
import {useAuth} from '../context/AuthContext';
import {formatLocalDateTime, getClinicTimezoneLabel, getTestClock} from '../lib/datetime';
import {UserRole} from '../types/api';
import {BackgroundBlobs, BrandMark, Pebble, Squiggle} from './Brand';

interface NavItem {
  path: string;
  label: string;
  icon: React.ComponentType<{className?: string}>;
  roles: Array<UserRole | 'public'>;
}

const NAV_ITEMS: NavItem[] = [
  {
    path: '/doctors',
    label: 'Find a doctor',
    icon: Search,
    roles: ['public', 'patient', 'doctor', 'staff', 'admin', 'management'],
  },
  {
    path: '/appointments',
    label: 'My appointments',
    icon: Calendar,
    roles: ['patient'],
  },
  {
    path: '/notifications',
    label: 'My emails',
    icon: Mail,
    roles: ['patient'],
  },
  {
    path: '/doctor/schedule',
    label: 'My schedule',
    icon: ClipboardList,
    roles: ['doctor'],
  },
  {
    path: '/staff/slots',
    label: 'Manage slots',
    icon: CalendarClock,
    roles: ['staff', 'admin'],
  },
  {
    path: '/appointments',
    label: 'Appointments',
    icon: ClipboardList,
    roles: ['staff', 'admin'],
  },
  {
    path: '/notifications',
    label: 'Email log',
    icon: Mail,
    roles: ['staff', 'admin'],
  },
  {
    path: '/admin/users',
    label: 'Users & roles',
    icon: Users,
    roles: ['admin'],
  },
  {
    path: '/management/metrics',
    label: 'Clinic metrics',
    icon: BarChart3,
    roles: ['management', 'admin'],
  },
];

interface LayoutProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export function Layout({
  currentPath,
  onNavigate,
  title,
  subtitle,
  children,
}: LayoutProps) {
  const {user, logout} = useAuth();
  const testClock = getTestClock();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) =>
    user ? item.roles.includes(user.role) : item.roles.includes('public')
  );

  const handleNavClick = (path: string) => {
    setMobileMenuOpen(false);
    onNavigate(path);
  };

  const handleLogout = async () => {
    await logout();
    onNavigate('/login');
  };

  const isActive = (path: string) =>
    currentPath === path || currentPath.startsWith(path + '/');

  return (
    <div className="relative min-h-screen text-slate-900">
      <BackgroundBlobs />

      <header className="sticky top-0 z-20 bg-slate-50/85 backdrop-blur-sm">
        <div className="mx-auto flex h-20 max-w-6xl items-center gap-6 px-4 sm:px-8 lg:gap-10">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation"
            className="lg:hidden -ml-2 rounded-[18px] p-2 text-slate-700 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
          >
            <Menu className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => handleNavClick(user ? '/doctors' : '/login')}
            className="flex shrink-0 items-center gap-2.5 rounded-[18px] font-serif text-2xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
          >
            <BrandMark />
            <span>Meridian</span>
          </button>

          <nav aria-label="Main" className="hidden lg:flex items-center gap-7 text-[15px]">
            {visibleNav.map((item) => {
              const active = isActive(item.path);
              return (
                <button
                  key={`${item.path}-${item.label}`}
                  type="button"
                  data-testid={`nav-${item.label.toLowerCase().replace(/[^a-z]+/g, '-')}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => handleNavClick(item.path)}
                  className={`relative whitespace-nowrap rounded-2xl py-1 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 cursor-pointer ${
                    active ? 'font-semibold text-slate-900' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                  {active && (
                    <Squiggle className="absolute -bottom-2 left-0 h-2 w-full text-teal-400" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-3">
            {user ? (
              <>
                <span className="hidden sm:flex items-center gap-2.5 text-sm text-slate-600">
                  <Pebble name={user.fullName} size="sm" />
                  <span className="flex flex-col leading-tight">
                    <span className="font-medium text-slate-900">{user.fullName}</span>
                    <span className="text-xs capitalize text-slate-500">{user.role}</span>
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  title="Sign out"
                  className="inline-flex items-center gap-2 rounded-2xl px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden md:inline">Sign out</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="rounded-[18px] px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/register')}
                  className="btn-primary cursor-pointer"
                >
                  Register
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 flex h-full w-72 flex-col bg-white shadow-2xl" style={{borderRadius: '0 32px 32px 0'}}>
            <div className="flex h-20 items-center justify-between px-5">
              <span className="flex items-center gap-2.5 font-serif text-2xl">
                <BrandMark />
                Meridian
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
                className="rounded-[18px] p-2 text-slate-500 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav aria-label="Main" className="flex-1 space-y-1 px-3">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.path);
                return (
                  <button
                    key={`${item.path}-${item.label}`}
                    type="button"
                    onClick={() => handleNavClick(item.path)}
                    className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-sm ${
                      active ? 'bg-teal-50 font-semibold text-teal-900' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            {user && (
              <div className="flex items-center gap-3 p-5">
                <Pebble name={user.fullName} size="sm" />
                <span className="flex flex-col text-sm leading-tight">
                  <span className="font-medium">{user.fullName}</span>
                  <span className="text-xs capitalize text-slate-500">{user.role}</span>
                </span>
              </div>
            )}
          </aside>
        </div>
      )}

      <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6 sm:px-8">
        {testClock !== null && (
          <div
            role="status"
            data-testid="test-clock-banner"
            className="mb-6 inline-flex items-center gap-2 rounded-2xl border border-dashed border-amber-400 bg-amber-50/80 px-4 py-2 text-sm text-amber-900"
          >
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>Test clock on:</strong> the app is treating the time as{' '}
              {formatLocalDateTime(new Date(testClock).toISOString())}.
            </span>
          </div>
        )}
        <div className="mb-8">
          <h1 className="text-4xl leading-tight text-slate-900 sm:text-[2.75rem]">{title}</h1>
          {subtitle && <p className="mt-2 max-w-2xl text-[15px] text-slate-600">{subtitle}</p>}
          <p className="mt-1 text-xs text-slate-500">Times shown in {getClinicTimezoneLabel()}</p>
        </div>
        {children}
      </main>
    </div>
  );
}
