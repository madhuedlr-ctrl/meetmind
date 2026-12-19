import type { Request, Response, NextFunction } from 'express';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { ID_PATTERN } from '../src/shared/types.ts';

export interface VerifiedAuthContext {
  uid: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
}

export type TokenVerifier = (token: string) => Promise<VerifiedAuthContext>;

declare global {
  namespace Express {
    interface Request {
      auth?: VerifiedAuthContext;
    }
  }
}

const GOOGLE_SECURETOKEN_JWKS_URL = new URL(
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
);

/**
 * Creates a cryptographically strict Firebase ID token verifier using
 * Google's published Secure Token JWKS keys.
 *
 * Requires NO service account key, NO IAM role, and NO ADC — works identically
 * on Starter Tier and user-owned Firebase projects.
 */
export function createFirebaseTokenVerifier(
  projectId: string,
  jwksOverride?: JWTVerifyGetKey
): TokenVerifier {
  if (!projectId) {
    throw new Error('Firebase projectId is required to initialize ID token verification.');
  }
  const jwks = jwksOverride || createRemoteJWKSet(GOOGLE_SECURETOKEN_JWKS_URL);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;

  return async (token: string): Promise<VerifiedAuthContext> => {
    if (!token || typeof token !== 'string' || token.length > 8192) {
      throw new Error('Malformed bearer token.');
    }

    const { payload } = await jwtVerify(token, jwks, {
      algorithms: ['RS256'],
      issuer: expectedIssuer,
      audience: projectId,
      clockTolerance: 30,
    });

    const uid = payload.sub;
    if (typeof uid !== 'string' || !ID_PATTERN.test(uid)) {
      throw new Error('Token subject (UID) is missing or invalid.');
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const authTime = payload.auth_time;
    if (typeof authTime !== 'number' || authTime > nowSec + 60) {
      throw new Error('Token auth_time claim is invalid.');
    }

    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) {
      throw new Error('Token iat claim is invalid.');
    }

    return {
      uid,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      emailVerified: payload.email_verified === true,
      name: typeof payload.name === 'string' ? payload.name : undefined,
    };
  };
}

export function extractBearerToken(header?: string): string | null {
  if (!header || typeof header !== 'string') return null;
  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') return null;
  return parts[1] || null;
}

export function createAuthMiddleware(verifier: TokenVerifier) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({
        code: 'UNAUTHENTICATED',
        error: 'Authentication required. Provide a valid Firebase ID token in Authorization: Bearer <token>.',
      });
      return;
    }

    try {
      const verified = await verifier(token);
      if (!verified.emailVerified) {
        res.status(403).json({
          code: 'EMAIL_NOT_VERIFIED',
          error: 'Please verify your email address before accessing MEETMIND API routes.',
        });
        return;
      }
      // Always derive identity exclusively from the verified token — never trust body/query/header UIDs.
      req.auth = verified;
      next();
    } catch {
      res.status(401).json({
        code: 'INVALID_TOKEN',
        error: 'Session token could not be verified. Please sign in again.',
      });
    }
  };
}
