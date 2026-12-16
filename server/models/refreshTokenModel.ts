import crypto from 'node:crypto';
import {PoolClient} from 'pg';
import {query} from '../config/db.ts';

export interface RefreshTokenRecord {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: Date;
  revoked_at: Date | null;
  created_at: Date;
}

export function hashOpaqueToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateOpaqueRefreshToken(): {rawToken: string; tokenHash: string} {
  const rawToken = crypto.randomBytes(32).toString('hex');
  return {
    rawToken,
    tokenHash: hashOpaqueToken(rawToken),
  };
}

export async function storeRefreshToken(
  input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  },
  client?: PoolClient
): Promise<RefreshTokenRecord> {
  const sql = `
    INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
    VALUES ($1, $2, $3)
    RETURNING *
  `;
  const params = [input.userId, input.tokenHash, input.expiresAt];
  const res = client
    ? await client.query<RefreshTokenRecord>(sql, params)
    : await query<RefreshTokenRecord>(sql, params);
  return res.rows[0];
}

export async function findActiveRefreshTokenByHash(
  tokenHash: string,
  client?: PoolClient
): Promise<RefreshTokenRecord | null> {
  const sql = `
    SELECT *
      FROM refresh_tokens
     WHERE token_hash = $1
       AND revoked_at IS NULL
       AND expires_at > now()
     ${client ? 'FOR UPDATE' : ''}
  `;
  const res = client
    ? await client.query<RefreshTokenRecord>(sql, [tokenHash])
    : await query<RefreshTokenRecord>(sql, [tokenHash]);
  return res.rows[0] ?? null;
}

export async function revokeRefreshTokenByHash(
  tokenHash: string,
  client?: PoolClient
): Promise<void> {
  const sql = `
    UPDATE refresh_tokens
       SET revoked_at = now()
     WHERE token_hash = $1
       AND revoked_at IS NULL
  `;
  if (client) {
    await client.query(sql, [tokenHash]);
  } else {
    await query(sql, [tokenHash]);
  }
}

export async function revokeAllUserRefreshTokens(
  userId: string,
  client?: PoolClient
): Promise<void> {
  const sql = `
    UPDATE refresh_tokens
       SET revoked_at = now()
     WHERE user_id = $1
       AND revoked_at IS NULL
  `;
  if (client) {
    await client.query(sql, [userId]);
  } else {
    await query(sql, [userId]);
  }
}
