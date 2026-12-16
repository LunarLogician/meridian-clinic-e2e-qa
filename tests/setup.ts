import bcrypt from 'bcryptjs';
import {Express} from 'express';
import request from 'supertest';
import {runMigrations} from '../db/migrate.ts';
import {pool, withTransaction} from '../server/config/db.ts';
import {createApp, errorHandler} from '../server/app.ts';
import {UserRole} from '../server/models/userModel.ts';
import {env} from '../server/config/env.ts';
import {assertSafeTestDatabase} from './testDatabase.ts';

export function createTestApp(): Express {
  const app = createApp();
  app.use(errorHandler);
  return app;
}

export async function resetDatabase(): Promise<void> {
  // Safety net: never wipe a database whose name does not end in _test.
  assertSafeTestDatabase(env.databaseUrl);
  await runMigrations();
  await withTransaction(async (client) => {
    // Delete notifications before appointments (ON DELETE RESTRICT) and appointments before slots/doctors/users
    await client.query('DELETE FROM notifications');
    await client.query('DELETE FROM appointments');
    await client.query('DELETE FROM availability_slots');
    await client.query('DELETE FROM doctors');
    await client.query('DELETE FROM refresh_tokens');
    await client.query('DELETE FROM app_settings');
    await client.query('DELETE FROM users');
  });
}

export function extractCookieValue(
  setCookieHeaders: string[] | string | undefined,
  cookieName: string
): string | null {
  if (!setCookieHeaders) return null;
  const list = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : [setCookieHeaders];
  for (const header of list) {
    const [pair] = header.split(';');
    const eqIndex = pair.indexOf('=');
    if (eqIndex === -1) continue;
    const name = pair.slice(0, eqIndex).trim();
    const val = pair.slice(eqIndex + 1).trim();
    if (name === cookieName) {
      return decodeURIComponent(val);
    }
  }
  return null;
}

export async function seedTestUser(input: {
  fullName: string;
  email: string;
  password?: string;
  phone?: string | null;
  role: UserRole;
  isActive?: boolean;
  specialty?: string;
  roomNumber?: string | null;
}): Promise<{userId: string; doctorId: string | null; email: string; password: string}> {
  const password = input.password ?? 'TestPass123!';
  const passwordHash = await bcrypt.hash(password, 12);
  const email = input.email.toLowerCase();

  return withTransaction(async (client) => {
    const userRes = await client.query<{id: string}>(
      `INSERT INTO users (full_name, email, phone, password_hash, role, is_active)
       VALUES ($1, $2, $3, $4, $5::user_role, $6)
       RETURNING id`,
      [
        input.fullName,
        email,
        input.phone ?? '+1 555-0100',
        passwordHash,
        input.role,
        input.isActive ?? true,
      ]
    );
    const userId = userRes.rows[0].id;

    let doctorId: string | null = null;
    if (input.role === 'doctor') {
      const docRes = await client.query<{id: string}>(
        `INSERT INTO doctors (user_id, specialty, room_number, is_accepting_bookings)
         VALUES ($1, $2, $3, TRUE)
         RETURNING id`,
        [userId, input.specialty ?? 'Cardiology', input.roomNumber ?? '101A']
      );
      doctorId = docRes.rows[0].id;
    }

    return {userId, doctorId, email, password};
  });
}

export async function loginAgent(
  app: Express,
  email: string,
  password = 'TestPass123!'
): Promise<{
  agent: ReturnType<typeof request.agent>;
  csrfToken: string;
  userId: string;
  role: UserRole;
}> {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({email, password});
  if (res.status !== 200) {
    throw new Error(
      `Test login failed for ${email}: status=${res.status} body=${JSON.stringify(res.body)}`
    );
  }
  const csrfToken = extractCookieValue(res.headers['set-cookie'], 'XSRF-TOKEN');
  if (!csrfToken) {
    throw new Error(`Missing XSRF-TOKEN cookie after login for ${email}`);
  }
  return {
    agent,
    csrfToken,
    userId: res.body.user.id,
    role: res.body.user.role,
  };
}

export function futureUtcSlotIso(hoursAhead: number, halfHourOffset = 0): string {
  const base = new Date(Date.now() + hoursAhead * 60 * 60 * 1000);
  base.setUTCMinutes(0, 0, 0);
  const ms = base.getTime() + (halfHourOffset + 2) * 30 * 60 * 1000;
  return new Date(ms).toISOString();
}

export async function closeTestPool(): Promise<void> {
  await pool.end();
}
