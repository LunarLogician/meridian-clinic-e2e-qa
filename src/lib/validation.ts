// Form checks that run in the browser before anything is sent, so the messages appear
// on the page under each field (TC-02, TC-03, TC-08). The server checks the same rules
// again, because a browser check alone can be bypassed (e.g. with Postman).

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidPhone(phone: string): boolean {
  return /^\+?\d{10,15}$/.test(phone.replace(/[\s-]/g, ''));
}

export function validateRegistration(v: {
  fullName: string;
  email: string;
  phone: string;
  password: string;
}): FieldErrors<'fullName' | 'email' | 'phone' | 'password'> {
  const errors: FieldErrors<'fullName' | 'email' | 'phone' | 'password'> = {};
  if (!v.fullName.trim()) errors.fullName = 'Full name is required.';
  else if (v.fullName.trim().length < 2) errors.fullName = 'Full name must be at least 2 characters.';

  if (!v.email.trim()) errors.email = 'Email address is required.';
  else if (!EMAIL_RE.test(v.email.trim())) errors.email = 'Enter a valid email address, e.g. ali@gmail.com.';

  if (!v.phone.trim()) errors.phone = 'Phone number is required.';
  else if (!isValidPhone(v.phone)) errors.phone = 'Enter a valid phone number with 10 to 15 digits, e.g. 03001234567.';

  if (!v.password) errors.password = 'Password is required.';
  else if (v.password.length < 8) errors.password = 'Password must be at least 8 characters.';
  return errors;
}

export function validateLogin(v: {email: string; password: string}): FieldErrors<'email' | 'password'> {
  const errors: FieldErrors<'email' | 'password'> = {};
  if (!v.email.trim()) errors.email = 'Email address is required.';
  else if (!EMAIL_RE.test(v.email.trim())) errors.email = 'Enter a valid email address.';
  if (!v.password) errors.password = 'Password is required.';
  return errors;
}

export function hasErrors(errors: Record<string, string | undefined>): boolean {
  return Object.values(errors).some(Boolean);
}
