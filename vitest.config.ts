import {defineConfig} from 'vitest/config';
import {resolveTestDatabaseUrl} from './tests/testDatabase.ts';

// Tests always run on a separate database (clinic_test by default), never on clinic_db.
const testDatabaseUrl = resolveTestDatabaseUrl();
process.env.DATABASE_URL = testDatabaseUrl;
process.env.NODE_ENV = 'test';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    pool: 'forks',
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    include: ['tests/**/*.test.ts'],
    globalSetup: ['./tests/globalSetup.ts'],
    env: {
      DATABASE_URL: testDatabaseUrl,
      NODE_ENV: 'test',
    },
  },
});
