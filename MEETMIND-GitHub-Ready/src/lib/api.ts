import { auth } from './firebase';
import type {
  CompareResponse,
  ExtractionResult,
  IntegrationsStatus,
  MemoryItem,
  WorkspaceScope,
} from '../shared/types';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function apiRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'DELETE'; body?: unknown } = {}
): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new ApiError('Please sign in to continue.', 401, 'UNAUTHENTICATED');
  }

  const token = await user.getIdToken();
  const res = await fetch(`/api${path}`, {
    method: options.method || (options.body !== undefined ? 'POST' : 'GET'),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!res.ok) {
    throw new ApiError(
      data.error || `Request failed (${res.status})`,
      res.status,
      data.code || 'API_ERROR'
    );
  }
  return data as T;
}

export const api = {
  getIntegrationsStatus: () => apiRequest<IntegrationsStatus>('/integrations/status'),
  verifyGroq: () => apiRequest<{ verified: boolean; model: string; checkedAt: string }>('/integrations/verify/groq', { method: 'POST', body: {} }),
  verifyHindsight: () =>
    apiRequest<{
      verified: boolean;
      bankId: string;
      bankPrefix?: string;
      bankExists?: boolean;
      configuredBankFound?: boolean;
      message?: string;
      checkedAt: string;
    }>('/integrations/verify/hindsight', { method: 'POST', body: {} }),

  extractMeeting: (meetingId: string, transcript: string) =>
    apiRequest<ExtractionResult & { model: string }>(`/meetings/${encodeURIComponent(meetingId)}/extract`, {
      body: { transcript },
    }),

  retainMeeting: (
    meetingId: string,
    payload: {
      workspace: WorkspaceScope;
      title: string;
      client: string;
      date: string;
      summary: string;
      notes: string;
      decisions: string[];
      concerns: string[];
      commitments: string[];
    }
  ) =>
    apiRequest<{ retained: boolean; documentId: string }>(`/meetings/${encodeURIComponent(meetingId)}/retain`, {
      body: payload,
    }),

  deleteMeetingMemory: (meetingId: string, workspace: WorkspaceScope) =>
    apiRequest<{ deleted: boolean; documentId: string }>(
      `/meetings/${encodeURIComponent(meetingId)}/memory?workspace=${workspace}`,
      { method: 'DELETE' }
    ),

  recallMemory: (workspace: WorkspaceScope, query: string) =>
    apiRequest<{ results: string[]; items: MemoryItem[] }>('/memory/recall', {
      body: { workspace, query },
    }),

  retainManualMemory: (workspace: WorkspaceScope, content: string, context = 'manual') =>
    apiRequest<{ ok: boolean }>('/memory/retain', {
      body: { workspace, content, context },
    }),

  listMemories: (workspace: WorkspaceScope, opts?: { q?: string; type?: string; limit?: number }) => {
    const qs = new URLSearchParams({ workspace });
    if (opts?.q) qs.set('q', opts.q);
    if (opts?.type) qs.set('type', opts.type);
    if (opts?.limit) qs.set('limit', String(opts.limit));
    return apiRequest<{ items: MemoryItem[]; raw: unknown }>(`/memory/list?${qs.toString()}`);
  },

  listMemoryDocuments: (workspace: WorkspaceScope) =>
    apiRequest<unknown>(`/memory/documents?workspace=${workspace}`),

  deleteMemoryDocument: (workspace: WorkspaceScope, documentId: string) =>
    apiRequest<{ deleted: boolean }>(
      `/memory/documents/${encodeURIComponent(documentId)}?workspace=${workspace}`,
      { method: 'DELETE' }
    ),

  clearWorkspaceMemory: (workspace: WorkspaceScope) =>
    apiRequest<{ cleared: boolean; workspace: WorkspaceScope }>(
      `/memory/workspace?workspace=${workspace}`,
      { method: 'DELETE' }
    ),

  askAssistant: (payload: {
    workspace: WorkspaceScope;
    message: string;
    useMemory: boolean;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    workspaceContext?: string[];
  }) =>
    apiRequest<{
      answer: string;
      memories: string[];
      workspaceSources?: string[];
      memoryError: string | null;
      usedMemory: boolean;
      model: string;
    }>('/assistant', { body: payload }),

  compareAssistant: (workspace: WorkspaceScope, question: string, workspaceContext?: string[]) =>
    apiRequest<CompareResponse>('/assistant/compare', {
      body: { workspace, question, workspaceContext },
    }),

  generateBrief: (payload: {
    workspace: WorkspaceScope;
    useMemory: boolean;
    meeting: {
      id: string;
      title: string;
      client: string;
      date: string;
      time: string;
      participants: string[];
      agenda: string;
      notes: string;
    };
    openTasks: Array<{ title: string; due: string; owner: string; priority: string }>;
    workspaceContext?: string[];
  }) =>
    apiRequest<{
      brief: string;
      memories: string[];
      workspaceSources?: string[];
      memoryError: string;
      model: string;
    }>('/brief', { body: payload }),

  draftFollowup: (payload: {
    title: string;
    client: string;
    date: string;
    summary: string;
    decisions: string[];
    commitments: string[];
    tasks: string[];
  }) => apiRequest<{ draft: string; model: string }>('/followup', { body: payload }),
};
