import bcrypt from 'bcryptjs';
import {NextFunction, Request, Response} from 'express';
import {z} from 'zod';
import {withTransaction} from '../config/db.ts';
import {env} from '../config/env.ts';
import {
  clearAuthCookies,
  REFRESH_COOKIE_NAME,
  setAuthCookies,
  signAccessToken,
} from '../middleware/auth.ts';
import {
  clearCsrfCookie,
  CSRF_COOKIE_NAME,
  issueCsrfCookie,
} from '../middleware/csrf.ts';
import {
  findActiveRefreshTokenByHash,
  generateOpaqueRefreshToken,
  hashOpaqueToken,
  revokeRefreshTokenByHash,
  storeRefreshToken,
} from '../models/refreshTokenModel.ts';
import {
  createUser,
  findUserByEmail,
  findUserById,
  toSafeUser,
} from '../models/userModel.ts';
import {AppError, isValidPhone, PHONE_RULE_MESSAGE} from '../utils/policy.ts';

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  email: z.string().trim().email('Valid email address is required.').max(255),
  phone: z
    .string()
    .trim()
    .min(1, 'Phone number is required.')
    .max(30)
    .refine(isValidPhone, PHONE_RULE_MESSAGE),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required.'),
  password: z.string().min(1, 'Password is required.'),
});

function refreshExpiryDate(): Date {
  return new Date(Date.now() + env.refreshTtlDays * 24 * 60 * 60 * 1000);
}

export async function register(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = registerSchema.parse(req.body);
    const normalizedEmail = body.email.toLowerCase();

    const existing = await findUserByEmail(normalizedEmail);
    if (existing) {
      throw new AppError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(body.password, env.bcryptCost);
    const {rawToken, tokenHash} = generateOpaqueRefreshToken();

    const user = await withTransaction(async (client) => {
      const created = await createUser(
        {
          fullName: body.fullName,
          email: normalizedEmail,
          phone: body.phone,
          passwordHash,
          role: 'patient',
        },
        client
      );
      await storeRefreshToken(
        {
          userId: created.id,
          tokenHash,
          expiresAt: refreshExpiryDate(),
        },
        client
      );
      return created;
    });

    const accessToken = signAccessToken({
      id: user.id,
      email: user.email,
      role: user.role,
    });

    setAuthCookies(res, {accessToken, refreshToken: rawToken});
    issueCsrfCookie(res);

    res.status(201).json({user: toSafeUser(user)});
  } catch (err) {
    next(err);
  }
}

export async function login(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = loginSchema.parse(req.body);
    const user = await findUserByEmail(body.email);

    if (!user) {
      throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    const passwordMatch = await bcrypt.compare(body.password, user.password_hash);
    if (!passwordMatch) {
      throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    if (!user.is_active) {
      throw new AppError(403, 'This account has been deactivated.', 'ACCOUNT_DEACTIVATED');
    }

    const {rawToken, tokenHash} = generateOpaqueRefreshToken();
    await storeRefreshToken({
      userId: user.id,
      tokenHash,
      expiresAt: refreshExpiryDate(),
    });

    const accessToken = signAccessToken({
      id: user.id,
      email: user.email,
      role: user.role,
    });

    setAuthCookies(res, {accessToken, refreshToken: rawToken});
    issueCsrfCookie(res);

    res.status(200).json({user: toSafeUser(user)});
  } catch (err) {
    next(err);
  }
}

export async function refresh(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!rawRefreshToken || typeof rawRefreshToken !== 'string') {
      throw new AppError(401, 'Refresh token missing.', 'UNAUTHORIZED');
    }

    const incomingHash = hashOpaqueToken(rawRefreshToken);

    const result = await withTransaction(async (client) => {
      const tokenRow = await findActiveRefreshTokenByHash(incomingHash, client);
      if (!tokenRow) {
        throw new AppError(401, 'Invalid or expired refresh token.', 'UNAUTHORIZED');
      }

      const user = await findUserById(tokenRow.user_id, client);
      if (!user) {
        throw new AppError(401, 'User account not found.', 'UNAUTHORIZED');
      }
      if (!user.is_active) {
        throw new AppError(403, 'User account is deactivated.', 'ACCOUNT_DEACTIVATED');
      }

      await revokeRefreshTokenByHash(incomingHash, client);

      const rotated = generateOpaqueRefreshToken();
      await storeRefreshToken(
        {
          userId: user.id,
          tokenHash: rotated.tokenHash,
          expiresAt: refreshExpiryDate(),
        },
        client
      );

      return {user, newRefreshToken: rotated.rawToken};
    });

    const accessToken = signAccessToken({
      id: result.user.id,
      email: result.user.email,
      role: result.user.role,
    });

    setAuthCookies(res, {
      accessToken,
      refreshToken: result.newRefreshToken,
    });
    issueCsrfCookie(res);

    res.status(200).json({user: toSafeUser(result.user)});
  } catch (err) {
    next(err);
  }
}

export async function logout(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (rawRefreshToken && typeof rawRefreshToken === 'string') {
      const tokenHash = hashOpaqueToken(rawRefreshToken);
      await revokeRefreshTokenByHash(tokenHash);
    }

    clearAuthCookies(res);
    clearCsrfCookie(res);
    res.status(200).json({message: 'Logged out successfully.'});
  } catch (err) {
    next(err);
  }
}

export async function me(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required.', 'UNAUTHORIZED');
    }

    const user = await findUserById(req.user.id);
    if (!user || !user.is_active) {
      throw new AppError(401, 'Authentication required.', 'UNAUTHORIZED');
    }

    if (!req.cookies?.[CSRF_COOKIE_NAME]) {
      issueCsrfCookie(res);
    }

    res.status(200).json({user: toSafeUser(user)});
  } catch (err) {
    next(err);
  }
}
