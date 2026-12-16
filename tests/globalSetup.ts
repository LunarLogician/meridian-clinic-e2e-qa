import pg from 'pg';
import {resolveTestDatabaseUrl, assertSafeTestDatabase} from './testDatabase.ts';

// Runs once before any test file. Makes sure the separate test database exists,
// so `npm test` works on a fresh machine without creating clinic_test by hand.
export default async function globalSetup(): Promise<void> {
  const testUrl = resolveTestDatabaseUrl();
  assertSafeTestDatabase(testUrl);

  const url = new URL(testUrl);
  const dbName = decodeURIComponent(url.pathname.replace(/^\//, ''));
  url.pathname = '/postgres';

  const client = new pg.Client({connectionString: url.toString()});
  try {
    await client.connect();
  } catch (err) {
    throw new Error(
      `Could not connect to PostgreSQL to prepare the test database "${dbName}". ` +
        `Is PostgreSQL running? (${(err as Error).message})`
    );
  }
  try {
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (exists.rowCount === 0) {
      await client.query(`CREATE DATABASE "${dbName.replace(/"/g, '""')}"`);
      console.log(`[tests] Created test database "${dbName}".`);
    }
  } finally {
    await client.end();
  }
  console.log(`[tests] Using test database "${dbName}" (your app database is not touched).`);
}
