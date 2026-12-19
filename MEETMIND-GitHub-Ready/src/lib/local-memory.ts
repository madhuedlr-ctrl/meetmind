import type { Meeting, Task } from '../shared/types';
import { getStakeholderProfile } from './workspace-data';
import { formatShortDate, todayLocalISO } from './dates';

export type WorkspaceMemoryCategory =
  | 'People'
  | 'Discussions'
  | 'Decisions'
  | 'Commitments'
  | 'Tasks'
  | 'Projects'
  | 'Dates'
  | 'Client information'
  | 'Risks'
  | 'Preferences';

export const WORKSPACE_MEMORY_CATEGORIES: WorkspaceMemoryCategory[] = [
  'People',
  'Discussions',
  'Decisions',
  'Commitments',
  'Tasks',
  'Projects',
  'Dates',
  'Client information',
  'Risks',
  'Preferences',
];

export interface WorkspaceMemoryRecord {
  id: string;
  category: WorkspaceMemoryCategory;
  text: string;
  sourceMeetingId?: string;
  sourceMeetingTitle: string;
  sourceDate: string;
  client: string;
  sourceType: 'workspace_record';
  owner?: string;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'about', 'what', 'which', 'who', 'did', 'does',
  'are', 'was', 'were', 'have', 'has', 'had', 'our', 'your', 'this', 'that',
  'from', 'into', 'will', 'would', 'should', 'could', 'make', 'made', 'still',
  'please', 'tell', 'show', 'give', 'list', 'say', 'summarize',
]);

function extractLineByPrefix(notes: string, prefix: string): string | null {
  const re = new RegExp(`^${prefix}:\\s*(.+)$`, 'im');
  const match = notes.match(re);
  return match ? match[1].trim() : null;
}

/**
 * Derives structured organizational memory entries strictly from persistent
 * Firestore workspace records (meetings, tasks, stakeholders). Every entry is
 * explicitly tagged sourceType: 'workspace_record' so the UI never confuses
 * local persistent records with Hindsight Cloud API memories.
 */
