import crypto from 'node:crypto';
import {NextFunction, Request, Response} from 'express';
import {env, secureCookies} from '../config/env.ts';
import {AppError} from '../utils/policy.ts';

export const CSRF_COOKIE_NAME = 'XSRF-TOKEN';
export const CSRF_HEADER_NAME = 'x-csrf-token';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const CSRF_EXEMPT_PATHS = new Set(['/api/auth/login', '/api/auth/register']);

export function issueCsrfCookie(res: Response): string {
  const token = crypto.randomBytes(32).toString('hex');
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    sameSite: 'strict',
    secure: secureCookies,
    path: '/',
    maxAge: env.refreshTtlDays * 24 * 60 * 60 * 1000,
  });
  return token;
}

export function clearCsrfCookie(res: Response): void {
  res.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: false,
    sameSite: 'strict',
    secure: secureCookies,
    path: '/',
  });
}

export function csrfProtection(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const requestPath = req.originalUrl.split('?')[0];
  if (CSRF_EXEMPT_PATHS.has(requestPath)) {
    next();
    return;
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.get(CSRF_HEADER_NAME);

  if (
    !cookieToken ||
    !headerToken ||
    typeof cookieToken !== 'string' ||
    typeof headerToken !== 'string'
  ) {
    next(new AppError(403, 'Missing CSRF token.', 'CSRF_TOKEN_MISSING'));
    return;
  }

  const cookieBuf = Buffer.from(cookieToken, 'utf8');
  const headerBuf = Buffer.from(headerToken, 'utf8');

  if (
    cookieBuf.length !== headerBuf.length ||
    !crypto.timingSafeEqual(cookieBuf, headerBuf)
  ) {
    next(new AppError(403, 'Invalid CSRF token.', 'CSRF_TOKEN_INVALID'));
    return;
  }

  next();
}
