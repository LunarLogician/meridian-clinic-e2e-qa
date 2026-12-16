import React, {useState} from 'react';
import {AuthShell, Field, inputClass} from '../components/AuthShell';
import {useAuth} from '../context/AuthContext';
import {FieldErrors, hasErrors, validateLogin} from '../lib/validation';

// After signing in, each role lands on its own main page.
export function homePathForRole(role: string): string {
  switch (role) {
    case 'staff':
      return '/staff/slots';
    case 'doctor':
      return '/doctor/schedule';
    case 'admin':
      return '/admin/users';
    case 'management':
      return '/management/metrics';
    default:
      return '/doctors'; // patients
  }
}

// Shown only while developing / presenting (npm run dev), never in a production build.
const DEMO_ACCOUNTS = [
  {role: 'Patient', email: 'patient@clinic.local'},
  {role: 'Staff', email: 'staff@clinic.local'},
  {role: 'Doctor', email: 'dr.lin@clinic.local'},
  {role: 'Admin', email: 'admin@clinic.local'},
  {role: 'Management', email: 'management@clinic.local'},
];
const DEMO_PASSWORD = 'ClinicPass123!';

interface LoginPageProps {
  onNavigate: (path: string) => void;
}

export function LoginPage({onNavigate}: LoginPageProps) {
  const {user, loading, login, logout} = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<'email' | 'password'>>({});
  const [error, setError] = useState<string | null>(null);

  const [justSignedIn, setJustSignedIn] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const errors = validateLogin({email, password});
    setFieldErrors(errors);
    if (hasErrors(errors)) return; // TC-08: messages show under the empty fields

    setSubmitting(true);
    try {
      const signedIn = await login({email, password});
      setJustSignedIn(true);
      onNavigate(homePathForRole(signedIn.role));
    } catch (err) {
      // TC-06 / TC-07: the same message for a wrong password and an unknown email.
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  // Opening the site while still signed in from before: stay on the sign-in page,
  // but offer to continue as that person or to sign out and use another account.
  if (!loading && user && !justSignedIn) {
    return (
      <AuthShell title="Welcome back" subtitle="You are still signed in on this browser.">
        <div className="space-y-4" data-testid="already-signed-in">
          <p className="text-[15px] text-slate-800">
            Signed in as <strong>{user.fullName}</strong> ({user.email}).
          </p>
          <button
            type="button"
            onClick={() => onNavigate(homePathForRole(user.role))}
            className="btn-primary w-full cursor-pointer py-3.5 text-[15px]"
          >
            Continue as {user.fullName.split(' ')[0]}
          </button>
          <button
            type="button"
            data-testid="switch-account"
            onClick={() => void logout()}
            className="btn-ghost w-full cursor-pointer py-3"
          >
            Sign out and use another account
          </button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Welcome back" subtitle="Sign in with your registered email and password.">
      <form onSubmit={handleSubmit} noValidate className="space-y-5" data-testid="login-form">
        <Field id="login-email" label="Email address" error={fieldErrors.email}>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            aria-invalid={Boolean(fieldErrors.email)}
            className={inputClass(Boolean(fieldErrors.email))}
          />
        </Field>

        <Field id="login-password" label="Password" error={fieldErrors.password}>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Your password"
            aria-invalid={Boolean(fieldErrors.password)}
            className={inputClass(Boolean(fieldErrors.password))}
          />
        </Field>

        {error && (
          <div
            role="alert"
            data-testid="login-error"
            className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        <button type="submit" disabled={submitting} className="btn-primary w-full cursor-pointer py-3.5 text-[15px]">
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      <p className="mt-6 text-sm text-slate-600">
        New patient?{' '}
        <button
          type="button"
          onClick={() => onNavigate('/register')}
          className="font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
        >
          Create an account
        </button>
      </p>

      {import.meta.env.DEV && (
        <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 p-4">
          <p className="text-xs text-slate-500">
            <span className="font-semibold uppercase tracking-wide">Demo accounts</span> · click one
            to fill the form (password <code className="font-mono">{DEMO_PASSWORD}</code>)
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.email}
                type="button"
                onClick={() => {
                  setEmail(a.email);
                  setPassword(DEMO_PASSWORD);
                  setFieldErrors({});
                  setError(null);
                }}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 hover:border-teal-300 hover:bg-teal-50 cursor-pointer"
                title={a.email}
              >
                {a.role}
              </button>
            ))}
          </div>
        </div>
      )}
    </AuthShell>
  );
}
