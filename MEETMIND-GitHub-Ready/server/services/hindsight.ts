import crypto from 'node:crypto';
import { getEnvConfig, verificationState } from '../config.ts';
import type { MemoryItem, WorkspaceScope } from '../../src/shared/types.ts';
import { ServiceError } from './groq.ts';

const BANK_ID_MAX_BYTES = 192;
const SAFE_PREFIX_RE = /[^a-zA-Z0-9_-]/g;

/**
 * Derives a deterministic, URL-safe, collision-resistant Hindsight bank ID
 * scoped strictly to a single verified Firebase user AND workspace ('live' vs 'sample').
 *
 * Official Hindsight bank_id limits: max 192 UTF-8 bytes, no '/' or control chars.
 * Hashing the UID prevents exposing raw auth identifiers to a third-party service
 * and keeps live customer memory physically separated from sample workspace memory.
 */
export function deriveBankId(uid: string, workspace: WorkspaceScope, prefix = 'meetmind'): string {
  if (!uid || typeof uid !== 'string' || !uid.trim()) {
    throw new Error('Cannot derive memory bank ID without a verified user ID.');
  }
  const cleanPrefix = (prefix || 'meetmind').replace(SAFE_PREFIX_RE, '-').slice(0, 48).replace(/^-+|-+$/g, '') || 'meetmind';
  const scopeTag = workspace === 'sample' ? 's' : 'u';
  const uidHash = crypto.createHash('sha256').update(uid).digest('hex').slice(0, 32);
  const bankId = `${cleanPrefix}-${scopeTag}-${uidHash}`;

  if (Buffer.byteLength(bankId, 'utf8') > BANK_ID_MAX_BYTES || bankId.includes('/')) {
    throw new Error('Derived Hindsight bank ID violates API compatibility constraints.');
  }
  return bankId;
}

export function sanitizeDocumentId(rawId: string): string {
  const cleaned = rawId.trim().replace(/[^a-zA-Z0-9_.:-]/g, '-').slice(0, 160);
  if (!cleaned) throw new Error('Invalid document ID.');
  return cleaned;
}

export function workspaceTag(workspace: WorkspaceScope): string {
  return workspace === 'sample' ? 'workspace:sample' : 'workspace:live';
}

function normalizeMemoryText(m: unknown): MemoryItem {
  if (typeof m === 'string') return { text: m };
  if (m && typeof m === 'object') {
    const obj = m as Record<string, unknown>;
    const text =
      typeof obj.text === 'string'
        ? obj.text
        : typeof obj.content === 'string'
          ? obj.content
          : JSON.stringify(obj);
    return {
      id: typeof obj.id === 'string' ? obj.id : undefined,
      text,
      type: typeof obj.type === 'string' ? obj.type : undefined,
      documentId: typeof obj.document_id === 'string' ? obj.document_id : undefined,
      tags: Array.isArray(obj.tags) ? obj.tags.filter((t): t is string => typeof t === 'string') : undefined,
      createdAt:
        typeof obj.created_at === 'string'
          ? obj.created_at
          : typeof obj.mentioned_at === 'string'
            ? obj.mentioned_at
            : undefined,
    };
  }
  return { text: String(m) };
}