export function buildWorkspaceMemoryRecords(meetings: Meeting[], tasks: Task[]): WorkspaceMemoryRecord[] {
  const records: WorkspaceMemoryRecord[] = [];
  const today = todayLocalISO();
  const seenPeople = new Set<string>();
  const sortedMeetings = [...meetings].sort((a, b) => b.date.localeCompare(a.date));

  for (const m of sortedMeetings) {
    const client = m.client || 'General';
    const srcTitle = m.title;
    const srcDate = m.date;

    // Client information
    const clientInfo = extractLineByPrefix(m.notes, 'Client information') || extractLineByPrefix(m.notes, 'Client background');
    if (clientInfo) {
      records.push({
        id: `wm_${m.id}_ci`,
        category: 'Client information',
        text: clientInfo,
        sourceMeetingId: m.id,
        sourceMeetingTitle: srcTitle,
        sourceDate: srcDate,
        client,
        sourceType: 'workspace_record',
      });
    }

    const objectives = extractLineByPrefix(m.notes, 'Business objectives');
    if (objectives) {
      records.push({
        id: `wm_${m.id}_obj`,
        category: 'Client information',
        text: `Business objectives: ${objectives}`,
        sourceMeetingId: m.id,
        sourceMeetingTitle: srcTitle,
        sourceDate: srcDate,
        client,
        sourceType: 'workspace_record',
      });
    }

    // Projects
    const projectLine = extractLineByPrefix(m.notes, 'Project');
    if (projectLine) {
      records.push({
        id: `wm_${m.id}_proj`,
        category: 'Projects',
        text: projectLine,
        sourceMeetingId: m.id,
        sourceMeetingTitle: srcTitle,
        sourceDate: srcDate,
        client,
        sourceType: 'workspace_record',
      });
    }

    // Preferences
    const prefLine = extractLineByPrefix(m.notes, 'Preferences');
    if (prefLine) {
      records.push({
        id: `wm_${m.id}_pref`,
        category: 'Preferences',
        text: prefLine,
        sourceMeetingId: m.id,
        sourceMeetingTitle: srcTitle,
        sourceDate: srcDate,
        client,
        sourceType: 'workspace_record',
      });
    }

    // Business requirements folded into Discussions / Client info
    const reqLine = extractLineByPrefix(m.notes, 'Business requirement confirmed');
    if (reqLine) {
      records.push({
        id: `wm_${m.id}_req`,
        category: 'Preferences',
        text: `Requirement: ${reqLine}`,
        sourceMeetingId: m.id,
        sourceMeetingTitle: srcTitle,
        sourceDate: srcDate,
        client,
        sourceType: 'workspace_record',
      });
    }

    // Discussions
    if (m.summary) {
      records.push({
        id: `wm_${m.id}_disc`,
        category: 'Discussions',
        text: m.summary,
        sourceMeetingId: m.id,
        sourceMeetingTitle: srcTitle,
        sourceDate: srcDate,
        client,
        sourceType: 'workspace_record',
      });
    }

    // Dates (meeting dates & upcoming milestones)
    if (m.status === 'upcoming') {
      records.push({
        id: `wm_${m.id}_date`,
        category: 'Dates',
        text: `Upcoming meeting "${m.title}" scheduled for ${formatShortDate(m.date)}${m.time ? ' at ' + m.time : ''}.${m.agenda ? ' Agenda: ' + m.agenda.replace(/\n+/g, ' ') : ''}`,
        sourceMeetingId: m.id,
        sourceMeetingTitle: srcTitle,
        sourceDate: srcDate,
        client,
        sourceType: 'workspace_record',
      });
    } else if (m.date) {
      records.push({
        id: `wm_${m.id}_date`,
        category: 'Dates',
        text: `Completed "${m.title}" on ${formatShortDate(m.date)}${m.time ? ' at ' + m.time : ''} with ${m.participants.length} participant${m.participants.length === 1 ? '' : 's'}.`,
        sourceMeetingId: m.id,
        sourceMeetingTitle: srcTitle,
        sourceDate: srcDate,
        client,
        sourceType: 'workspace_record',
      });
    }

    // Decisions
    m.decisions.forEach((d, idx) => {
      records.push({
        id: `wm_${m.id}_dec_${idx}`,
        category: 'Decisions',
        text: d,
        sourceMeetingId: m.id,
        sourceMeetingTitle: srcTitle,
        sourceDate: srcDate,
        client,
        sourceType: 'workspace_record',
      });
    });

    // Risks
    m.concerns.forEach((c, idx) => {
      records.push({
        id: `wm_${m.id}_risk_${idx}`,
        category: 'Risks',
        text: c,
        sourceMeetingId: m.id,
        sourceMeetingTitle: srcTitle,
        sourceDate: srcDate,
        client,
        sourceType: 'workspace_record',
      });
    });
    const noteRisks = extractLineByPrefix(m.notes, 'Risks');
    if (noteRisks && m.concerns.length === 0) {
      records.push({
        id: `wm_${m.id}_noterisk`,
        category: 'Risks',
        text: noteRisks,
        sourceMeetingId: m.id,
        sourceMeetingTitle: srcTitle,
        sourceDate: srcDate,
        client,
        sourceType: 'workspace_record',
      });
    }

    // Commitments
    m.commitments.forEach((cm, idx) => {
      records.push({
        id: `wm_${m.id}_cmt_${idx}`,
        category: 'Commitments',
        text: cm,
        sourceMeetingId: m.id,
        sourceMeetingTitle: srcTitle,
        sourceDate: srcDate,
        client,
        sourceType: 'workspace_record',
      });
    });

    // People
    for (const p of m.participants) {
      const key = p.trim().toLowerCase();
      if (!key || seenPeople.has(key)) continue;
      seenPeople.add(key);
      const prof = getStakeholderProfile(p);
      records.push({
        id: `wm_ppl_${key.replace(/[^a-z0-9]/g, '_')}`,
        category: 'People',
        text: prof
          ? `${prof.name} — ${prof.role}, ${prof.organization} (${prof.department}, ${prof.email}). ${prof.focus}`
          : `${p.trim()} — Participant on ${client} (${m.title}).`,
        sourceMeetingId: m.id,
        sourceMeetingTitle: srcTitle,
        sourceDate: srcDate,
        client,
        sourceType: 'workspace_record',
        owner: p.trim(),
      });
    }
  }

  // Tasks & task due Dates
  for (const t of tasks) {
    const linked = meetings.find((m) => m.id === t.meetingId);
    const isOverdue = !t.done && Boolean(t.due && t.due < today);
    const stateLabel = t.done
      ? 'Completed'
      : isOverdue
        ? 'Overdue'
        : t.status === 'in_progress'
          ? 'In progress'
          : 'Open';

    records.push({
      id: `wm_tsk_${t.id}`,
      category: 'Tasks',
      text: `[${stateLabel} · ${t.priority} priority] ${t.title} — Owner: ${t.owner || 'Unassigned'}${t.due ? `, due ${formatShortDate(t.due)}` : ''}.${t.description ? ' ' + t.description : ''}`,
      sourceMeetingId: linked?.id,
      sourceMeetingTitle: linked?.title || 'Workspace task',
      sourceDate: t.due || linked?.date || today,
      client: linked?.client || 'Workspace',
      sourceType: 'workspace_record',
      owner: t.owner,
    });

    if (t.due && !t.done) {
      records.push({
        id: `wm_tdue_${t.id}`,
        category: 'Dates',
        text: `Deadline (${isOverdue ? 'Overdue' : t.priority + ' priority'}): "${t.title}" due ${formatShortDate(t.due)} — Owner: ${t.owner || 'Unassigned'}.`,
        sourceMeetingId: linked?.id,
        sourceMeetingTitle: linked?.title || 'Workspace task',
        sourceDate: t.due,
        client: linked?.client || 'Workspace',
        sourceType: 'workspace_record',
        owner: t.owner,
      });
    }
  }

  return records;
}

