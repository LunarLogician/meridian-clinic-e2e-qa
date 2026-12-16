import {NextFunction, Request, Response} from 'express';
import jwt from 'jsonwebtoken';
import {env, secureCookies} from '../config/env.ts';
import {findUserById, UserRole} from '../models/userModel.ts';
import {AppError} from '../utils/policy.ts';

export const ACCESS_COOKIE_NAME = 'access_token';
export const REFRESH_COOKIE_NAME = 'refresh_token';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

interface AccessTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
}

export function signAccessToken(user: {
  id: string;
  email: string;
  role: UserRole;
}): string {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
    },
    env.jwtAccessSecret,
    {
      expiresIn: `${env.jwtTtlMinutes}m`,
    }
  );
}

export function setAuthCookies(
  res: Response,
  tokens: {accessToken: string; refreshToken: string}
): void {
  res.cookie(ACCESS_COOKIE_NAME, tokens.accessToken, {
    httpOnly: true,
    sameSite: 'strict',
    secure: secureCookies,
    path: '/',
    maxAge: env.jwtTtlMinutes * 60 * 1000,
  });

  res.cookie(REFRESH_COOKIE_NAME, tokens.refreshToken, {
    httpOnly: true,
    sameSite: 'strict',
    secure: secureCookies,
    path: '/api/auth',
    maxAge: env.refreshTtlDays * 24 * 60 * 60 * 1000,
  });
}

export function clearAuthCookies(res: Response): void {
  res.clearCookie(ACCESS_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'strict',
    secure: secureCookies,
    path: '/',
  });

  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'strict',
    secure: secureCookies,
    path: '/api/auth',
  });
}

async function resolveUserFromRequest(req: Request): Promise<AuthenticatedUser | null> {
  const token = req.cookies?.[ACCESS_COOKIE_NAME];
  if (!token || typeof token !== 'string') {
    return null;
  }

  let decoded: AccessTokenPayload;
  try {
    decoded = jwt.verify(token, env.jwtAccessSecret) as AccessTokenPayload;
  } catch {
    return null;
  }

  if (!decoded?.sub) {
    return null;
  }

  const user = await findUserById(decoded.sub);
  if (!user || !user.is_active) {
    return null;
  }

  return {
    id: user.id,
    email: user.email,
    role: user.role,
    fullName: user.full_name,
  };
}

export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await resolveUserFromRequest(req);
    if (user) {
      req.user = user;
    }
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = req.cookies?.[ACCESS_COOKIE_NAME];
    if (!token || typeof token !== 'string') {
      throw new AppError(401, 'Authentication required.', 'UNAUTHORIZED');
    }

    let decoded: AccessTokenPayload;
    try {
      decoded = jwt.verify(token, env.jwtAccessSecret) as AccessTokenPayload;
    } catch {
      throw new AppError(401, 'Invalid or expired access token.', 'UNAUTHORIZED');
    }

    const user = await findUserById(decoded.sub);
    if (!user) {
      throw new AppError(401, 'User account not found.', 'UNAUTHORIZED');
    }
    if (!user.is_active) {
      throw new AppError(403, 'User account is deactivated.', 'ACCOUNT_DEACTIVATED');
    }

    req.user = {
      id: user.id,
      email: user.email,
      role: user.role,
      fullName: user.full_name,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'Authentication required.', 'UNAUTHORIZED'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(
        new AppError(
          403,
          'You do not have permission to perform this action.',
          'FORBIDDEN'
        )
      );
      return;
    }
    next();
  };
}