export interface HindsightClientOptions {
  apiKey?: string;
  baseUrl?: string;
  bankPrefix?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Verified Hindsight Cloud REST client matching official documentation:
 * - Default base URL: https://api.hindsight.ai
 * - Auth header: Authorization: Bearer <HINDSIGHT_API_KEY>
 * - Retain: POST /v1/default/banks/{bank_id}/memories  ({ items: [{ content, context?, document_id?, tags? }], async: false })
 * - Recall: POST /v1/default/banks/{bank_id}/memories/recall ({ query, tags?, tags_match? })
 * - List memories: GET /v1/default/banks/{bank_id}/memories/list
 * - List documents: GET /v1/default/banks/{bank_id}/documents
 * - Delete document (cascade deletes derived memories): DELETE /v1/default/banks/{bank_id}/documents/{document_id}
 * - Clear bank memories: DELETE /v1/default/banks/{bank_id}/memories
 */
export function createHindsightClient(options: HindsightClientOptions = {}) {
  const fetchFn = options.fetchImpl || fetch;
  const timeoutMs = options.timeoutMs ?? 20_000;

  function resolveConfig() {
    const env = getEnvConfig();
    return {
      apiKey: options.apiKey ?? env.hindsightApiKey,
      baseUrl: (options.baseUrl ?? env.hindsightBaseUrl).replace(/\/+$/, ''),
      bankPrefix: options.bankPrefix ?? env.hindsightBankPrefix,
    };
  }

  async function request<T = unknown>(
    uid: string,
    workspace: WorkspaceScope,
    method: 'GET' | 'POST' | 'DELETE' | 'PATCH',
    subPath: string,
    body?: unknown
  ): Promise<T> {
    const cfg = resolveConfig();
    if (!cfg.apiKey) {
      throw new ServiceError(
        'HINDSIGHT_API_KEY is not configured in server secrets. Add it in Google AI Studio Secrets to enable persistent memory.',
        503,
        'HINDSIGHT_NOT_CONFIGURED'
      );
    }

    const bankId = deriveBankId(uid, workspace, cfg.bankPrefix);
    const url = `${cfg.baseUrl}/v1/default/banks/${encodeURIComponent(bankId)}${subPath}`;
    verificationState.hindsightLastCheckedAt = new Date().toISOString();

    let res: Response;
    try {
      res = await fetchFn(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'TimeoutError'
          ? `Hindsight request timed out after ${Math.round(timeoutMs / 1000)}s.`
          : `Could not reach Hindsight Cloud: ${err instanceof Error ? err.message : 'network error'}`;
      verificationState.hindsightLastError = msg;
      throw new ServiceError(msg, 504, 'HINDSIGHT_UNREACHABLE');
    }

    const rawText = await res.text();
    let data: unknown = null;
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = rawText;
      }
    }

    if (!res.ok) {
      const snippet = typeof data === 'string' ? data.slice(0, 240) : JSON.stringify(data).slice(0, 240);
      if (res.status === 404) {
        const msg = `Hindsight bank "${bankId}" was not found (404). Retain a meeting or manual memory note to initialize this bank (derived from HINDSIGHT_BANK_ID="${cfg.bankPrefix}").`;
        verificationState.hindsightLastError = msg;
        verificationState.hindsightBankExists = false;
        verificationState.hindsightDerivedBankId = bankId;
        throw new ServiceError(msg, 404, 'HINDSIGHT_BANK_NOT_FOUND');
      }
      const msg = `Hindsight error ${res.status}: ${snippet || 'request failed'}`;
      verificationState.hindsightLastError = msg;
      throw new ServiceError(msg, res.status === 429 ? 429 : 502, 'HINDSIGHT_UPSTREAM_ERROR');
    }

    verificationState.hindsightLastVerifiedAt = new Date().toISOString();
    verificationState.hindsightLastError = undefined;
    verificationState.hindsightBankExists = true;
    verificationState.hindsightDerivedBankId = bankId;
    return data as T;
  }

  async function listBanksRaw(): Promise<Array<{ id?: string; bank_id?: string }>> {
    const cfg = resolveConfig();
    if (!cfg.apiKey) {
      throw new ServiceError(
        'HINDSIGHT_API_KEY is not configured in server secrets. Add it in Google AI Studio Secrets to enable persistent memory.',
        503,
        'HINDSIGHT_NOT_CONFIGURED'
      );
    }

    const url = `${cfg.baseUrl}/v1/default/banks`;
    verificationState.hindsightLastCheckedAt = new Date().toISOString();

    let res: Response;
    try {
      res = await fetchFn(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'TimeoutError'
          ? `Hindsight request timed out after ${Math.round(timeoutMs / 1000)}s.`
          : `Could not reach Hindsight Cloud: ${err instanceof Error ? err.message : 'network error'}`;
      verificationState.hindsightLastError = msg;
      throw new ServiceError(msg, 504, 'HINDSIGHT_UNREACHABLE');
    }

    const rawText = await res.text();
    let data: unknown = null;
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = rawText;
      }
    }

    if (!res.ok) {
      const snippet = typeof data === 'string' ? data.slice(0, 240) : JSON.stringify(data).slice(0, 240);
      const msg = `Hindsight error ${res.status}: ${snippet || 'request failed'}`;
      verificationState.hindsightLastError = msg;
      throw new ServiceError(msg, res.status === 404 ? 404 : res.status === 429 ? 429 : 502, 'HINDSIGHT_UPSTREAM_ERROR');
    }