export function searchWorkspaceMemories(
  records: WorkspaceMemoryRecord[],
  query: string,
  maxResults = 10
): WorkspaceMemoryRecord[] {
  const q = query.trim().toLowerCase();
  if (!q) return records.slice(0, maxResults);

  const tokens = q
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));

  const wantsPending = /pending|open|overdue|outstanding|responsible|owner|who|task/.test(q);
  const wantsPrevious = /previous|last|recent|discuss|summar/.test(q);
  const wantsArch = /architecture|rag|region|security|azure|entra|sync|cmk/.test(q);
  const wantsUpcoming = /upcoming|next|prep|agenda|ready|readiness/.test(q);
  const wantsDecision = /decision|decide|approved|budget|phase/.test(q);
  const wantsRisk = /risk|concern|blocker|unresolved|issue/.test(q);
  const wantsPeople = /alex|sarah|james|emily|michael|daniel|olivia|ryan|who/.test(q);

  const scored = records.map((r) => {
    const hay = `${r.category} ${r.text} ${r.sourceMeetingTitle} ${r.client} ${r.owner || ''}`.toLowerCase();
    let score = 0;

    if (hay.includes(q)) score += 12;
    for (const tok of tokens) {
      if (hay.includes(tok)) score += 3;
    }
    if (wantsPending && (r.category === 'Tasks' || r.category === 'Commitments' || r.category === 'Dates')) score += 4;
    if (wantsPrevious && r.category === 'Discussions') score += 5;
    if (wantsArch && (r.category === 'Decisions' || r.category === 'Projects')) score += 4;
    if (wantsUpcoming && (r.category === 'Dates' || r.category === 'Risks')) score += 4;
    if (wantsDecision && r.category === 'Decisions') score += 4;
    if (wantsRisk && r.category === 'Risks') score += 6;
    if (wantsPeople && r.category === 'People') score += 4;

    return { r, score };
  });

  const hits = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score || b.r.sourceDate.localeCompare(a.r.sourceDate));
  return (hits.length > 0 ? hits.map((h) => h.r) : records).slice(0, maxResults);
}

/**
 * Formats relevant workspace records into concise context strings for server-side
 * Groq prompt grounding (capped for request validation limits).
 */
export function buildWorkspaceContextStrings(
  meetings: Meeting[],
  tasks: Task[],
  query: string,
  maxItems = 20
): string[] {
  const records = buildWorkspaceMemoryRecords(meetings, tasks);
  const ranked = searchWorkspaceMemories(records, query, maxItems);
  return ranked.map((r) => `[${r.category} · ${r.sourceMeetingTitle}${r.sourceDate ? ` (${r.sourceDate})` : ''}] ${r.text}`);
}

/**
 * Generates an honest, strictly evidence-based 11-section brief directly from
 * Firestore workspace records when the Groq API is not yet configured.
 */
