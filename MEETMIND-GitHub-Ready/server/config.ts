import fs from 'node:fs';
import path from 'node:path';
import type { IntegrationsStatus } from '../src/shared/types.ts';

export interface FirebaseClientConfig {
  projectId: string;
  firestoreDatabaseId: string;
  authDomain?: string;
}

export interface RuntimeVerificationState {
  groqLastVerifiedAt?: string;
  groqLastError?: string;
  groqLastCheckedAt?: string;
  hindsightLastVerifiedAt?: string;
  hindsightLastError?: string;
  hindsightLastCheckedAt?: string;
  hindsightBankExists?: boolean;
  hindsightDerivedBankId?: string;
  hindsightConfiguredBankFound?: boolean;
}

export const verificationState: RuntimeVerificationState = {};

let cachedFirebaseConfig: FirebaseClientConfig | null = null;

export function getFirebaseConfig(): FirebaseClientConfig {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as Partial<FirebaseClientConfig>;
    if (raw.projectId && raw.projectId !== 'remixed-project-id') {
      cachedFirebaseConfig = {
        projectId: raw.projectId,
        firestoreDatabaseId: raw.firestoreDatabaseId || '(default)',
        authDomain: raw.authDomain,
      };
      return cachedFirebaseConfig;
    }
  }
  const envProject = process.env.FIREBASE_PROJECT_ID || '';
  cachedFirebaseConfig = {
    projectId: envProject,
    firestoreDatabaseId: process.env.FIRESTORE_DATABASE_ID || '(default)',
  };
  return cachedFirebaseConfig;
}

export function getEnvConfig() {
  const groqApiKey = (process.env.GROQ_API_KEY || '').trim();
  const groqModel = (process.env.GROQ_MODEL || '').trim() || 'openai/gpt-oss-120b';
  const hindsightApiKey = (process.env.HINDSIGHT_API_KEY || '').trim();
  const hindsightBaseUrl = ((process.env.HINDSIGHT_BASE_URL || '').trim() || 'https://api.hindsight.ai').replace(/\/+$/, '');
  const hindsightBankPrefix = (process.env.HINDSIGHT_BANK_ID || '').trim() || 'meetmind';
  return {
    groqApiKey,
    groqModel,
    hindsightApiKey,
    hindsightBaseUrl,
    hindsightBankPrefix,
    port: Number(process.env.PORT) || 3000,
  };
}

export function buildIntegrationsStatus(): IntegrationsStatus {
  const env = getEnvConfig();
  const fb = getFirebaseConfig();

  let groqStatus: IntegrationsStatus['groq']['status'] = 'not_configured';
  let groqDetail = 'GROQ_API_KEY is not configured in server secrets.';
  if (env.groqApiKey) {
    if (verificationState.groqLastError && (!verificationState.groqLastVerifiedAt || (verificationState.groqLastCheckedAt || '') >= verificationState.groqLastVerifiedAt)) {
      groqStatus = 'error';
      groqDetail = `Last live check failed: ${verificationState.groqLastError}`;
    } else if (verificationState.groqLastVerifiedAt) {
      groqStatus = 'verified';
      groqDetail = 'Verified by a live Groq API request in this server session.';
    } else {
      groqStatus = 'configured_unverified';
      groqDetail = 'Key present in server environment. Not yet verified with a live API call.';
    }
  }

  let hsStatus: IntegrationsStatus['hindsight']['status'] = 'not_configured';
  let hsDetail = 'HINDSIGHT_API_KEY is not configured in server secrets. The app uses persistent Firestore workspace records while cloud memory is offline.';
  if (env.hindsightApiKey) {
    if (verificationState.hindsightLastError && (!verificationState.hindsightLastVerifiedAt || (verificationState.hindsightLastCheckedAt || '') >= verificationState.hindsightLastVerifiedAt)) {
      hsStatus = 'error';
      hsDetail = `Last live check failed: ${verificationState.hindsightLastError}`;
    } else if (verificationState.hindsightLastVerifiedAt) {
      hsStatus = 'verified';
      hsDetail =
        verificationState.hindsightBankExists === false
          ? 'Hindsight Cloud credentials verified, but your user memory bank has not been initialized yet (404). Retain a meeting or note to create it.'
          : 'Verified by a live Hindsight Cloud API request in this server session.';
    } else {
      hsStatus = 'configured_unverified';
      hsDetail = 'Key present in server environment. Not yet verified with a live API call.';
    }
  }

  return {
    groq: {
      configured: Boolean(env.groqApiKey),
      status: groqStatus,
      detail: groqDetail,
      model: env.groqModel,
      lastCheckedAt: verificationState.groqLastCheckedAt,
      lastVerifiedAt: verificationState.groqLastVerifiedAt,
    },
    hindsight: {
      configured: Boolean(env.hindsightApiKey),
      status: hsStatus,
      detail: hsDetail,
      baseUrl: env.hindsightBaseUrl,
      bankPrefix: env.hindsightBankPrefix,
      isolationMode: 'per_user_hashed_bank_with_workspace_partition',
      bankExists: verificationState.hindsightBankExists,
      derivedBankId: verificationState.hindsightDerivedBankId,
      configuredBankFound: verificationState.hindsightConfiguredBankFound,
      lastCheckedAt: verificationState.hindsightLastCheckedAt,
      lastVerifiedAt: verificationState.hindsightLastVerifiedAt,
    },
    auth: {
      provider: 'Firebase Authentication',
      verificationMethod: 'RS256 JWKS verification against Google Secure Token public keys (no IAM required)',
      projectId: fb.projectId,
    },
    calendar: { available: false, status: 'Not implemented' },
    email: { available: false, status: 'Not implemented (drafting only)' },
    slack: { available: false, status: 'Not implemented' },
  };
}
