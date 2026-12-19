import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair, exportJWK, SignJWT, createLocalJWKSet } from 'jose';
import { createFirebaseTokenVerifier, createAuthMiddleware, extractBearerToken } from '../server/auth.ts';
import type { Request, Response } from 'express';

const PROJECT_ID = 'test-meetmind-project';

async function makeKeyFixture() {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const pubJwk = await exportJWK(publicKey);
  pubJwk.kid = 'test-key-1';
  pubJwk.alg = 'RS256';
  pubJwk.use = 'sig';
  const jwks = createLocalJWKSet({ keys: [pubJwk] });
  const verifier = createFirebaseTokenVerifier(PROJECT_ID, jwks);

  const signToken = (claims: Record<string, unknown>, opts: { iss?: string; aud?: string; exp?: number | string; key?: CryptoKey } = {}) => {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({
      auth_time: now - 10,
      email: 'alice@example.com',
      email_verified: true,
      ...claims,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key-1' })
      .setIssuer(opts.iss ?? `https://securetoken.google.com/${PROJECT_ID}`)
      .setAudience(opts.aud ?? PROJECT_ID)
      .setIssuedAt(now - 5)
      .setExpirationTime(opts.exp ?? now + 3600)
      .sign((opts.key ?? privateKey) as CryptoKey);
  };

  return { verifier, signToken, privateKey };
}

function mockRes() {
  let statusCode = 200;
  let body: unknown = null;
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      body = payload;
      return res;
    },
  } as unknown as Response;
  return { res, getStatus: () => statusCode, getBody: () => body };
}

describe('Firebase ID Token Verification & Auth Middleware', () => {
  it('extracts bearer tokens cleanly', () => {
    assert.equal(extractBearerToken('Bearer abc.def.ghi'), 'abc.def.ghi');
    assert.equal(extractBearerToken('bearer xyz'), 'xyz');
    assert.equal(extractBearerToken('Basic abc'), null);
    assert.equal(extractBearerToken(undefined), null);
  });

  it('verifies a valid RS256 Firebase ID token', async () => {
    const { verifier, signToken } = await makeKeyFixture();
    const token = await signToken({ sub: 'user_alice_123', name: 'Alice' });
    const ctx = await verifier(token);
    assert.equal(ctx.uid, 'user_alice_123');
    assert.equal(ctx.email, 'alice@example.com');
    assert.equal(ctx.emailVerified, true);
  });

  it('rejects expired tokens', async () => {
    const { verifier, signToken } = await makeKeyFixture();
    const now = Math.floor(Date.now() / 1000);
    const token = await signToken({ sub: 'user_alice_123' }, { exp: now - 300 });
    await assert.rejects(() => verifier(token));
  });

  it('rejects tokens with wrong audience or issuer', async () => {
    const { verifier, signToken } = await makeKeyFixture();
    const wrongAud = await signToken({ sub: 'user_alice_123' }, { aud: 'other-project' });
    await assert.rejects(() => verifier(wrongAud));
    const wrongIss = await signToken({ sub: 'user_alice_123' }, { iss: 'https://evil.example.com' });
    await assert.rejects(() => verifier(wrongIss));
  });

  it('rejects tokens signed by an untrusted private key', async () => {
    const { verifier, signToken } = await makeKeyFixture();
    const attacker = await generateKeyPair('RS256');
    const forged = await signToken({ sub: 'victim_uid' }, { key: attacker.privateKey as CryptoKey });
    await assert.rejects(() => verifier(forged));
  });

  it('rejects tokens with invalid UID characters', async () => {
    const { verifier, signToken } = await makeKeyFixture();
    const badUid = await signToken({ sub: '../admin/escape' });
    await assert.rejects(() => verifier(badUid));
  });

  it('middleware returns 401 when missing Authorization header', async () => {
    const { verifier } = await makeKeyFixture();
    const mw = createAuthMiddleware(verifier);
    const req = { headers: {} } as Request;
    const { res, getStatus } = mockRes();
    let called = false;
    await mw(req, res, () => {
      called = true;
    });
    assert.equal(called, false);
    assert.equal(getStatus(), 401);
  });

  it('middleware returns 403 for unverified email accounts', async () => {
    const { verifier, signToken } = await makeKeyFixture();
    const mw = createAuthMiddleware(verifier);
    const token = await signToken({ sub: 'user_unverified', email_verified: false });
    const req = { headers: { authorization: `Bearer ${token}` } } as Request;
    const { res, getStatus } = mockRes();
    let called = false;
    await mw(req, res, () => {
      called = true;
    });
    assert.equal(called, false);
    assert.equal(getStatus(), 403);
  });

  it('middleware ignores spoofed userId in body/query/headers', async () => {
    const { verifier, signToken } = await makeKeyFixture();
    const mw = createAuthMiddleware(verifier);
    const token = await signToken({ sub: 'real_user_A' });
    const req = {
      headers: { authorization: `Bearer ${token}`, 'x-user-id': 'spoofed_user_B' },
      body: { uid: 'spoofed_user_B', ownerId: 'spoofed_user_B' },
      query: { uid: 'spoofed_user_B' },
    } as unknown as Request;
    const { res } = mockRes();
    let called = false;
    await mw(req, res, () => {
      called = true;
    });
    assert.equal(called, true);
    assert.equal(req.auth?.uid, 'real_user_A');
  });
});