export function buildLocalPreparationBrief(
  target: Meeting,
  allMeetings: Meeting[],
  tasks: Task[]
): { content: string; sourceItems: string[] } {
  const today = todayLocalISO();
  const sameClientPast = allMeetings
    .filter((m) => m.id !== target.id && m.status === 'completed' && (!target.client || m.client.toLowerCase() === target.client.toLowerCase()))
    .sort((a, b) => a.date.localeCompare(b.date));

  const openTasks = tasks
    .filter((t) => !t.done)
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const overdueTasks = openTasks.filter((t) => t.due && t.due < today);

  const sourceItems: string[] = [];
  for (const m of sameClientPast) {
    if (m.summary) {
      sourceItems.push(`[${m.title} · ${m.date}] ${m.summary}`);
    }
  }
  const allDecisions = sameClientPast.flatMap((m) => m.decisions.map((d) => `${d} (${m.title})`));
  const allConcerns = sameClientPast.flatMap((m) => m.concerns.map((c) => `${c} (${m.title})`));
  if (openTasks.length) {
    sourceItems.push(
      `[Open Commitments] ${openTasks.slice(0, 12).map((t) => `${t.title} — ${t.owner || 'Unassigned'}${t.due ? ` (due ${t.due})` : ''}`).join('; ')}`
    );
  }

  const firstPast = sameClientPast[0];
  const bgLine = firstPast
    ? extractLineByPrefix(firstPast.notes, 'Client information') || extractLineByPrefix(firstPast.notes, 'Client background')
    : null;
  const objLine = firstPast ? extractLineByPrefix(firstPast.notes, 'Business objectives') : null;

  const participantLines = target.participants.length
    ? target.participants.map((p) => {
        const prof = getStakeholderProfile(p);
        return prof
          ? `- **${prof.name}** (${prof.role}, ${prof.organization}): ${prof.focus}`
          : `- **${p}**`;
      })
    : ['- No participants listed yet.'];

  const lines: string[] = [
    '## Meeting Overview',
    `**${target.title}**${target.client ? ` for **${target.client}**` : ''} scheduled on **${formatShortDate(target.date)}${target.time ? ' at ' + target.time : ''}**.`,
    target.agenda ? `\nAgenda: ${target.agenda.replace(/\n+/g, ' ')}` : '',
    '',
    '## Client Background',
    bgLine ? `- ${bgLine}` : `- ${target.client || 'Workspace'} account context pulled from ${sameClientPast.length} completed meeting${sameClientPast.length === 1 ? '' : 's'}.`,
    objLine ? `- **Business objectives:** ${objLine}` : '',
    '',
    '## Previous Discussion Summary',
    ...(sameClientPast.length
      ? sameClientPast.map((m, idx) => `- **${m.title}** (${formatShortDate(m.date)}): ${m.summary || m.notes || 'No summary saved.'} [W${idx + 1}]`)
      : ['- No completed meetings recorded for this client yet. Add a past meeting summary to ground this section.']),
    '',
    '## Important Decisions',
    ...(allDecisions.length ? allDecisions.map((d) => `- ${d}`) : ['- No prior decisions recorded yet.']),
    '',
    '## Outstanding Commitments',
    ...(openTasks.length
      ? openTasks.map((t) => {
          const overdue = t.due && t.due < today ? ' · **Overdue**' : '';
          return `- **${t.owner || 'Unassigned'}** — *${t.title}* (${t.priority} priority, ${t.status.replace('_', ' ')}${t.due ? `, due ${formatShortDate(t.due)}` : ''}${overdue})`;
        })
      : ['- No open commitments recorded.']),
    '',
    '## Participant Context',
    ...participantLines,
    '',
    '## Key Discussion Points',
    ...(target.agenda
      ? target.agenda.split('\n').map((l) => `- ${l.replace(/^\d+\.\s*/, '').trim()}`).filter((l) => l.length > 2)
      : ['- Review status of open commitments and unresolved risks.']),
    '',
    '## Suggested Talking Points',
    ...(overdueTasks.length
      ? [
          `- *(suggestion)* Start by walking through the ${overdueTasks.length} overdue item${overdueTasks.length === 1 ? '' : 's'} (${overdueTasks.map((t) => t.owner || 'Unassigned').join(', ')}) and agreeing on firm closure dates.`,
        ]
      : ['- *(suggestion)* Open by confirming progress against completed milestones and validating upcoming delivery dates.']),
    allDecisions.length > 0
      ? '- *(suggestion)* Briefly anchor the group on the most recent decisions before introducing new scope or blockers.'
      : '- *(suggestion)* Confirm decision owners and target dates before closing the meeting.',
    '',
    '## Questions to Ask',
    ...(overdueTasks.length
      ? overdueTasks.map((t) => `- *(suggestion)* What is blocking "${t.title}" (${t.owner || 'Unassigned'}), and when can sign-off be confirmed?`)
      : ['- *(suggestion)* Are there any unresolved blockers preventing the next milestone from starting on schedule?']),
    '- *(suggestion)* Do all stakeholders still agree on the priority order of the open commitments listed above?',
    '',
    '## Risks and Unresolved Issues',
    ...(allConcerns.length ? allConcerns.map((c) => `- ${c}`) : ['- No open risks recorded.']),
    '',
    '## Recommended Next Steps',
    '- *(suggestion)* Confirm clear owners and updated target dates for every open or overdue commitment before closing the meeting.',
    '- *(suggestion)* Capture decisions and follow-up actions in MEETMIND immediately after the call so they remain searchable across meetings.',
  ];

  return {
    content: lines.filter((l) => l !== undefined).join('\n'),
    sourceItems,
  };
}

