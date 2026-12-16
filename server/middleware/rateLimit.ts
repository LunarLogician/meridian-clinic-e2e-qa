import rateLimit, {ipKeyGenerator} from 'express-rate-limit';
import {env} from '../config/env.ts';

function clientIpKey(req: {ip?: string; socket?: {remoteAddress?: string}}): string {
  const rawIp = req.ip || req.socket?.remoteAddress || '127.0.0.1';
  return ipKeyGenerator(rawIp);
}

// When RATE_LIMIT_ENABLED=false (e.g. for a JMeter load test), requests are never limited.
const skip = () => !env.rateLimit.enabled;

export const apiRateLimiter = rateLimit({
  skip,
  windowMs: env.rateLimit.windowMs,
  limit: env.rateLimit.maxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientIpKey,
  validate: {
    trustProxy: true,
    xForwardedForHeader: false,
  },
  message: {
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests. Please try again later.',
    },
  },
});

// Only failed sign-in/registration attempts count towards this limit, so normal
// use (and the Postman test run) is never blocked, but password guessing is.
export const authRateLimiter = rateLimit({
  skip,
  skipSuccessfulRequests: true,
  windowMs: env.rateLimit.windowMs,
  limit: env.rateLimit.authMaxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientIpKey,
  validate: {
    trustProxy: true,
    xForwardedForHeader: false,
  },
  message: {
    error: {
      code: 'AUTH_RATE_LIMIT_EXCEEDED',
      message: 'Too many authentication attempts. Please wait and try again.',
    },
  },
});
