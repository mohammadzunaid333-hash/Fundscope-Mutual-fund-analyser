import assert from 'node:assert/strict';
import http from 'node:http';
import type { DecodedIdToken } from 'firebase-admin/auth';

process.env.FUNDSCOPE_NO_LISTEN = 'true';

const { app } = await import('../server.ts');
const { setTokenVerifierForTests } = await import('../server/auth.ts');
const { getDb } = await import('../server/database.ts');
const { mapFirebaseAuthError } = await import('../src/services/firebase.ts');

async function runTests() {
  const db = getDb();

  // Configure deterministic token verifier stub for offline HTTP integration testing
  setTokenVerifierForTests(async (idToken: string): Promise<DecodedIdToken> => {
    const nowSec = Math.floor(Date.now() / 1000);
    const base = {
      aud: 'innate-timer-4wpgt',
      auth_time: nowSec - 60,
      exp: nowSec + 3600,
      iat: nowSec - 60,
      iss: 'https://securetoken.google.com/innate-timer-4wpgt',
    };

    if (idToken === 'valid-google-token') {
      return {
        ...base,
        uid: 'test_auth_uid_google_1',
        sub: 'test_auth_uid_google_1',
        email: 'investor.google@fundscope.in',
        email_verified: true,
        name: 'Aarav Sharma',
        picture: 'https://lh3.googleusercontent.com/a/default-avatar',
        firebase: {
          identities: { 'google.com': ['1001'] },
          sign_in_provider: 'google.com',
        },
      };
    }

    if (idToken === 'unverified-email-token') {
      return {
        ...base,
        uid: 'test_auth_uid_unverified_2',
        sub: 'test_auth_uid_unverified_2',
        email: 'pending.user@fundscope.in',
        email_verified: false,
        name: 'Pending Investor',
        firebase: {
          identities: { email: ['pending.user@fundscope.in'] },
          sign_in_provider: 'password',
        },
      };
    }

    if (idToken === 'verified-email-token') {
      return {
        ...base,
        uid: 'test_auth_uid_verified_3',
        sub: 'test_auth_uid_verified_3',
        email: 'verified.user@fundscope.in',
        email_verified: true,
        name: 'Priya Nair',
        firebase: {
          identities: { email: ['verified.user@fundscope.in'] },
          sign_in_provider: 'password',
        },
      };
    }

    if (idToken === 'expired-token') {
      const err: any = new Error('Firebase ID token has expired.');
      err.code = 'auth/id-token-expired';
      throw err;
    }

    const invalidErr: any = new Error('Firebase ID token has invalid signature.');
    invalidErr.code = 'auth/argument-error';
    throw invalidErr;
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral test server port.');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Public config & health routes work without auth
    const configRes = await fetch(`${baseUrl}/api/auth/config-status`);
    assert.equal(configRes.status, 200);
    const configJson = await configRes.json();
    assert.equal(configJson.configured, true);
    assert.equal(configJson.provider, 'firebase');
    assert.ok(typeof configJson.projectId === 'string' && configJson.projectId.length > 0);

    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);

    // 2. Unauthenticated requests to protected routes return 401 AUTH_REQUIRED
    for (const [method, endpoint] of [
      ['GET', '/api/dashboard/overview'],
      ['GET', '/api/schemes'],
      ['POST', '/api/etl/run'],
      ['GET', '/api/auth/me'],
      ['PATCH', '/api/auth/profile'],
    ] as const) {
      const res = await fetch(`${baseUrl}${endpoint}`, { method });
      assert.equal(res.status, 401, `${method} ${endpoint} should require auth`);
      const body = await res.json();
      assert.equal(body.code, 'AUTH_REQUIRED');
    }

    // 3. Expired token returns 401 TOKEN_EXPIRED
    const expiredRes = await fetch(`${baseUrl}/api/dashboard/overview`, {
      headers: { Authorization: 'Bearer expired-token' },
    });
    assert.equal(expiredRes.status, 401);
    assert.equal((await expiredRes.json()).code, 'TOKEN_EXPIRED');

    // 4. Invalid / tampered token returns 401 INVALID_TOKEN
    const invalidRes = await fetch(`${baseUrl}/api/schemes`, {
      headers: { Authorization: 'Bearer tampered-garbage-jwt' },
    });
    assert.equal(invalidRes.status, 401);
    assert.equal((await invalidRes.json()).code, 'INVALID_TOKEN');

    // 5. Unverified email/password user: allowed on /verify and /me, blocked with 403 on protected analytics/profile updates
    const unverifiedVerifyRes = await fetch(`${baseUrl}/api/auth/verify`, {
      method: 'POST',
      headers: { Authorization: 'Bearer unverified-email-token' },
    });
    assert.equal(unverifiedVerifyRes.status, 200);
    const unverifiedVerifyBody = await unverifiedVerifyRes.json();
    assert.equal(unverifiedVerifyBody.emailVerified, false);

    const unverifiedMeRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer unverified-email-token' },
    });
    assert.equal(unverifiedMeRes.status, 200);
    assert.equal((await unverifiedMeRes.json()).emailVerified, false);

    const unverifiedDashboardRes = await fetch(`${baseUrl}/api/dashboard/overview`, {
      headers: { Authorization: 'Bearer unverified-email-token' },
    });
    assert.equal(unverifiedDashboardRes.status, 403);
    assert.equal((await unverifiedDashboardRes.json()).code, 'EMAIL_NOT_VERIFIED');

    const unverifiedPatchRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer unverified-email-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ full_name: 'Hacker Name' }),
    });
    assert.equal(unverifiedPatchRes.status, 403);

    // 6. Google OAuth user upserts SQLite users row and accesses protected analytics
    const googleVerifyRes = await fetch(`${baseUrl}/api/auth/verify`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-google-token' },
    });
    assert.equal(googleVerifyRes.status, 200);
    const googleVerifyBody = await googleVerifyRes.json();
    assert.equal(googleVerifyBody.authenticated, true);
    assert.equal(googleVerifyBody.emailVerified, true);
    assert.equal(googleVerifyBody.user.email, 'investor.google@fundscope.in');
    assert.equal(googleVerifyBody.user.auth_provider, 'google.com');
    assert.equal(
      googleVerifyBody.user.profile_image,
      'https://lh3.googleusercontent.com/a/default-avatar'
    );

    const googleOverviewRes = await fetch(`${baseUrl}/api/dashboard/overview`, {
      headers: { Authorization: 'Bearer valid-google-token' },
    });
    assert.equal(googleOverviewRes.status, 200);

    // 7. Verified email user can fetch /me and update profile with strict validation
    const verifiedVerifyRes = await fetch(`${baseUrl}/api/auth/verify`, {
      method: 'POST',
      headers: { Authorization: 'Bearer verified-email-token' },
    });
    assert.equal(verifiedVerifyRes.status, 200);

    const updateOkRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer verified-email-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        full_name: 'Priya Menon',
        preferred_category: 'Equity',
        risk_profile: 'Aggressive',
      }),
    });
    assert.equal(updateOkRes.status, 200);
    const updateOkBody = await updateOkRes.json();
    assert.equal(updateOkBody.user.full_name, 'Priya Menon');
    assert.equal(updateOkBody.user.preferred_category, 'Equity');
    assert.equal(updateOkBody.user.risk_profile, 'Aggressive');

    // Reject unsafe profile_image URLs (javascript:, http://) and short names
    const unsafeImgRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer verified-email-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        profile_image: 'javascript:alert(1)',
      }),
    });
    assert.equal(unsafeImgRes.status, 400);

    const httpImgRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer verified-email-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        profile_image: 'http://insecure.example.com/avatar.png',
      }),
    });
    assert.equal(httpImgRes.status, 400);

    const shortNameRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer verified-email-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ full_name: 'A' }),
    });
    assert.equal(shortNameRes.status, 400);

    // 8. Logout endpoint
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-google-token' },
    });
    assert.equal(logoutRes.status, 200);
    assert.equal((await logoutRes.json()).status, 'logged_out');

    // 9. Client-side Firebase auth error mapping checks
    assert.match(mapFirebaseAuthError({ code: 'auth/invalid-email' }), /valid email/i);
    assert.match(mapFirebaseAuthError({ code: 'auth/wrong-password' }), /incorrect email or password/i);
    assert.match(mapFirebaseAuthError({ code: 'auth/user-not-found' }), /no fundscope account/i);
    assert.match(mapFirebaseAuthError({ code: 'auth/network-request-failed' }), /network error/i);
    assert.match(mapFirebaseAuthError({ code: 'auth/operation-not-allowed' }), /firebase console/i);

    console.log('All FundScope Authentication & Security tests passed!');
  } finally {
    setTokenVerifierForTests(null);
    db.prepare("DELETE FROM users WHERE firebase_uid LIKE 'test_auth_uid_%'").run();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runTests().catch((err) => {
  console.error('Authentication test failure:', err);
  process.exit(1);
});