/**
 * Generates an honest, strictly record-grounded local answer when Groq is
 * not configured in server secrets. Never pretends to be an LLM response.
 */
export function buildLocalAssistantAnswer(
  question: string,
  meetings: Meeting[],
  tasks: Task[]
): { answer: string; sources: string[] } {
  const q = question.toLowerCase();
  const today = todayLocalISO();
  const completed = [...meetings].filter((m) => m.status === 'completed').sort((a, b) => b.date.localeCompare(a.date));
  const upcoming = [...meetings].filter((m) => m.status === 'upcoming').sort((a, b) => a.date.localeCompare(b.date));
  const openTasks = tasks.filter((t) => !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const overdueTasks = openTasks.filter((t) => t.due && t.due < today);

  // 1. "Summarize the last three meetings" / previous meeting recap
  if (/last\s+three|last\s+3|three\s+meetings|summarize.*meetings/.test(q) && completed.length > 0) {
    const slice = completed.slice(0, 3);
    const sources = slice.map((m) => `[${m.title} · ${m.date}] ${m.summary}`);
    return {
      answer:
        `Summary of the last **${slice.length} completed meeting${slice.length === 1 ? '' : 's'}**:\n\n` +
        slice
          .map(
            (m, i) =>
              `**${i + 1}. ${m.title}** (${formatShortDate(m.date)}) [W${i + 1}]\n${m.summary}\n` +
              (m.decisions.length ? `- *Key decisions:* ${m.decisions.slice(0, 2).join('; ')}` : '')
          )
          .join('\n\n'),
      sources,
    };
  }

  // 2. "What did Alex Morgan say about AI strategy?"
  if (/alex\s+morgan/.test(q)) {
    const stratMatches = completed.filter(
      (m) =>
        m.participants.some((p) => p.toLowerCase().includes('alex morgan')) &&
        (m.transcript.toLowerCase().includes('alex morgan') || m.notes.toLowerCase().includes('alex morgan'))
    );
    const lines: string[] = [];
    const sources: string[] = [];
    stratMatches.forEach((m, i) => {
      const quoted = m.transcript
        .split('\n')
        .filter((l) => l.toLowerCase().startsWith('alex morgan:'))
        .map((l) => l.replace(/^alex morgan:\s*/i, '').trim());
      if (quoted.length > 0) {
        sources.push(`[${m.title} · ${m.date}] Alex Morgan: ${quoted.join(' ')}`);
        lines.push(`**${m.title}** (${formatShortDate(m.date)}) [W${i + 1}]:\n${quoted.map((t) => `> "${t}"`).join('\n')}`);
      }
    });
    if (lines.length > 0) {
      return {
        answer: `Here is what **Alex Morgan** (Director of AI Strategy) said in the workspace transcripts:\n\n${lines.join('\n\n')}`,
        sources,
      };
    }
  }

  // 3. "What did we promise Sarah Chen?"
  if (/sarah\s+chen/.test(q)) {
    const promiseTasks = tasks.filter(
      (t) =>
        t.owner.toLowerCase().includes('sarah chen') ||
        t.title.toLowerCase().includes('sarah chen') ||
        t.description.toLowerCase().includes('sarah chen')
    );
    const promiseCommitments = completed.flatMap((m) =>
      m.commitments
        .filter((c) => c.toLowerCase().includes('sarah chen'))
        .map((c) => ({ text: c, meeting: m }))
    );
    if (promiseTasks.length > 0 || promiseCommitments.length > 0) {
      const sources = [
        ...promiseCommitments.map((p) => `[${p.meeting.title} · ${p.meeting.date}] ${p.text}`),
        ...promiseTasks.map((t) => `[Task · ${t.done ? 'Completed' : 'Open'}] ${t.title} (due ${t.due || 'unscheduled'})`),
      ];
      return {
        answer:
          `Commitments and promises involving **Sarah Chen** (Program Manager):\n\n` +
          (promiseCommitments.length
            ? `**From meeting records:**\n${promiseCommitments.map((p, i) => `- ${p.text} (*${p.meeting.title}*) [W${i + 1}]`).join('\n')}\n\n`
            : '') +
          (promiseTasks.length
            ? `**Tracked tasks:**\n${promiseTasks
                .map((t) => `- **${t.done ? 'Done' : t.status.replace('_', ' ')}**: *${t.title}*${t.due ? ` (due ${formatShortDate(t.due)})` : ''}`)
                .join('\n')}`
            : ''),
        sources,
      };
    }
  }

  // 4. "Who owns the pilot security review?"
  if (/pilot\s+security|security\s+review|threat\s+model/.test(q)) {
    const secTask = tasks.find((t) => /security review|threat model/i.test(t.title));
    if (secTask) {
      const linked = meetings.find((m) => m.id === secTask.meetingId);
      const isOverdue = !secTask.done && Boolean(secTask.due && secTask.due < today);
      const sources = [
        `[Task${isOverdue ? ' · Overdue' : ''}] ${secTask.title} — Owner: ${secTask.owner} (${secTask.status.replace('_', ' ')}, ${secTask.priority} priority${secTask.due ? `, due ${secTask.due}` : ''})`,
        ...(linked ? [`[${linked.title} · ${linked.date}] ${linked.decisions.filter((d) => /security|threat/i.test(d)).join(' ')}`] : []),
      ];
      return {
        answer:
          `**${secTask.owner}** owns **${secTask.title}** [W1].\n\n` +
          `- **Status:** ${secTask.status.replace('_', ' ')} · **${secTask.priority} priority**${isOverdue ? ' · **Overdue**' : ''}\n` +
          `- **Due date:** ${secTask.due ? formatShortDate(secTask.due) : 'Unscheduled'}\n` +
          (secTask.description ? `- **Details:** ${secTask.description}` : ''),
        sources,
      };
    }
  }

  // 5. "Which tasks are overdue?"
  if (/\boverdue\b/.test(q)) {
    if (overdueTasks.length === 0) {
      return {
        answer: 'There are currently **0 overdue tasks** in this workspace.',
        sources: [],
      };
    }
    const sources = overdueTasks.map(
      (t) => `[Task · Overdue] ${t.title} — ${t.owner || 'Unassigned'} (${t.status.replace('_', ' ')}, ${t.priority} priority, due ${t.due})`
    );
    return {
      answer:
        `There are **${overdueTasks.length} overdue task${overdueTasks.length === 1 ? '' : 's'}** requiring immediate attention:\n\n` +
        overdueTasks
          .map(
            (t, i) =>
              `${i + 1}. **${t.owner || 'Unassigned'}** — *${t.title}* (${t.priority} priority, ${t.status.replace('_', ' ')}, due **${formatShortDate(t.due)}**) [W${i + 1}]`
          )
          .join('\n'),
      sources,
    };
  }

  // 6. "What decisions were made in the architecture review?"
  if (/architecture\s+review|decisions.*architecture|architecture.*decisions/.test(q)) {
    const arch = completed.find((m) => m.title.toLowerCase().includes('architecture'));
    if (arch) {
      const sources = arch.decisions.map((d) => `[${arch.title} · ${arch.date}] ${d}`);
      return {
        answer:
          `Decisions recorded in **${arch.title}** (${formatShortDate(arch.date)}):\n\n` +
          arch.decisions.map((d, i) => `- ${d} [W${i + 1}]`).join('\n'),
        sources,
      };
    }
  }

  // 7. "What are the unresolved risks?"
  if (/risk|concern|unresolved|blocker/.test(q)) {
    const risks = completed.flatMap((m) => m.concerns.map((c) => ({ text: c, meeting: m })));
    if (risks.length > 0) {
      const sources = risks.slice(0, 12).map((r) => `[Risk · ${r.meeting.title}] ${r.text}`);
      return {
        answer:
          `Unresolved risks and concerns tracked across completed meetings:\n\n` +
          risks.slice(0, 10).map((r, i) => `- ${r.text} (*${r.meeting.title}*) [W${i + 1}]`).join('\n') +
          (overdueTasks.length > 0
            ? `\n\n**Currently overdue gates:**\n${overdueTasks.map((t) => `- **${t.owner}** — ${t.title} (due ${formatShortDate(t.due)})`).join('\n')}`
            : ''),
        sources,
      };
    }
  }

  // 8. "What should we discuss in the upcoming meeting?"
  if (/upcoming|should we discuss|next meeting/.test(q) && upcoming.length > 0) {
    const nextM = upcoming[0];
    const highOpen = openTasks.filter((t) => t.priority === 'high');
    const sources = [
      `[Upcoming · ${nextM.title} · ${nextM.date}] Agenda: ${nextM.agenda.replace(/\n+/g, ' ')}`,
      ...highOpen.slice(0, 5).map((t) => `[High-priority Task] ${t.title} — ${t.owner || 'Unassigned'}`),
    ];
    return {
      answer:
        `For **${nextM.title}** (${formatShortDate(nextM.date)}${nextM.time ? ' at ' + nextM.time : ''}) [W1]:\n\n` +
        `**Agenda on record:**\n${nextM.agenda || '(none listed)'}\n\n` +
        (overdueTasks.length
          ? `**Overdue items to close first:**\n${overdueTasks.map((t) => `- **${t.owner || 'Unassigned'}** — ${t.title} (due ${formatShortDate(t.due)})`).join('\n')}\n\n`
          : '') +
        (highOpen.length
          ? `**High-priority open gates:**\n${highOpen.map((t) => `- ${t.title} — ${t.owner || 'Unassigned'}`).join('\n')}`
          : ''),
      sources,
    };
  }

  // 9. Previous meeting
  if (/previous|last|recent/.test(q) && completed.length > 0) {
    const m = completed[0];
    const src = `[${m.title} · ${m.date}] ${m.summary}`;
    return {
      answer:
        `Most recent completed meeting: **${m.title}** (${formatShortDate(m.date)}) with **${m.participants.join(', ')}** [W1].\n\n` +
        `${m.summary}\n\n` +
        (m.decisions.length ? `**Decisions:**\n${m.decisions.map((d) => `- ${d}`).join('\n')}\n\n` : '') +
        (m.commitments.length ? `**Commitments:**\n${m.commitments.map((c) => `- ${c}`).join('\n')}` : ''),
      sources: [src],
    };
  }

  // 10. Commitments / pending tasks
  if (/pending|who is responsible|owner|task|commitment|microsoft/.test(q) && openTasks.length > 0) {
    const sources = openTasks.slice(0, 12).map(
      (t) => `[Task] ${t.title} — ${t.owner || 'Unassigned'} (${t.status.replace('_', ' ')}, ${t.priority} priority${t.due ? `, due ${t.due}` : ''})`
    );
    return {
      answer:
        `There are **${openTasks.length} pending commitment${openTasks.length === 1 ? '' : 's'}** (${overdueTasks.length} overdue) in this workspace:\n\n` +
        openTasks
          .slice(0, 12)
          .map((t, i) => {
            const overdue = t.due && t.due < today ? ' · **Overdue**' : '';
            return `${i + 1}. **${t.owner || 'Unassigned'}** — *${t.title}* (${t.status.replace('_', ' ')}, ${t.priority}${t.due ? `, due ${formatShortDate(t.due)}` : ''}${overdue}) [W${i + 1}]`;
          })
          .join('\n'),
      sources,
    };
  }

  // Generic ranked workspace fallback
  const hits = searchWorkspaceMemories(buildWorkspaceMemoryRecords(meetings, tasks), question, 6);
  const sources = hits.map((h) => `[${h.category} · ${h.sourceMeetingTitle}] ${h.text}`);
  return {
    answer: hits.length
      ? `Here are the most relevant records found in your workspace:\n\n` +
        hits.map((h, i) => `- **${h.category}** (*${h.sourceMeetingTitle}*): ${h.text} [W${i + 1}]`).join('\n')
      : 'No matching records were found in the current workspace.',
    sources,
  };
}
