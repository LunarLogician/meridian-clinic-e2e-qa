import React, {useState} from 'react';
import {AuthShell, Field, inputClass} from '../components/AuthShell';
import {useAuth} from '../context/AuthContext';
import {FieldErrors, hasErrors, validateRegistration} from '../lib/validation';
import {showToast} from '../lib/toast';

type RegField = 'fullName' | 'email' | 'phone' | 'password';

interface RegisterPageProps {
  onNavigate: (path: string) => void;
}

export function RegisterPage({onNavigate}: RegisterPageProps) {
  const {register} = useAuth();
  const [values, setValues] = useState({fullName: '', email: '', phone: '', password: ''});
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<RegField>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (field: RegField) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues((v) => ({...v, [field]: e.target.value}));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const errors = validateRegistration(values);
    setFieldErrors(errors);
    if (hasErrors(errors)) return; // TC-02 / TC-03: messages show under each field

    setSubmitting(true);
    try {
      const user = await register(values);
      // TC-01: registration success message.
      showToast(`Registration successful. Welcome, ${user.fullName}!`, 'success');
      onNavigate('/doctors');
    } catch (err) {
      // TC-04: "An account with this email already exists." comes from the server.
      const message = err instanceof Error ? err.message : 'Unable to register account.';
      if (/already exists/i.test(message)) {
        setFieldErrors({email: 'This email address is already registered. Please sign in instead.'});
      } else {
        setError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const fields: Array<{
    key: RegField;
    id: string;
    label: string;
    type: string;
    placeholder: string;
    autoComplete: string;
  }> = [
    {key: 'fullName', id: 'reg-name', label: 'Full name', type: 'text', placeholder: 'Ali Ahmed', autoComplete: 'name'},
    {key: 'email', id: 'reg-email', label: 'Email address', type: 'email', placeholder: 'ali@gmail.com', autoComplete: 'email'},
    {key: 'phone', id: 'reg-phone', label: 'Phone number', type: 'tel', placeholder: '03001234567', autoComplete: 'tel'},
    {key: 'password', id: 'reg-password', label: 'Password', type: 'password', placeholder: 'At least 8 characters', autoComplete: 'new-password'},
  ];

  return (
    <AuthShell
      title="Create your patient account"
      subtitle="Register once to book, view and manage your clinic appointments."
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5" data-testid="register-form">
        {fields.map((f) => (
          <Field key={f.key} id={f.id} label={f.label} error={fieldErrors[f.key]}>
            <input
              id={f.id}
              type={f.type}
              autoComplete={f.autoComplete}
              value={values[f.key]}
              onChange={set(f.key)}
              placeholder={f.placeholder}
              aria-invalid={Boolean(fieldErrors[f.key])}
              className={inputClass(Boolean(fieldErrors[f.key]))}
            />
          </Field>
        ))}

        {error && (
          <div
            role="alert"
            data-testid="register-error"
            className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        <button type="submit" disabled={submitting} className="btn-primary w-full cursor-pointer py-3.5 text-[15px]">
          {submitting ? 'Creating account…' : 'Register'}
        </button>
      </form>

      <p className="mt-6 text-sm text-slate-600">
        Already registered?{' '}
        <button
          type="button"
          onClick={() => onNavigate('/login')}
          className="font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
        >
          Sign in
        </button>
      </p>
    </AuthShell>
  );
}
