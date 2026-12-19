export type WorkspaceScope = 'live' | 'sample';

export type MeetingStatus = 'upcoming' | 'completed' | 'cancelled';
export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskStatus = 'open' | 'in_progress' | 'done';

export const LIMITS = {
  DISPLAY_NAME_MAX: 120,
  EMAIL_MAX: 254,
  TITLE_MAX: 200,
  CLIENT_MAX: 160,
  TIME_MAX: 16,
  AGENDA_MAX: 5000,
  TRANSCRIPT_MAX: 120000,
  NOTES_MAX: 20000,
  SUMMARY_MAX: 8000,
  FOLLOWUP_MAX: 15000,
  PARTICIPANTS_MAX: 50,
  TOPICS_MAX: 40,
  DECISIONS_MAX: 60,
  CONCERNS_MAX: 60,
  COMMITMENTS_MAX: 60,
  TASK_TITLE_MAX: 300,
  TASK_DESC_MAX: 4000,
  TASK_OWNER_MAX: 120,
  BRIEF_CONTENT_MAX: 50000,
  MEMORIES_MAX: 40,
  MEMORY_ERR_MAX: 1000,
  CONVERSATION_TITLE_MAX: 160,
  MESSAGE_CONTENT_MAX: 30000,
  RECALL_QUERY_MAX: 500,
  ID_MAX: 128,
} as const;

export const ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface UserProfile {
  ownerId: string;
  displayName: string;
  email: string;
  memoryOn: boolean;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface WorkspaceMeta {
  ownerId: string;
  workspace?: WorkspaceScope;
  totalRecalls?: number;
  sampleSeeded?: boolean;
  activeWorkspace?: WorkspaceScope;
  defaultView?: 'overview' | 'meetings' | 'prep' | 'assistant';
  updatedAt: unknown;
}

export interface Meeting {
  id: string;
  ownerId: string;
  workspace: WorkspaceScope;
  title: string;
  client: string;
  date: string; // YYYY-MM-DD
  time: string;
  participants: string[];
  status: MeetingStatus;
  agenda: string;
  transcript: string;
  notes: string;
  summary: string;
  topics: string[];
  decisions: string[];
  concerns: string[];
  commitments: string[];
  followupDraft?: string;
  retained: boolean;
  hindsightDocId?: string;
  retainedAt?: unknown;
  committedAt?: unknown;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Task {
  id: string;
  ownerId: string;
  workspace: WorkspaceScope;
  meetingId?: string;
  title: string;
  description: string;
  owner: string;
  due: string; // YYYY-MM-DD or ''
  priority: TaskPriority;
  status: TaskStatus;
  done: boolean;
  ai: boolean;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Brief {
  id: string;
  ownerId: string;
  workspace: WorkspaceScope;
  meetingId: string;
  meetingTitle: string;
  content: string;
  memories: string[];
  memoryError: string;
  model?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Conversation {
  id: string;
  ownerId: string;
  workspace: WorkspaceScope;
  title: string;
  messageCount: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ChatMessage {
  id: string;
  ownerId: string;
  role: 'user' | 'assistant';
  content: string;
  memories: string[];
  memoryError: string;
  usedMemory: boolean;
  createdAt: unknown;
}

export interface RecallLog {
  id: string;
  ownerId: string;
  workspace: WorkspaceScope;
  query: string;
  count: number;
  createdAt: unknown;
}

export interface ExtractedActionItem {
  title: string;
  owner: string;
  due: string;
}

export interface ExtractionResult {
  summary: string;
  topics: string[];
  decisions: string[];
  concerns: string[];
  commitments: string[];
  actionItems: ExtractedActionItem[];
}

export interface ServiceStatus {
  configured: boolean;
  status: 'not_configured' | 'configured_unverified' | 'verified' | 'error';
  detail: string;
  lastCheckedAt?: string;
  lastVerifiedAt?: string;
}

export interface IntegrationsStatus {
  groq: ServiceStatus & { model: string };
  hindsight: ServiceStatus & {
    baseUrl: string;
    bankPrefix: string;
    isolationMode: string;
    bankExists?: boolean;
    derivedBankId?: string;
    configuredBankFound?: boolean;
  };
  auth: { provider: string; verificationMethod: string; projectId: string };
  calendar: { available: boolean; status: string };
  email: { available: boolean; status: string };
  slack: { available: boolean; status: string };
}

export interface MemoryItem {
  id?: string;
  text: string;
  type?: string;
  documentId?: string;
  tags?: string[];
  createdAt?: string;
}

export interface CompareResponse {
  off: { answer: string; memories: string[]; workspaceSources?: string[]; memoryError: string | null; usedMemory: false };
  on: { answer: string; memories: string[]; workspaceSources?: string[]; memoryError: string | null; usedMemory: true };
}

export type AppPage =
  | 'overview'
  | 'meetings'
  | 'prep'
  | 'memory'
  | 'tasks'
  | 'people'
  | 'assistant'
  | 'integrations'
  | 'analytics'
  | 'settings';
