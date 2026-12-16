import {PoolClient} from 'pg';
import {query} from '../config/db.ts';

export type UserRole = 'patient' | 'doctor' | 'staff' | 'admin' | 'management';

export interface UserRecord {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  password_hash: string;
  role: UserRole;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface SafeUser {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export function toSafeUser(row: UserRecord): SafeUser {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    isActive: row.is_active,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function findUserByEmail(
  email: string,
  client?: PoolClient
): Promise<UserRecord | null> {
  const normalized = email.trim().toLowerCase();
  const sql = `SELECT * FROM users WHERE email = $1`;
  const res = client
    ? await client.query<UserRecord>(sql, [normalized])
    : await query<UserRecord>(sql, [normalized]);
  return res.rows[0] ?? null;
}

export async function findUserById(
  id: string,
  client?: PoolClient
): Promise<UserRecord | null> {
  const sql = `SELECT * FROM users WHERE id = $1`;
  const res = client
    ? await client.query<UserRecord>(sql, [id])
    : await query<UserRecord>(sql, [id]);
  return res.rows[0] ?? null;
}

export async function findUserByIdForUpdate(
  id: string,
  client: PoolClient
): Promise<UserRecord | null> {
  const res = await client.query<UserRecord>(
    `SELECT * FROM users WHERE id = $1 FOR UPDATE`,
    [id]
  );
  return res.rows[0] ?? null;
}

export async function createUser(
  input: {
    fullName: string;
    email: string;
    phone: string | null;
    passwordHash: string;
    role: UserRole;
    isActive?: boolean;
  },
  client?: PoolClient
): Promise<UserRecord> {
  const sql = `
    INSERT INTO users (full_name, email, phone, password_hash, role, is_active)
    VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING *
  `;
  const params = [
    input.fullName.trim(),
    input.email.trim().toLowerCase(),
    input.phone ? input.phone.trim() : null,
    input.passwordHash,
    input.role,
    input.isActive ?? true,
  ];
  const res = client
    ? await client.query<UserRecord>(sql, params)
    : await query<UserRecord>(sql, params);
  return res.rows[0];
}

export async function listUsersWithDoctorInfo(filters: {
  role?: UserRole;
  isActive?: boolean;
  search?: string;
}): Promise<
  Array<
    UserRecord & {
      doctor_id: string | null;
      specialty: string | null;
      room_number: string | null;
      bio: string | null;
      is_accepting_bookings: boolean | null;
    }
  >
> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters.role) {
    params.push(filters.role);
    conditions.push(`u.role = $${params.length}`);
  }
  if (typeof filters.isActive === 'boolean') {
    params.push(filters.isActive);
    conditions.push(`u.is_active = $${params.length}`);
  }
  if (filters.search && filters.search.trim().length > 0) {
    params.push(`%${filters.search.trim()}%`);
    conditions.push(
      `(u.full_name ILIKE $${params.length} OR u.email ILIKE $${params.length})`
    );
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const res = await query<
    UserRecord & {
      doctor_id: string | null;
      specialty: string | null;
      room_number: string | null;
      bio: string | null;
      is_accepting_bookings: boolean | null;
    }
  >(
    `
    SELECT u.*,
           d.id AS doctor_id,
           d.specialty,
           d.room_number,
           d.bio,
           d.is_accepting_bookings
      FROM users u
      LEFT JOIN doctors d ON d.user_id = u.id
      ${whereClause}
     ORDER BY u.created_at DESC, u.full_name ASC
    `,
    params
  );

  return res.rows;
}

export async function countActiveAdminsExcluding(
  excludeUserId: string,
  client: PoolClient
): Promise<number> {
  const res = await client.query<{cnt: string}>(
    `SELECT COUNT(*)::text AS cnt
       FROM users
      WHERE role = 'admin'
        AND is_active = TRUE
        AND id <> $1`,
    [excludeUserId]
  );
  return Number.parseInt(res.rows[0]?.cnt ?? '0', 10);
}

export async function updateUserRoleAndStatus(
  input: {
    userId: string;
    role?: UserRole;
    isActive?: boolean;
    fullName?: string;
    phone?: string | null;
  },
  client: PoolClient
): Promise<UserRecord> {
  const res = await client.query<UserRecord>(
    `
    UPDATE users
       SET role = COALESCE($2, role),
           is_active = COALESCE($3, is_active),
           full_name = COALESCE($4, full_name),
           phone = CASE WHEN $5::boolean THEN $6 ELSE phone END
     WHERE id = $1
     RETURNING *
    `,
    [
      input.userId,
      input.role ?? null,
      typeof input.isActive === 'boolean' ? input.isActive : null,
      input.fullName ? input.fullName.trim() : null,
      input.phone !== undefined,
      input.phone !== undefined ? (input.phone ? input.phone.trim() : null) : null,
    ]
  );
  return res.rows[0];
}
