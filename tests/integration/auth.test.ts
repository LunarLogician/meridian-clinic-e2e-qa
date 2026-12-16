import request from 'supertest';
import {afterAll, beforeEach, describe, expect, it} from 'vitest';
import {query} from '../../server/config/db.ts';
import {
  closeTestPool,
  createTestApp,
  extractCookieValue,
  loginAgent,
  resetDatabase,
  seedTestUser,
} from '../setup.ts';

const app = createTestApp();

describe('auth & CSRF integration tests', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeTestPool();
  });

  it('registers a patient without CSRF header, sets httpOnly auth cookies and XSRF-TOKEN, and rejects duplicate email', async () => {
    const res = await request(app).post('/api/auth/register').send({
      fullName: 'Alice Patient',
      email: 'alice@example.com',
      phone: '03001234567',
      password: 'StrongPassword123!',
    });

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('alice@example.com');
    expect(res.body.user.role).toBe('patient');
    expect(res.body.user.passwordHash).toBeUndefined();

    const setCookies = res.headers['set-cookie'] as unknown as string[];
    expect(setCookies.some((c) => c.startsWith('access_token=') && c.includes('HttpOnly'))).toBe(
      true
    );
    expect(setCookies.some((c) => c.startsWith('refresh_token=') && c.includes('HttpOnly'))).toBe(
      true
    );
    expect(
      setCookies.some((c) => c.startsWith('XSRF-TOKEN=') && !c.includes('HttpOnly'))
    ).toBe(true);

    const dupRes = await request(app).post('/api/auth/register').send({
      fullName: 'Alice Duplicate',
      email: 'alice@example.com',
      phone: '03001234568',
      password: 'StrongPassword123!',
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('EMAIL_EXISTS');
  });

  it('TC-02: rejects registration with missing fullName (400)', async () => {
    const res = await request(app).post('/api/auth/register').send({
      email: 'nofullname@example.com',
      phone: '03001234567',
      password: 'StrongPassword123!',
    });
    expect(res.status).toBe(400);
  });

  it('TC-02: rejects registration with missing phone (400)', async () => {
    const res = await request(app).post('/api/auth/register').send({
      fullName: 'No Phone User',
      email: 'nophone@example.com',
      password: 'StrongPassword123!',
    });
    expect(res.status).toBe(400);
  });

  it('logs in valid active users, rejects bad credentials, and blocks deactivated users', async () => {
    await seedTestUser({
      fullName: 'Active User',
      email: 'active@example.com',
      role: 'patient',
      isActive: true,
    });
    await seedTestUser({
      fullName: 'Disabled User',
      email: 'disabled@example.com',
      role: 'patient',
      isActive: false,
    });

    const okRes = await request(app).post('/api/auth/login').send({
      email: 'active@example.com',
      password: 'TestPass123!',
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.user.email).toBe('active@example.com');

    const badPassRes = await request(app).post('/api/auth/login').send({
      email: 'active@example.com',
      password: 'WrongPassword!',
    });
    expect(badPassRes.status).toBe(401);

    const inactiveRes = await request(app).post('/api/auth/login').send({
      email: 'disabled@example.com',
      password: 'TestPass123!',
    });
    expect(inactiveRes.status).toBe(403);
    expect(inactiveRes.body.error.code).toBe('ACCOUNT_DEACTIVATED');
  });

  it('TC-07: rejects login with unregistered email (401)', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'unregistered@example.com',
      password: 'SomePassword123!',
    });
    expect(res.status).toBe(401);
  });

  it('TC-08: rejects login with empty email and password (400)', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: '',
      password: '',
    });
    expect(res.status).toBe(400);
  });

  it('enforces double-submit CSRF on mutating endpoints, refresh, and logout', async () => {
    await seedTestUser({
      fullName: 'Patient One',
      email: 'p1@example.com',
      role: 'patient',
    });

    const {agent, csrfToken} = await loginAgent(app, 'p1@example.com');

    // Missing CSRF header on refresh -> 403
    const refreshNoCsrf = await agent.post('/api/auth/refresh');
    expect(refreshNoCsrf.status).toBe(403);
    expect(refreshNoCsrf.body.error.code).toBe('CSRF_TOKEN_MISSING');

    // Mismatched CSRF header on logout -> 403
    const logoutBadCsrf = await agent
      .post('/api/auth/logout')
      .set('X-CSRF-Token', 'invalid-token-value');
    expect(logoutBadCsrf.status).toBe(403);
    expect(logoutBadCsrf.body.error.code).toBe('CSRF_TOKEN_INVALID');

    // Valid CSRF header on refresh rotates token
    const refreshOk = await agent
      .post('/api/auth/refresh')
      .set('X-CSRF-Token', csrfToken);
    expect(refreshOk.status).toBe(200);

    const refreshCookies = refreshOk.headers['set-cookie'] as unknown as string[];
    const newCsrfToken = extractCookieValue(refreshCookies, 'XSRF-TOKEN');
    expect(newCsrfToken).toBeTruthy();

    // Valid CSRF on logout revokes refresh token and clears auth + CSRF cookies
    const logoutOk = await agent
      .post('/api/auth/logout')
      .set('X-CSRF-Token', newCsrfToken!);
    expect(logoutOk.status).toBe(200);

    // Agent no longer holds XSRF-TOKEN cookie after logout -> 403 CSRF_TOKEN_MISSING
    const afterLogoutAgent = await agent
      .post('/api/auth/refresh')
      .set('X-CSRF-Token', newCsrfToken!);
    expect(afterLogoutAgent.status).toBe(403);

    // Replaying pre-logout refresh + CSRF cookies fails with 401 because token was revoked in DB
    const afterLogoutReplay = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookies)
      .set('X-CSRF-Token', newCsrfToken!);
    expect(afterLogoutReplay.status).toBe(401);
  });

  it('invalidates reused old refresh tokens after rotation', async () => {
    await seedTestUser({
      fullName: 'Token User',
      email: 'token@example.com',
      role: 'patient',
    });

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'token@example.com',
      password: 'TestPass123!',
    });
    expect(loginRes.status).toBe(200);

    const cookies = loginRes.headers['set-cookie'] as unknown as string[];
    const oldRefreshCookie = cookies.find((c) => c.startsWith('refresh_token='));
    const csrf1 = extractCookieValue(cookies, 'XSRF-TOKEN')!;
    expect(oldRefreshCookie).toBeTruthy();

    // First refresh succeeds and revokes oldRefreshCookie in DB
    const firstRefresh = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf1);
    expect(firstRefresh.status).toBe(200);

    // Replaying the old refresh token fails with 401
    const replayRefresh = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [oldRefreshCookie!, `XSRF-TOKEN=${csrf1}`])
      .set('X-CSRF-Token', csrf1);
    expect(replayRefresh.status).toBe(401);

    const activeTokens = await query<{count: string}>(
      `SELECT COUNT(*)::text AS count FROM refresh_tokens WHERE revoked_at IS NULL`
    );
    expect(Number(activeTokens.rows[0].count)).toBe(1);
  });
});
