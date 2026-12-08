import fs from 'fs';
import path from 'path';
import { Request, Response, NextFunction } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { DecodedIdToken, getAuth } from 'firebase-admin/auth';
import { getDb } from './database.ts';

export interface UserProfileRecord {
  id: number;
  firebase_uid: string;
  full_name: string;
  email: string;
  profile_image: string | null;
  auth_provider: string;
  email_verified: number;
  preferred_category: string;
  risk_profile: string;
  created_at: string;
  updated_at: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: {
    uid: string;
    email: string;
    emailVerified: boolean;
    name: string;
    picture: string | null;
    provider: string;
    profile: UserProfileRecord;
  };
}

let cachedProjectId: string | null | undefined;

export function getFirebaseProjectId(): string | null {
  if (cachedProjectId !== undefined) return cachedProjectId;

  const envId = process.env.FIREBASE_PROJECT_ID?.trim();
  if (envId) {
    cachedProjectId = envId;
    return cachedProjectId;
  }

  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      const id = typeof parsed?.projectId === 'string' ? parsed.projectId.trim() : '';
      if (id && id !== 'remixed-project-id') {
        cachedProjectId = id;
        return id;
      }
    } catch {
      // ignore invalid json
    }
  }

  cachedProjectId = null;
  return null;
}

function getFirebaseAdminAuth() {
  const projectId = getFirebaseProjectId();
  if (!projectId) {
    throw new Error('Firebase projectId is not configured on the server.');
  }
  const app = getApps().length ? getApp() : initializeApp({ projectId });
  return getAuth(app);
}

export type TokenVerifier = (idToken: string) => Promise<DecodedIdToken>;

let customVerifierForTests: TokenVerifier | null = null;

export function setTokenVerifierForTests(verifier: TokenVerifier | null): void {
  customVerifierForTests = verifier;
}

export async function verifyFirebaseToken(idToken: string): Promise<DecodedIdToken> {
  if (customVerifierForTests) {
    return customVerifierForTests(idToken);
  }
  const adminAuth = getFirebaseAdminAuth();
  // Calling verifyIdToken(token) without checkRevoked=true requires no IAM permissions
  return adminAuth.verifyIdToken(idToken);
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match ? match[1].trim() : null;
}

export function upsertUserFromToken(decoded: DecodedIdToken): UserProfileRecord {
  const db = getDb();
  const uid = decoded.uid;
  const email = (decoded.email || '').trim().toLowerCase();
  const provider = decoded.firebase?.sign_in_provider || 'password';
  const emailVerified = decoded.email_verified ? 1 : 0;
  const fallbackName = email ? email.split('@')[0] : 'FundScope Investor';
  const fullName = (typeof decoded.name === 'string' && decoded.name.trim()) ? decoded.name.trim().slice(0, 120) : fallbackName;
  const picture =
    typeof decoded.picture === 'string' && decoded.picture.startsWith('https://')
      ? decoded.picture
      : null;

  db.prepare(
    `INSERT INTO users (firebase_uid, full_name, email, profile_image, auth_provider, email_verified)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(firebase_uid) DO UPDATE SET
       email = CASE WHEN excluded.email != '' THEN excluded.email ELSE users.email END,
       profile_image = COALESCE(users.profile_image, excluded.profile_image),
       auth_provider = excluded.auth_provider,
       email_verified = MAX(users.email_verified, excluded.email_verified),
       full_name = CASE WHEN users.full_name = '' THEN excluded.full_name ELSE users.full_name END,
       updated_at = datetime('now')`
  ).run(uid, fullName, email, picture, provider, emailVerified);

  const row = db
    .prepare('SELECT * FROM users WHERE firebase_uid = ?')
    .get(uid) as UserProfileRecord;
  return row;
}

export function updateUserProfile(
  firebaseUid: string,
  updates: {
    full_name?: string;
    preferred_category?: string;
    risk_profile?: string;
    profile_image?: string | null;
  }
): UserProfileRecord {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM users WHERE firebase_uid = ?')
    .get(firebaseUid) as UserProfileRecord | undefined;

  if (!existing) {
    throw Object.assign(new Error('User profile not found.'), { statusCode: 404 });
  }

  const nextName =
    updates.full_name !== undefined ? updates.full_name.trim().slice(0, 120) : existing.full_name;
  if (!nextName || nextName.length < 2) {
    throw Object.assign(new Error('Full name must be at least 2 characters.'), { statusCode: 400 });
  }

  const allowedCats = ['All', 'Equity', 'Debt', 'Hybrid', 'Index'];
  const nextCat = updates.preferred_category ?? existing.preferred_category;
  if (!allowedCats.includes(nextCat)) {
    throw Object.assign(new Error('Invalid preferred category.'), { statusCode: 400 });
  }

  const allowedRisks = ['Conservative', 'Moderate', 'Aggressive'];
  const nextRisk = updates.risk_profile ?? existing.risk_profile;
  if (!allowedRisks.includes(nextRisk)) {
    throw Object.assign(new Error('Invalid risk profile.'), { statusCode: 400 });
  }

  let nextImg = existing.profile_image;
  if (updates.profile_image !== undefined) {
    if (updates.profile_image === null || updates.profile_image === '') {
      nextImg = null;
    } else if (
      typeof updates.profile_image === 'string' &&
      updates.profile_image.startsWith('https://') &&
      updates.profile_image.length <= 512
    ) {
      nextImg = updates.profile_image;
    } else {
      throw Object.assign(new Error('Profile image URL must use https://.'), { statusCode: 400 });
    }
  }

  db.prepare(
    `UPDATE users
     SET full_name = ?, preferred_category = ?, risk_profile = ?, profile_image = ?, updated_at = datetime('now')
     WHERE firebase_uid = ?`
  ).run(nextName, nextCat, nextRisk, nextImg, firebaseUid);

  return db
    .prepare('SELECT * FROM users WHERE firebase_uid = ?')
    .get(firebaseUid) as UserProfileRecord;
}

export function createAuthMiddleware(options: { allowUnverifiedEmail?: boolean } = {}) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({
        error: 'Authentication required. Missing Bearer token.',
        code: 'AUTH_REQUIRED',
      });
    }

    try {
      const decoded = await verifyFirebaseToken(token);
      const provider = decoded.firebase?.sign_in_provider || 'password';
      const emailVerified = Boolean(decoded.email_verified) || provider === 'google.com';

      if (!options.allowUnverifiedEmail && !emailVerified) {
        return res.status(403).json({
          error: 'Please verify your email address before accessing analytics data.',
          code: 'EMAIL_NOT_VERIFIED',
        });
      }

      const profile = upsertUserFromToken(decoded);
      req.authUser = {
        uid: decoded.uid,
        email: decoded.email || profile.email,
        emailVerified,
        name: profile.full_name,
        picture: profile.profile_image,
        provider,
        profile,
      };
      next();
    } catch (err: any) {
      const code = err?.code === 'auth/id-token-expired' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN';
      return res.status(401).json({
        error:
          code === 'TOKEN_EXPIRED'
            ? 'Your session has expired. Please sign in again.'
            : 'Invalid or tampered authentication token.',
        code,
      });
    }
  };
}
