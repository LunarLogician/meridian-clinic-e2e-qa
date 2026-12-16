// The tests delete every row in the database they run on.
// So they must NEVER run against the app's real database (clinic_db).

export const DEFAULT_TEST_DATABASE_URL =
  'postgresql://clinic_user:clinic_pass@localhost:5432/clinic_test';

// TEST_DATABASE_URL wins. Otherwise, if DATABASE_URL already points at a *_test
// database (the old long command), keep it. Otherwise use clinic_test.
export function resolveTestDatabaseUrl(): string {
  const explicit = process.env.TEST_DATABASE_URL?.trim();
  if (explicit) return explicit;
  const current = process.env.DATABASE_URL?.trim();
  if (current && databaseName(current).endsWith('_test')) return current;
  return DEFAULT_TEST_DATABASE_URL;
}

export function databaseName(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
  } catch {
    return '';
  }
}

export function assertSafeTestDatabase(url: string): void {
  const name = databaseName(url);
  if (!name.endsWith('_test')) {
    throw new Error(
      `Refusing to run tests against database "${name}". Tests wipe all data, ` +
        'so the database name must end with "_test" (for example clinic_test).'
    );
  }
}