    const rec = data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
    const list = Array.isArray(data)
      ? data
      : Array.isArray(rec?.banks)
        ? rec.banks
        : Array.isArray(rec?.items)
          ? rec.items
          : [];
    return list.filter((b): b is { id?: string; bank_id?: string } => Boolean(b && typeof b === 'object'));
  }

  async function retain(params: {
    uid: string;
    workspace: WorkspaceScope;
    content: string;
    context?: string;
    documentId?: string;
    tags?: string[];
  }) {
    const tagSet = Array.from(new Set([workspaceTag(params.workspace), ...(params.tags || [])]));
    const item: Record<string, unknown> = {
      content: params.content,
      tags: tagSet,
    };
    if (params.context) item.context = params.context;
    if (params.documentId) item.document_id = sanitizeDocumentId(params.documentId);

    return request(params.uid, params.workspace, 'POST', '/memories', {
      items: [item],
      async: false,
    });
  }

  async function recall(params: {
    uid: string;
    workspace: WorkspaceScope;
    query: string;
    tags?: string[];
  }): Promise<MemoryItem[]> {
    const tagSet = Array.from(new Set([workspaceTag(params.workspace), ...(params.tags || [])]));
    const data = await request<unknown>(params.uid, params.workspace, 'POST', '/memories/recall', {
      query: params.query,
      tags: tagSet,
      tags_match: 'all_strict',
    });

    const record = data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
    const rawList = Array.isArray(data)
      ? data
      : Array.isArray(record?.results)
        ? record.results
        : Array.isArray(record?.memories)
          ? record.memories
          : Array.isArray(record?.items)
            ? record.items
            : [];

    return rawList.map(normalizeMemoryText);
  }

  async function listMemories(params: {
    uid: string;
    workspace: WorkspaceScope;
    q?: string;
    type?: 'world' | 'experience' | 'observation';
    limit?: number;
  }): Promise<{ items: MemoryItem[]; raw: unknown }> {
    const qs = new URLSearchParams();
    qs.set('limit', String(Math.min(Math.max(params.limit ?? 50, 1), 200)));
    if (params.q) qs.set('q', params.q);
    if (params.type) qs.set('type', params.type);

    const data = await request<unknown>(params.uid, params.workspace, 'GET', `/memories/list?${qs.toString()}`);
    const record = data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
    const rawList = Array.isArray(data)
      ? data
      : Array.isArray(record?.results)
        ? record.results
        : Array.isArray(record?.items)
          ? record.items
          : Array.isArray(record?.memories)
            ? record.memories
            : [];
    return { items: rawList.map(normalizeMemoryText), raw: data };
  }

  async function listDocuments(uid: string, workspace: WorkspaceScope) {
    return request<unknown>(uid, workspace, 'GET', '/documents');
  }

  async function deleteDocument(uid: string, workspace: WorkspaceScope, documentId: string) {
    const safeDocId = sanitizeDocumentId(documentId);
    return request<unknown>(uid, workspace, 'DELETE', `/documents/${encodeURIComponent(safeDocId)}`);
  }

  async function clearWorkspaceMemories(uid: string, workspace: WorkspaceScope) {
    return request<unknown>(uid, workspace, 'DELETE', '/memories');
  }

  async function ping(uid: string, workspace: WorkspaceScope = 'live') {
    const cfg = resolveConfig();
    const bankId = deriveBankId(uid, workspace, cfg.bankPrefix);
    verificationState.hindsightDerivedBankId = bankId;

    try {
      await listMemories({ uid, workspace, limit: 1 });
      verificationState.hindsightBankExists = true;
      return {
        ok: true,
        bankExists: true,
        bankPrefix: cfg.bankPrefix,
        bankId,
        configuredBankFound: true,
        checkedAt: new Date().toISOString(),
        message: `Connected to Hindsight Cloud and verified user bank "${bankId}".`,
      };
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'HINDSIGHT_BANK_NOT_FOUND') {
        // Confirm real API connectivity & auth by checking GET /v1/default/banks (read-only).
        const banks = await listBanksRaw();
        const bankIds = banks.map((b) => (typeof b.bank_id === 'string' ? b.bank_id : typeof b.id === 'string' ? b.id : '')).filter(Boolean);
        const configuredFound = bankIds.includes(cfg.bankPrefix);
        verificationState.hindsightLastVerifiedAt = new Date().toISOString();
        verificationState.hindsightLastError = undefined;
        verificationState.hindsightBankExists = false;
        verificationState.hindsightConfiguredBankFound = configuredFound;
        return {
          ok: true,
          bankExists: false,
          bankPrefix: cfg.bankPrefix,
          bankId,
          configuredBankFound: configuredFound,
          checkedAt: new Date().toISOString(),
          message:
            `Connected to Hindsight Cloud, but isolated user bank "${bankId}" does not exist yet (404). ` +
            `Retain a meeting or manual memory note to initialize it.` +
            (configuredFound ? ` Base bank "${cfg.bankPrefix}" exists on this account.` : ''),
        };
      }
      throw err;
    }
  }

  return {
    deriveBankId: (uid: string, workspace: WorkspaceScope) => deriveBankId(uid, workspace, resolveConfig().bankPrefix),
    retain,
    recall,
    listMemories,
    listDocuments,
    deleteDocument,
    clearWorkspaceMemories,
    ping,
  };
}

export type HindsightClient = ReturnType<typeof createHindsightClient>;
