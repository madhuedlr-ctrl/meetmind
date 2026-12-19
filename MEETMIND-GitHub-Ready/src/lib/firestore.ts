import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { addDaysLocalISO, newId } from './dates';
import {
  buildMicrosoftSeedData,
  MICROSOFT_ID_PREFIX,
  MICROSOFT_SEED_VERSION,
} from './workspace-data';
import {
  LIMITS,
  type Brief,
  type ChatMessage,
  type Conversation,
  type ExtractionResult,
  type Meeting,
  type MeetingStatus,
  type RecallLog,
  type Task,
  type TaskPriority,
  type TaskStatus,
  type UserProfile,
  type WorkspaceMeta,
  type WorkspaceScope,
} from '../shared/types';

const clamp = (v: string, max: number) => v.slice(0, max);
const clampList = (arr: string[], maxItems: number, maxItemLen = 1000) =>
  arr
    .map((s) => s.trim().slice(0, maxItemLen))
    .filter(Boolean)
    .slice(0, maxItems);

const validDateOrEmpty = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '');

function userRef(uid: string) {
  return doc(db, 'users', uid);
}

function metaDocRef(uid: string) {
  return doc(db, 'users', uid, 'meta', 'workspace');
}

// --- User Profile & Workspace Meta ---
export async function getOrCreateUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<UserProfile> {
  const path = `users/${params.uid}`;
  try {
    const snap = await getDoc(userRef(params.uid));
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile: UserProfile = {
      ownerId: params.uid,
      displayName: clamp(params.displayName.trim() || params.email.split('@')[0] || 'User', LIMITS.DISPLAY_NAME_MAX),
      email: clamp(params.email.trim(), LIMITS.EMAIL_MAX),
      memoryOn: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(userRef(params.uid), profile);
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  patch: Partial<Pick<UserProfile, 'displayName' | 'memoryOn'>>
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.displayName !== undefined) {
      payload.displayName = clamp(patch.displayName.trim(), LIMITS.DISPLAY_NAME_MAX) || 'User';
    }
    if (patch.memoryOn !== undefined) payload.memoryOn = Boolean(patch.memoryOn);
    await updateDoc(userRef(uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function getWorkspaceMeta(uid: string): Promise<WorkspaceMeta | null> {
  const path = `users/${uid}/meta/workspace`;
  try {
    const snap = await getDoc(metaDocRef(uid));
    return snap.exists() ? (snap.data() as WorkspaceMeta) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function ensureWorkspaceMeta(uid: string): Promise<WorkspaceMeta> {
  const path = `users/${uid}/meta/workspace`;
  try {
    const snap = await getDoc(metaDocRef(uid));
    if (snap.exists()) return snap.data() as WorkspaceMeta;
    const initial: WorkspaceMeta = {
      ownerId: uid,
      totalRecalls: 0,
      sampleSeeded: false,
      activeWorkspace: 'live',
      defaultView: 'overview',
      updatedAt: serverTimestamp(),
    };
    await setDoc(metaDocRef(uid), initial);
    return initial;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateWorkspaceMeta(
  uid: string,
  patch: Partial<Pick<WorkspaceMeta, 'activeWorkspace' | 'sampleSeeded' | 'defaultView'>>
): Promise<void> {
  const path = `users/${uid}/meta/workspace`;
  try {
    await ensureWorkspaceMeta(uid);
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.activeWorkspace !== undefined) payload.activeWorkspace = patch.activeWorkspace;
    if (patch.sampleSeeded !== undefined) payload.sampleSeeded = patch.sampleSeeded;
    if (patch.defaultView !== undefined) payload.defaultView = patch.defaultView;
    await updateDoc(metaDocRef(uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// --- Meetings ---
export async function listMeetings(uid: string, workspace: WorkspaceScope): Promise<Meeting[]> {
  const path = `users/${uid}/meetings`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      where('workspace', '==', workspace),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Meeting, 'id'>) }))
      .sort((a, b) => b.date.localeCompare(a.date) || (b.time || '').localeCompare(a.time || ''));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createMeeting(
  uid: string,
  workspace: WorkspaceScope,
  input: {
    title: string;
    client?: string;
    date: string;
    time?: string;
    participants?: string[];
    status?: MeetingStatus;
    agenda?: string;
    notes?: string;
    transcript?: string;
  }
): Promise<Meeting> {
  const id = newId('mtg');
  const path = `users/${uid}/meetings/${id}`;
  const docData = {
    ownerId: uid,
    workspace,
    title: clamp(input.title.trim(), LIMITS.TITLE_MAX),
    client: clamp((input.client || '').trim(), LIMITS.CLIENT_MAX),
    date: input.date,
    time: clamp((input.time || '').trim(), LIMITS.TIME_MAX),
    participants: clampList(input.participants || [], LIMITS.PARTICIPANTS_MAX, 120),
    status: input.status || 'upcoming',
    agenda: clamp(input.agenda || '', LIMITS.AGENDA_MAX),
    transcript: clamp(input.transcript || '', LIMITS.TRANSCRIPT_MAX),
    notes: clamp(input.notes || '', LIMITS.NOTES_MAX),
    summary: '',
    topics: [] as string[],
    decisions: [] as string[],
    concerns: [] as string[],
    commitments: [] as string[],
    retained: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, path), docData);
    return { id, ...docData } as Meeting;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateMeeting(
  uid: string,
  meetingId: string,
  patch: Partial<
    Pick<
      Meeting,
      | 'title'
      | 'client'
      | 'date'
      | 'time'
      | 'participants'
      | 'status'
      | 'agenda'
      | 'transcript'
      | 'notes'
      | 'summary'
      | 'topics'
      | 'decisions'
      | 'concerns'
      | 'commitments'
      | 'followupDraft'
    >
  >
): Promise<void> {
  const path = `users/${uid}/meetings/${meetingId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.title !== undefined) payload.title = clamp(patch.title.trim(), LIMITS.TITLE_MAX);
    if (patch.client !== undefined) payload.client = clamp(patch.client.trim(), LIMITS.CLIENT_MAX);
    if (patch.date !== undefined) payload.date = patch.date;
    if (patch.time !== undefined) payload.time = clamp(patch.time.trim(), LIMITS.TIME_MAX);
    if (patch.participants !== undefined) payload.participants = clampList(patch.participants, LIMITS.PARTICIPANTS_MAX, 120);
    if (patch.status !== undefined) payload.status = patch.status;
    if (patch.agenda !== undefined) payload.agenda = clamp(patch.agenda, LIMITS.AGENDA_MAX);
    if (patch.transcript !== undefined) payload.transcript = clamp(patch.transcript, LIMITS.TRANSCRIPT_MAX);
    if (patch.notes !== undefined) payload.notes = clamp(patch.notes, LIMITS.NOTES_MAX);
    if (patch.summary !== undefined) payload.summary = clamp(patch.summary, LIMITS.SUMMARY_MAX);
    if (patch.topics !== undefined) payload.topics = clampList(patch.topics, LIMITS.TOPICS_MAX, 200);
    if (patch.decisions !== undefined) payload.decisions = clampList(patch.decisions, LIMITS.DECISIONS_MAX, 600);
    if (patch.concerns !== undefined) payload.concerns = clampList(patch.concerns, LIMITS.CONCERNS_MAX, 600);
    if (patch.commitments !== undefined) payload.commitments = clampList(patch.commitments, LIMITS.COMMITMENTS_MAX, 600);
    if (patch.followupDraft !== undefined) payload.followupDraft = clamp(patch.followupDraft, LIMITS.FOLLOWUP_MAX);
    await updateDoc(doc(db, path), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function markMeetingRetained(
  uid: string,
  meetingId: string,
  retained: boolean,
  hindsightDocId = ''
): Promise<void> {
  const path = `users/${uid}/meetings/${meetingId}`;
  try {
    await updateDoc(doc(db, path), {
      retained,
      hindsightDocId: clamp(hindsightDocId, 180),
      retainedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

/**
 * Duplicate-safe commit of extracted knowledge: writes summary/decisions/concerns/commitments
 * and creates action items atomically via writeBatch.
 */
export async function commitMeetingExtraction(
  uid: string,
  workspace: WorkspaceScope,
  meetingId: string,
  extraction: ExtractionResult,
  createTasks: boolean
): Promise<number> {
  const meetingPath = `users/${uid}/meetings/${meetingId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, meetingPath), {
      summary: clamp(extraction.summary, LIMITS.SUMMARY_MAX),
      topics: clampList(extraction.topics, LIMITS.TOPICS_MAX, 200),
      decisions: clampList(extraction.decisions, LIMITS.DECISIONS_MAX, 600),
      concerns: clampList(extraction.concerns, LIMITS.CONCERNS_MAX, 600),
      commitments: clampList(extraction.commitments, LIMITS.COMMITMENTS_MAX, 600),
      status: 'completed' as MeetingStatus,
      committedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    let createdCount = 0;
    if (createTasks) {
      for (const item of extraction.actionItems.slice(0, 25)) {
        const title = clamp(item.title.trim(), LIMITS.TASK_TITLE_MAX);
        if (!title) continue;
        const tid = newId('tsk');
        batch.set(doc(db, `users/${uid}/tasks/${tid}`), {
          ownerId: uid,
          workspace,
          meetingId,
          title,
          description: '',
          owner: clamp((item.owner || '').trim(), LIMITS.TASK_OWNER_MAX),
          due: validDateOrEmpty(item.due || ''),
          priority: 'medium' as TaskPriority,
          status: 'open' as TaskStatus,
          done: false,
          ai: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        createdCount++;
      }
    }

    await batch.commit();
    return createdCount;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, meetingPath);
  }
}

export async function deleteMeetingCascade(uid: string, meetingId: string): Promise<void> {
  const path = `users/${uid}/meetings/${meetingId}`;
  try {
    const batch = writeBatch(db);
    const [taskSnap, briefSnap] = await Promise.all([
      getDocs(
        query(collection(db, `users/${uid}/tasks`), where('ownerId', '==', uid), where('meetingId', '==', meetingId), limit(100))
      ),
      getDocs(
        query(collection(db, `users/${uid}/briefs`), where('ownerId', '==', uid), where('meetingId', '==', meetingId), limit(50))
      ),
    ]);
    for (const d of taskSnap.docs) batch.delete(d.ref);
    for (const d of briefSnap.docs) batch.delete(d.ref);
    batch.delete(doc(db, path));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Tasks ---
export async function listTasks(uid: string, workspace: WorkspaceScope): Promise<Task[]> {
  const path = `users/${uid}/tasks`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      where('workspace', '==', workspace),
      limit(300)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Task, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createTask(
  uid: string,
  workspace: WorkspaceScope,
  input: {
    title: string;
    description?: string;
    owner?: string;
    due?: string;
    priority?: TaskPriority;
    meetingId?: string;
    ai?: boolean;
  }
): Promise<Task> {
  const id = newId('tsk');
  const path = `users/${uid}/tasks/${id}`;
  const docData: Record<string, unknown> = {
    ownerId: uid,
    workspace,
    title: clamp(input.title.trim(), LIMITS.TASK_TITLE_MAX),
    description: clamp((input.description || '').trim(), LIMITS.TASK_DESC_MAX),
    owner: clamp((input.owner || '').trim(), LIMITS.TASK_OWNER_MAX),
    due: validDateOrEmpty(input.due || ''),
    priority: input.priority || 'medium',
    status: 'open',
    done: false,
    ai: Boolean(input.ai),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.meetingId && input.meetingId.trim()) {
    docData.meetingId = input.meetingId.trim();
  }
  try {
    await setDoc(doc(db, path), docData);
    return { id, ...(docData as Omit<Task, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTask(
  uid: string,
  taskId: string,
  patch: Partial<Pick<Task, 'title' | 'description' | 'owner' | 'due' | 'priority' | 'status' | 'done' | 'meetingId'>>
): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.title !== undefined) payload.title = clamp(patch.title.trim(), LIMITS.TASK_TITLE_MAX);
    if (patch.description !== undefined) payload.description = clamp(patch.description, LIMITS.TASK_DESC_MAX);
    if (patch.owner !== undefined) payload.owner = clamp(patch.owner.trim(), LIMITS.TASK_OWNER_MAX);
    if (patch.due !== undefined) payload.due = validDateOrEmpty(patch.due);
    if (patch.priority !== undefined) payload.priority = patch.priority;
    if (patch.status !== undefined) {
      payload.status = patch.status;
      payload.done = patch.status === 'done';
    } else if (patch.done !== undefined) {
      payload.done = patch.done;
      payload.status = patch.done ? 'done' : 'open';
    }
    if (patch.meetingId !== undefined) payload.meetingId = patch.meetingId;
    await updateDoc(doc(db, path), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTask(uid: string, taskId: string): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Briefs ---
export async function listBriefs(uid: string, workspace: WorkspaceScope): Promise<Brief[]> {
  const path = `users/${uid}/briefs`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      where('workspace', '==', workspace),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Brief, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveBrief(
  uid: string,
  workspace: WorkspaceScope,
  input: {
    meetingId: string;
    meetingTitle: string;
    content: string;
    memories: string[];
    memoryError: string;
    model?: string;
  }
): Promise<Brief> {
  const id = `brief_${input.meetingId}`.slice(0, 128);
  const path = `users/${uid}/briefs/${id}`;
  try {
    const existingSnap = await getDoc(doc(db, path));
    const fields = {
      meetingTitle: clamp(input.meetingTitle, LIMITS.TITLE_MAX),
      content: clamp(input.content, LIMITS.BRIEF_CONTENT_MAX),
      memories: clampList(input.memories, LIMITS.MEMORIES_MAX, 2000),
      memoryError: clamp(input.memoryError, LIMITS.MEMORY_ERR_MAX),
      model: clamp(input.model || '', 120),
      updatedAt: serverTimestamp(),
    };
    if (existingSnap.exists()) {
      await updateDoc(doc(db, path), fields);
      return { id, ...(existingSnap.data() as Omit<Brief, 'id'>), ...fields };
    }
    const created = {
      ownerId: uid,
      workspace,
      meetingId: input.meetingId,
      ...fields,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, path), created);
    return { id, ...created } as Brief;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// --- Conversations & Messages ---
export async function listConversations(uid: string, workspace: WorkspaceScope): Promise<Conversation[]> {
  const path = `users/${uid}/conversations`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      where('workspace', '==', workspace),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Conversation, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createConversation(
  uid: string,
  workspace: WorkspaceScope,
  title: string
): Promise<Conversation> {
  const id = newId('conv');
  const path = `users/${uid}/conversations/${id}`;
  const docData = {
    ownerId: uid,
    workspace,
    title: clamp(title.trim() || 'New conversation', LIMITS.CONVERSATION_TITLE_MAX),
    messageCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, path), docData);
    return { id, ...docData } as Conversation;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listMessages(uid: string, conversationId: string): Promise<ChatMessage[]> {
  const path = `users/${uid}/conversations/${conversationId}/messages`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))
      .sort((a, b) => {
        const am = (a.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
        const bm = (b.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
        return am - bm;
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function appendChatMessage(
  uid: string,
  conversationId: string,
  msg: {
    role: 'user' | 'assistant';
    content: string;
    memories?: string[];
    memoryError?: string;
    usedMemory?: boolean;
  }
): Promise<ChatMessage> {
  const msgId = newId('msg');
  const convPath = `users/${uid}/conversations/${conversationId}`;
  const msgPath = `${convPath}/messages/${msgId}`;
  const msgData = {
    ownerId: uid,
    role: msg.role,
    content: clamp(msg.content, LIMITS.MESSAGE_CONTENT_MAX),
    memories: clampList(msg.memories || [], LIMITS.MEMORIES_MAX, 2000),
    memoryError: clamp(msg.memoryError || '', LIMITS.MEMORY_ERR_MAX),
    usedMemory: Boolean(msg.usedMemory),
    createdAt: serverTimestamp(),
  };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, msgPath), msgData);
    batch.update(doc(db, convPath), {
      messageCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { id: msgId, ...msgData } as ChatMessage;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, msgPath);
  }
}

export async function deleteConversation(uid: string, conversationId: string): Promise<void> {
  const convPath = `users/${uid}/conversations/${conversationId}`;
  try {
    const msgSnap = await getDocs(
      query(collection(db, `${convPath}/messages`), where('ownerId', '==', uid), limit(200))
    );
    const batch = writeBatch(db);
    for (const d of msgSnap.docs) batch.delete(d.ref);
    batch.delete(doc(db, convPath));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, convPath);
  }
}

// --- Recall History ---
export async function listRecallLogs(uid: string, workspace: WorkspaceScope): Promise<RecallLog[]> {
  const path = `users/${uid}/recalls`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      where('workspace', '==', workspace),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<RecallLog, 'id'>) }))
      .sort((a, b) => {
        const am = (a.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
        const bm = (b.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
        return bm - am;
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function logRecall(
  uid: string,
  workspace: WorkspaceScope,
  queryText: string,
  count: number
): Promise<void> {
  const id = newId('rec');
  const path = `users/${uid}/recalls/${id}`;
  try {
    await ensureWorkspaceMeta(uid);
    const batch = writeBatch(db);
    batch.set(doc(db, path), {
      ownerId: uid,
      workspace,
      query: clamp(queryText.trim(), LIMITS.RECALL_QUERY_MAX),
      count: Math.max(0, Math.min(count, 1000)),
      createdAt: serverTimestamp(),
    });
    batch.update(metaDocRef(uid), {
      totalRecalls: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// --- Optional Isolated Sample Workspace (Never auto-seeded on signup) ---
export async function loadSampleWorkspace(uid: string): Promise<void> {
  const path = `users/${uid}/meetings`;
  try {
    await ensureWorkspaceMeta(uid);
    const existing = await getDocs(
      query(collection(db, path), where('ownerId', '==', uid), where('workspace', '==', 'sample'), limit(5))
    );
    if (!existing.empty) {
      await updateWorkspaceMeta(uid, { activeWorkspace: 'sample', sampleSeeded: true });
      return;
    }

    const kickoffId = 'sample_alex_kickoff';
    const checkinId = 'sample_alex_checkin';
    const qbrId = 'sample_northwind_qbr';

    const batch = writeBatch(db);
    batch.set(doc(db, `users/${uid}/meetings/${kickoffId}`), {
      ownerId: uid,
      workspace: 'sample',
      title: 'Project kickoff (Sample)',
      client: 'Alex Morgan',
      date: addDaysLocalISO(-24),
      time: '10:00',
      participants: ['Alex Morgan', 'Elena Park'],
      status: 'completed',
      agenda: 'Scope, delivery milestones, and reporting cadence',
      transcript:
        'Alex Morgan: Our main concern is avoiding the delivery delays we experienced last quarter.\n' +
        'Team: We are committing to the January 15 delivery deadline and will send a written progress report every Friday before 4 PM.\n' +
        'Elena Park: We will share the revised integration timeline before next Wednesday.',
      notes:
        'Delivery deadline is January 15. Alex is concerned about earlier delivery delays. Weekly progress reports promised every Friday before 4 PM.',
      summary:
        'Kickoff with Alex Morgan confirming the January 15 deadline, addressing past delivery delay concerns, and committing to weekly Friday progress reports before 4 PM.',
      topics: ['Scope & milestones', 'Past delivery risk', 'Weekly reporting cadence'],
      decisions: [
        'Delivery deadline set to January 15',
        'Weekly progress reports every Friday before 4 PM',
      ],
      concerns: ['Earlier delivery delays affecting executive confidence'],
      commitments: [
        'Deliver final milestone by January 15',
        'Send weekly status email to Alex Morgan every Friday before 4 PM',
      ],
      retained: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, `users/${uid}/meetings/${checkinId}`), {
      ownerId: uid,
      workspace: 'sample',
      title: 'Delivery check-in (Sample)',
      client: 'Alex Morgan',
      date: addDaysLocalISO(3),
      time: '15:00',
      participants: ['Alex Morgan', 'Elena Park'],
      status: 'upcoming',
      agenda: 'Review milestone progress, open risks, and Friday report feedback',
      transcript: '',
      notes: 'Confirm timeline buffer ahead of January 15.',
      summary: '',
      topics: [],
      decisions: [],
      concerns: [],
      commitments: [],
      retained: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, `users/${uid}/meetings/${qbrId}`), {
      ownerId: uid,
      workspace: 'sample',
      title: 'Q4 architecture review (Sample)',
      client: 'Northwind Logistics',
      date: addDaysLocalISO(-9),
      time: '14:00',
      participants: ['David Chen', 'Priya Rao'],
      status: 'completed',
      agenda: 'SSO rollout, security checklist, and renewal milestones',
      transcript: '',
      notes: 'David requested SOC 2 evidence summary and SAML test dates before renewal.',
      summary: 'Reviewed SSO rollout plan and security documentation requirements with Northwind Logistics.',
      topics: ['SSO rollout', 'Security documentation', 'Renewal readiness'],
      decisions: ['Target SAML sandbox testing next month'],
      concerns: ['Procurement delay if security packet slips'],
      commitments: ['Send security summary packet to David Chen'],
      retained: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, `users/${uid}/tasks/sample_task_report`), {
      ownerId: uid,
      workspace: 'sample',
      meetingId: kickoffId,
      title: 'Send weekly progress report to Alex Morgan',
      description: 'Include completed milestones, open blockers, and January 15 schedule confidence.',
      owner: 'Me',
      due: addDaysLocalISO(2),
      priority: 'high',
      status: 'open',
      done: false,
      ai: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, `users/${uid}/tasks/sample_task_soc2`), {
      ownerId: uid,
      workspace: 'sample',
      meetingId: qbrId,
      title: 'Share security evidence packet with David Chen',
      description: 'Attach latest architecture diagram and access-control overview.',
      owner: 'Elena Park',
      due: addDaysLocalISO(-1),
      priority: 'medium',
      status: 'in_progress',
      done: false,
      ai: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(metaDocRef(uid), {
      sampleSeeded: true,
      activeWorkspace: 'sample',
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function clearSampleWorkspace(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    const collectionsToClear = ['meetings', 'tasks', 'briefs', 'recalls'] as const;
    const batch = writeBatch(db);
    for (const colName of collectionsToClear) {
      const snap = await getDocs(
        query(collection(db, `users/${uid}/${colName}`), where('ownerId', '==', uid), where('workspace', '==', 'sample'), limit(200))
      );
      for (const d of snap.docs) batch.delete(d.ref);
    }
    const convSnap = await getDocs(
      query(collection(db, `users/${uid}/conversations`), where('ownerId', '==', uid), where('workspace', '==', 'sample'), limit(50))
    );
    for (const conv of convSnap.docs) {
      const msgs = await getDocs(
        query(collection(db, `users/${uid}/conversations/${conv.id}/messages`), where('ownerId', '==', uid), limit(200))
      );
      for (const m of msgs.docs) batch.delete(m.ref);
      batch.delete(conv.ref);
    }
    batch.update(metaDocRef(uid), {
      sampleSeeded: false,
      activeWorkspace: 'live',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Microsoft — Client Workspace Management (Idempotent, Never Overwrites User Records) ---
export interface MicrosoftWorkspaceStatus {
  seededMeetings: number;
  seededTasks: number;
  seededConversations: number;
  hasData: boolean;
}

export async function getMicrosoftWorkspaceStatus(
  uid: string,
  workspace: WorkspaceScope = 'live'
): Promise<MicrosoftWorkspaceStatus> {
  const path = `users/${uid}/meetings`;
  try {
    const [ms, ts, cs] = await Promise.all([
      listMeetings(uid, workspace),
      listTasks(uid, workspace),
      listConversations(uid, workspace),
    ]);
    const seededMeetings = ms.filter((m) => m.id.startsWith(MICROSOFT_ID_PREFIX)).length;
    const seededTasks = ts.filter((t) => t.id.startsWith(MICROSOFT_ID_PREFIX)).length;
    const seededConversations = cs.filter((c) => c.id.startsWith(MICROSOFT_ID_PREFIX)).length;
    return {
      seededMeetings,
      seededTasks,
      seededConversations,
      hasData: seededMeetings > 0 || seededTasks > 0 || seededConversations > 0,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function isMicrosoftReset(uid: string): boolean {
  try {
    return localStorage.getItem(`meetmind_msft_reset_${uid}`) === '1';
  } catch {
    return false;
  }
}

export function markMicrosoftReset(uid: string, reset: boolean): void {
  try {
    if (reset) localStorage.setItem(`meetmind_msft_reset_${uid}`, '1');
    else localStorage.removeItem(`meetmind_msft_reset_${uid}`);
  } catch {
    // Ignore storage quota errors
  }
}

export function getStoredSeedVersion(uid: string): string {
  try {
    return localStorage.getItem(`meetmind_seed_version_${uid}`) || '';
  } catch {
    return '';
  }
}

export function setStoredSeedVersion(uid: string, version: string): void {
  try {
    localStorage.setItem(`meetmind_seed_version_${uid}`, version);
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Loads missing Microsoft — Client Workspace records, or refreshes existing seeded
 * msft_* records without creating duplicates or touching user-created records.
 * Uses two commit waves so parent meetings/conversations exist before child
 * tasks/briefs/messages are validated by Firestore security rules.
 */
export async function syncMicrosoftWorkspace(
  uid: string,
  mode: 'load' | 'refresh' = 'load',
  workspace: WorkspaceScope = 'live'
): Promise<{ created: number; updated: number; skipped: number }> {
  const seed = buildMicrosoftSeedData(workspace);
  const rootPath = `users/${uid}/meetings`;
  let created = 0;
  let updated = 0;
  let skipped = 0;

  try {
    await ensureWorkspaceMeta(uid);
    if (mode === 'load') {
      markMicrosoftReset(uid, false);
    }

    // Fetch existing docs so we obey immutable fields on update rules and never touch user-created docs.
    const [existingMeetings, existingTasks, existingBriefs, existingConvs, existingRecalls] = await Promise.all([
      getDocs(query(collection(db, `users/${uid}/meetings`), where('ownerId', '==', uid), where('workspace', '==', workspace), limit(200))),
      getDocs(query(collection(db, `users/${uid}/tasks`), where('ownerId', '==', uid), where('workspace', '==', workspace), limit(300))),
      getDocs(query(collection(db, `users/${uid}/briefs`), where('ownerId', '==', uid), where('workspace', '==', workspace), limit(100))),
      getDocs(query(collection(db, `users/${uid}/conversations`), where('ownerId', '==', uid), where('workspace', '==', workspace), limit(50))),
      getDocs(query(collection(db, `users/${uid}/recalls`), where('ownerId', '==', uid), where('workspace', '==', workspace), limit(50))),
    ]);

    const seedMeetingIds = new Set(seed.meetings.map((m) => m.id));
    const seedTaskIds = new Set(seed.tasks.map((t) => t.id));
    const seedBriefIds = new Set(seed.briefs.map((b) => `brief_${b.meetingId}`.slice(0, 128)));
    const seedConvIds = new Set(seed.conversations.map((c) => c.id));
    const seedRecallIds = new Set(seed.recalls.map((r) => r.id));

    // In refresh mode, remove superseded msft_* docs (from older seed versions) without touching user docs.
    if (mode === 'refresh') {
      const cleanup = writeBatch(db);
      let cleanupOps = 0;
      for (const d of existingTasks.docs) {
        if (d.id.startsWith(MICROSOFT_ID_PREFIX) && !seedTaskIds.has(d.id)) {
          cleanup.delete(d.ref);
          cleanupOps++;
        }
      }
      for (const d of existingBriefs.docs) {
        if ((d.id.startsWith(`brief_${MICROSOFT_ID_PREFIX}`) || d.id.startsWith(MICROSOFT_ID_PREFIX)) && !seedBriefIds.has(d.id)) {
          cleanup.delete(d.ref);
          cleanupOps++;
        }
      }
      for (const d of existingRecalls.docs) {
        if (d.id.startsWith(MICROSOFT_ID_PREFIX) && !seedRecallIds.has(d.id)) {
          cleanup.delete(d.ref);
          cleanupOps++;
        }
      }
      for (const conv of existingConvs.docs) {
        if (conv.id.startsWith(MICROSOFT_ID_PREFIX) && !seedConvIds.has(conv.id)) {
          const msgs = await getDocs(
            query(collection(db, `users/${uid}/conversations/${conv.id}/messages`), where('ownerId', '==', uid), limit(200))
          );
          for (const m of msgs.docs) {
            cleanup.delete(m.ref);
            cleanupOps++;
          }
          cleanup.delete(conv.ref);
          cleanupOps++;
        }
      }
      for (const d of existingMeetings.docs) {
        if (d.id.startsWith(MICROSOFT_ID_PREFIX) && !seedMeetingIds.has(d.id)) {
          cleanup.delete(d.ref);
          cleanupOps++;
        }
      }
      if (cleanupOps > 0) {
        await cleanup.commit();
      }
    }

    const meetingIds = new Set(existingMeetings.docs.filter((d) => mode !== 'refresh' || !d.id.startsWith(MICROSOFT_ID_PREFIX) || seedMeetingIds.has(d.id)).map((d) => d.id));
    const taskIds = new Set(existingTasks.docs.filter((d) => mode !== 'refresh' || !d.id.startsWith(MICROSOFT_ID_PREFIX) || seedTaskIds.has(d.id)).map((d) => d.id));
    const briefIds = new Set(existingBriefs.docs.filter((d) => mode !== 'refresh' || (!d.id.startsWith(`brief_${MICROSOFT_ID_PREFIX}`) && !d.id.startsWith(MICROSOFT_ID_PREFIX)) || seedBriefIds.has(d.id)).map((d) => d.id));
    const convIds = new Set(existingConvs.docs.filter((d) => mode !== 'refresh' || !d.id.startsWith(MICROSOFT_ID_PREFIX) || seedConvIds.has(d.id)).map((d) => d.id));
    const recallIds = new Set(existingRecalls.docs.filter((d) => mode !== 'refresh' || !d.id.startsWith(MICROSOFT_ID_PREFIX) || seedRecallIds.has(d.id)).map((d) => d.id));

    // Wave 1: parent meetings and conversations
    const wave1 = writeBatch(db);
    let wave1Ops = 0;

    for (const m of seed.meetings) {
      const ref = doc(db, `users/${uid}/meetings/${m.id}`);
      const fields = {
        title: clamp(m.title, LIMITS.TITLE_MAX),
        client: clamp(m.client, LIMITS.CLIENT_MAX),
        date: m.date,
        time: clamp(m.time, LIMITS.TIME_MAX),
        participants: clampList(m.participants, LIMITS.PARTICIPANTS_MAX, 120),
        status: m.status,
        agenda: clamp(m.agenda, LIMITS.AGENDA_MAX),
        transcript: clamp(m.transcript, LIMITS.TRANSCRIPT_MAX),
        notes: clamp(m.notes, LIMITS.NOTES_MAX),
        summary: clamp(m.summary, LIMITS.SUMMARY_MAX),
        topics: clampList(m.topics, LIMITS.TOPICS_MAX, 200),
        decisions: clampList(m.decisions, LIMITS.DECISIONS_MAX, 600),
        concerns: clampList(m.concerns, LIMITS.CONCERNS_MAX, 600),
        commitments: clampList(m.commitments, LIMITS.COMMITMENTS_MAX, 600),
        followupDraft: clamp(m.followupDraft, LIMITS.FOLLOWUP_MAX),
      };

      if (!meetingIds.has(m.id)) {
        wave1.set(ref, {
          ownerId: uid,
          workspace,
          ...fields,
          retained: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        created++;
        wave1Ops++;
      } else if (mode === 'refresh') {
        wave1.update(ref, {
          ...fields,
          updatedAt: serverTimestamp(),
        });
        updated++;
        wave1Ops++;
      } else {
        skipped++;
      }
    }

    for (const c of seed.conversations) {
      const ref = doc(db, `users/${uid}/conversations/${c.id}`);
      if (!convIds.has(c.id)) {
        wave1.set(ref, {
          ownerId: uid,
          workspace,
          title: clamp(c.title, LIMITS.CONVERSATION_TITLE_MAX),
          messageCount: c.messages.length,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        created++;
        wave1Ops++;
      } else if (mode === 'refresh') {
        wave1.update(ref, {
          title: clamp(c.title, LIMITS.CONVERSATION_TITLE_MAX),
          updatedAt: serverTimestamp(),
        });
        updated++;
        wave1Ops++;
      } else {
        skipped++;
      }
    }

    if (wave1Ops > 0) {
      await wave1.commit();
    }

    // Wave 2: child tasks, briefs, messages, and recall logs
    const wave2 = writeBatch(db);
    let wave2Ops = 0;

    for (const t of seed.tasks) {
      const ref = doc(db, `users/${uid}/tasks/${t.id}`);
      const fields = {
        meetingId: t.meetingId,
        title: clamp(t.title, LIMITS.TASK_TITLE_MAX),
        description: clamp(t.description, LIMITS.TASK_DESC_MAX),
        owner: clamp(t.owner, LIMITS.TASK_OWNER_MAX),
        due: validDateOrEmpty(t.due),
        priority: t.priority,
        status: t.status,
        done: t.done,
      };
      if (!taskIds.has(t.id)) {
        wave2.set(ref, {
          ownerId: uid,
          workspace,
          ...fields,
          ai: t.ai,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        created++;
        wave2Ops++;
      } else if (mode === 'refresh') {
        wave2.update(ref, {
          ...fields,
          updatedAt: serverTimestamp(),
        });
        updated++;
        wave2Ops++;
      } else {
        skipped++;
      }
    }

    for (const b of seed.briefs) {
      const canonicalId = `brief_${b.meetingId}`.slice(0, 128);
      const ref = doc(db, `users/${uid}/briefs/${canonicalId}`);
      const fields = {
        meetingTitle: clamp(b.meetingTitle, LIMITS.TITLE_MAX),
        content: clamp(b.content, LIMITS.BRIEF_CONTENT_MAX),
        memories: clampList(b.memories, LIMITS.MEMORIES_MAX, 2000),
        memoryError: clamp(b.memoryError, LIMITS.MEMORY_ERR_MAX),
        model: clamp(b.model, 120),
      };
      if (!briefIds.has(canonicalId)) {
        wave2.set(ref, {
          ownerId: uid,
          workspace,
          meetingId: b.meetingId,
          ...fields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        created++;
        wave2Ops++;
      } else if (mode === 'refresh') {
        wave2.update(ref, {
          ...fields,
          updatedAt: serverTimestamp(),
        });
        updated++;
        wave2Ops++;
      } else {
        skipped++;
      }
    }

    // Immutable messages: only insert missing message IDs
    for (const c of seed.conversations) {
      const existingMsgSnap = convIds.has(c.id)
        ? await getDocs(
            query(collection(db, `users/${uid}/conversations/${c.id}/messages`), where('ownerId', '==', uid), limit(200))
          )
        : null;
      const existingMsgIds = new Set(existingMsgSnap?.docs.map((d) => d.id) || []);

      for (const m of c.messages) {
        if (!existingMsgIds.has(m.id)) {
          wave2.set(doc(db, `users/${uid}/conversations/${c.id}/messages/${m.id}`), {
            ownerId: uid,
            role: m.role,
            content: clamp(m.content, LIMITS.MESSAGE_CONTENT_MAX),
            memories: clampList(m.memories, LIMITS.MEMORIES_MAX, 2000),
            memoryError: clamp(m.memoryError, LIMITS.MEMORY_ERR_MAX),
            usedMemory: m.usedMemory,
            createdAt: serverTimestamp(),
          });
          created++;
          wave2Ops++;
        } else {
          skipped++;
        }
      }
    }

    // Immutable recall history entries: only insert missing IDs
    let addedRecalls = 0;
    for (const r of seed.recalls) {
      if (!recallIds.has(r.id)) {
        wave2.set(doc(db, `users/${uid}/recalls/${r.id}`), {
          ownerId: uid,
          workspace,
          query: clamp(r.query, LIMITS.RECALL_QUERY_MAX),
          count: r.count,
          createdAt: serverTimestamp(),
        });
        addedRecalls++;
        created++;
        wave2Ops++;
      } else {
        skipped++;
      }
    }

    if (addedRecalls > 0) {
      wave2.update(metaDocRef(uid), {
        totalRecalls: increment(addedRecalls),
        updatedAt: serverTimestamp(),
      });
    }

    if (wave2Ops > 0) {
      await wave2.commit();
    }

    setStoredSeedVersion(uid, MICROSOFT_SEED_VERSION);
    return { created, updated, skipped };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, rootPath);
  }
}

/**
 * Deletes ONLY seeded Microsoft workspace records (msft_* and brief_msft_*).
 * Real user-created meetings, tasks, briefs, and conversations remain intact.
 */
export async function resetMicrosoftWorkspace(
  uid: string,
  workspace: WorkspaceScope = 'live'
): Promise<{ deleted: number }> {
  const rootPath = `users/${uid}`;
  let deleted = 0;
  try {
    const batch = writeBatch(db);
    const [meetingsSnap, tasksSnap, briefsSnap, convsSnap, recallsSnap] = await Promise.all([
      getDocs(query(collection(db, `users/${uid}/meetings`), where('ownerId', '==', uid), where('workspace', '==', workspace), limit(200))),
      getDocs(query(collection(db, `users/${uid}/tasks`), where('ownerId', '==', uid), where('workspace', '==', workspace), limit(300))),
      getDocs(query(collection(db, `users/${uid}/briefs`), where('ownerId', '==', uid), where('workspace', '==', workspace), limit(100))),
      getDocs(query(collection(db, `users/${uid}/conversations`), where('ownerId', '==', uid), where('workspace', '==', workspace), limit(50))),
      getDocs(query(collection(db, `users/${uid}/recalls`), where('ownerId', '==', uid), where('workspace', '==', workspace), limit(50))),
    ]);

    for (const d of tasksSnap.docs) {
      if (d.id.startsWith(MICROSOFT_ID_PREFIX)) {
        batch.delete(d.ref);
        deleted++;
      }
    }
    for (const d of briefsSnap.docs) {
      if (d.id.startsWith(`brief_${MICROSOFT_ID_PREFIX}`) || d.id.startsWith(MICROSOFT_ID_PREFIX)) {
        batch.delete(d.ref);
        deleted++;
      }
    }
    for (const d of recallsSnap.docs) {
      if (d.id.startsWith(MICROSOFT_ID_PREFIX)) {
        batch.delete(d.ref);
        deleted++;
      }
    }
    for (const conv of convsSnap.docs) {
      if (conv.id.startsWith(MICROSOFT_ID_PREFIX)) {
        const msgs = await getDocs(
          query(collection(db, `users/${uid}/conversations/${conv.id}/messages`), where('ownerId', '==', uid), limit(200))
        );
        for (const m of msgs.docs) {
          batch.delete(m.ref);
          deleted++;
        }
        batch.delete(conv.ref);
        deleted++;
      }
    }
    for (const d of meetingsSnap.docs) {
      if (d.id.startsWith(MICROSOFT_ID_PREFIX)) {
        batch.delete(d.ref);
        deleted++;
      }
    }

    if (deleted > 0) {
      await batch.commit();
    }
    return { deleted };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, rootPath);
  }
}
