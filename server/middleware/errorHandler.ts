import {NextFunction, Request, Response} from 'express';
import {ZodError} from 'zod';
import {env} from '../config/env.ts';
import {AppError} from '../utils/policy.ts';

interface PgErrorLike {
  code?: string;
  constraint?: string;
  detail?: string;
  message?: string;
  errors?: Array<{code?: string}>;
}

const DB_UNAVAILABLE_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'ECONNRESET',
  'EHOSTUNREACH',
  '57P01',
  '57P02',
  '57P03',
]);

function isDbConnectionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as PgErrorLike;
  if (typeof e.code === 'string' && DB_UNAVAILABLE_CODES.has(e.code)) {
    return true;
  }
  if (Array.isArray(e.errors)) {
    return e.errors.some(
      (sub) => typeof sub?.code === 'string' && DB_UNAVAILABLE_CODES.has(sub.code)
    );
  }
  return false;
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: err.issues[0]?.message || 'Invalid request payload.',
        details: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
    });
    return;
  }

  if (isDbConnectionError(err)) {
    res.status(503).json({
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message:
          'Database is unreachable. Please ensure PostgreSQL is running and configured.',
      },
    });
    return;
  }

  const pgErr = err as PgErrorLike;
  if (pgErr && typeof pgErr.code === 'string') {
    if (pgErr.code === '23505') {
      const message =
        pgErr.constraint === 'uq_active_appointment_slot'
          ? 'This slot has already been booked.'
          : pgErr.constraint === 'uq_users_email'
            ? 'An account with this email already exists.'
            : 'Resource already exists.';
      res.status(409).json({
        error: {
          code: 'CONFLICT',
          message,
        },
      });
      return;
    }

    if (pgErr.code === '23P01') {
      res.status(409).json({
        error: {
          code: 'SLOT_OVERLAP_CONFLICT',
          message: 'Availability slot overlaps with an existing slot for this doctor.',
        },
      });
      return;
    }

    if (pgErr.code === '23503') {
      res.status(409).json({
        error: {
          code: 'REFERENCE_CONFLICT',
          message: 'Operation conflicts with referenced clinic records.',
        },
      });
      return;
    }

    if (pgErr.code === '23514') {
      res.status(400).json({
        error: {
          code: 'CONSTRAINT_VIOLATION',
          message: pgErr.message || 'Database constraint validation failed.',
        },
      });
      return;
    }

    if (pgErr.code === '22P02') {
      res.status(400).json({
        error: {
          code: 'INVALID_IDENTIFIER',
          message: 'Invalid identifier format.',
        },
      });
      return;
    }
  }

  if (!env.isTest) {
    console.error('Unhandled error:', err);
  }

  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: env.isProduction
        ? 'An unexpected error occurred.'
        : err instanceof Error
          ? err.message
          : 'An unexpected error occurred.',
    },
  });
}
