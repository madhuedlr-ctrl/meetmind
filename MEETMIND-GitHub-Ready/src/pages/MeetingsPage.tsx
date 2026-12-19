import React, { useEffect, useState } from 'react';
import { ArrowLeft, Copy, Plus, Search, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import { api } from '../lib/api';
import {
  commitMeetingExtraction,
  createMeeting,
  deleteMeetingCascade,
  listMeetings,
  listTasks,
  markMeetingRetained,
  syncMicrosoftWorkspace,
  updateMeeting,
} from '../lib/firestore';
import { MICROSOFT_WORKSPACE_LABEL } from '../lib/workspace-data';
import { formatShortDate, todayLocalISO } from '../lib/dates';
import type { AppPage, ExtractionResult, Meeting, MeetingStatus, Task } from '../shared/types';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Field,
  Select,
  SkeletonRows,
  Textarea,
  useToast,
} from '../components/ui';

type StatusFilter = 'all' | MeetingStatus;

export function MeetingsPage({
  onNavigate,
  initialMeetingId,
}: {
  onNavigate: (page: AppPage, meetingId?: string) => void;
  initialMeetingId?: string;
}) {
  const { user, workspace } = useAuth();
  const { notify } = useToast();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [clientFilter, setClientFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(initialMeetingId || null);
  const [creating, setCreating] = useState(false);

  const [form, setForm] = useState({
    title: '',
    client: '',
    date: todayLocalISO(),
    time: '10:00',
    participants: '',
    agenda: '',
    status: 'upcoming' as MeetingStatus,
  });
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');
  const [loadingMs, setLoadingMs] = useState(false);

  const handleLoadMicrosoft = async () => {
    if (!user) return;
    setLoadingMs(true);
    setError('');
    try {
      const res = await syncMicrosoftWorkspace(user.uid, 'load', workspace);
      notify('success', `Loaded ${MICROSOFT_WORKSPACE_LABEL} (${res.created} records added).`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load Microsoft workspace data.');
    } finally {
      setLoadingMs(false);
    }
  };

  const load = async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      setMeetings(await listMeetings(user.uid, workspace));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load meetings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSelectedId(initialMeetingId || null);
  }, [initialMeetingId]);

  useEffect(() => {
    load();
  }, [user?.uid, workspace]);

  const clients = Array.from(new Set(meetings.map((m) => m.client.trim()).filter(Boolean))).sort();

  const filtered = meetings.filter((m) => {
    if (statusFilter !== 'all' && m.status !== statusFilter) return false;
    if (clientFilter !== 'all' && m.client.trim() !== clientFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        m.title.toLowerCase().includes(q) ||
        m.client.toLowerCase().includes(q) ||
        m.participants.some((p) => p.toLowerCase().includes(q)) ||
        m.summary.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!form.title.trim() || !form.date) {
      setFormErr('Title and date are required.');
      return;
    }
    setSaving(true);
    setFormErr('');
    try {
      const created = await createMeeting(user.uid, workspace, {
        title: form.title,
        client: form.client,
        date: form.date,
        time: form.time,
        status: form.status,
        participants: form.participants.split(',').map((s) => s.trim()).filter(Boolean),
        agenda: form.agenda,
      });
      setCreating(false);
      setForm({ title: '', client: '', date: todayLocalISO(), time: '10:00', participants: '', agenda: '', status: 'upcoming' });
      notify('success', `Created "${created.title}".`);
      await load();
      setSelectedId(created.id);
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Failed to create meeting.');
    } finally {
      setSaving(false);
    }
  };

  if (selectedId) {
    const meeting = meetings.find((m) => m.id === selectedId);
    if (meeting) {
      return (
        <MeetingDetail
          meeting={meeting}
          onBack={() => {
            setSelectedId(null);
            load();
          }}
          onChanged={load}
          onNavigate={onNavigate}
        />
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#688280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, client, or participant"
              aria-label="Search meetings"
              className="w-full bg-[#0B1E1E] border border-[rgba(154,204,200,0.18)] rounded-lg pl-9 pr-3 py-2 text-sm text-[#EEF4F3] placeholder:text-[#688280] min-h-[40px]"
            />
          </div>

          <div className="inline-flex items-center p-1 rounded-lg bg-[#0B1E1E] border border-[rgba(154,204,200,0.14)]">
            {(['all', 'upcoming', 'completed', 'cancelled'] as StatusFilter[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                  statusFilter === s
                    ? 'bg-[#143232] text-[#EEF4F3]'
                    : 'text-[#93ABA9] hover:text-[#EEF4F3]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          {clients.length > 0 && (
            <Select
              aria-label="Filter by client"
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              className="w-44"
            >
              <option value="all">All clients</option>
              {clients.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          )}
        </div>

        <Button onClick={() => setCreating((v) => !v)}>
          <Plus className="w-4 h-4" />
          New meeting
        </Button>
      </div>

      <ErrorBanner message={error} onRetry={load} />

      {creating && (
        <form onSubmit={handleCreate} className="surface-panel rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-[#EEF4F3]">Schedule or log a meeting</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Field label="Title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Quarterly delivery review" />
            <Field label="Client / Account" value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })} placeholder="Acme Corp" />
            <Select label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as MeetingStatus })}>
              <option value="upcoming">Upcoming</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </Select>
            <Field label="Date" type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            <Field label="Time" type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} />
            <Field label="Participants (comma separated)" value={form.participants} onChange={(e) => setForm({ ...form, participants: e.target.value })} placeholder="Alex Morgan, Elena Park" />
          </div>
          <Field label="Agenda" value={form.agenda} onChange={(e) => setForm({ ...form, agenda: e.target.value })} placeholder="Scope, timeline, risks, and next steps" />
          <ErrorBanner message={formErr} />
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save meeting'}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setCreating(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      <div className="surface-panel rounded-xl px-6">
        {loading ? (
          <SkeletonRows count={4} />
        ) : filtered.length > 0 ? (
          <div className="divide-y divide-[rgba(154,204,200,0.08)]">
            {filtered.map((m) => (
              <div
                key={m.id}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#102828]/40 -mx-6 px-6 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => setSelectedId(m.id)}
                    className="text-left text-sm font-semibold text-[#EEF4F3] hover:text-[#14D6BA] transition-colors truncate block max-w-full"
                  >
                    {m.title}
                  </button>
                  <p className="mt-1 text-xs text-[#93ABA9] font-mono tabular-nums flex flex-wrap items-center gap-x-2">
                    <span>{m.client || 'No client'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatShortDate(m.date)} {m.time}</span>
                    <span aria-hidden="true">·</span>
                    <span className={m.status === 'completed' ? 'text-[#22C55E]' : m.status === 'cancelled' ? 'text-[#EF4444]' : 'text-[#F59E0B]'}>
                      {m.status}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={m.retained ? 'text-[#14D6BA]' : 'text-[#688280]'}>
                      {m.retained ? 'Hindsight synced' : 'Workspace record'}
                    </span>
                  </p>
                  {m.participants.length > 0 && (
                    <p className="mt-1 text-xs text-[#688280] truncate">
                      Participants ({m.participants.length}): {m.participants.slice(0, 4).join(', ')}
                      {m.participants.length > 4 ? ` +${m.participants.length - 4} more` : ''}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button variant="secondary" size="sm" onClick={() => setSelectedId(m.id)}>
                    Open
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => onNavigate('prep', m.id)}>
                    Brief
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            title="No meetings found"
            description={
              meetings.length === 0
                ? `Schedule or log your first meeting, or load ${MICROSOFT_WORKSPACE_LABEL} to explore interconnected meeting history.`
                : 'Adjust your search or status filter to view matching meetings.'
            }
            action={
              meetings.length === 0 ? (
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <Button onClick={() => setCreating(true)}>New meeting</Button>
                  {workspace === 'live' && (
                    <Button variant="secondary" onClick={handleLoadMicrosoft} disabled={loadingMs}>
                      {loadingMs ? 'Loading…' : `Load ${MICROSOFT_WORKSPACE_LABEL}`}
                    </Button>
                  )}
                </div>
              ) : undefined
            }
          />
        )}
      </div>
    </div>
  );
}

type DetailTab = 'overview' | 'transcript' | 'outcomes' | 'followup';

function MeetingDetail({
  meeting,
  onBack,
  onChanged,
  onNavigate,
}: {
  meeting: Meeting;
  onBack: () => void;
  onChanged: () => void;
  onNavigate: (page: AppPage, meetingId?: string) => void;
}) {
  const { user, workspace } = useAuth();
  const { notify } = useToast();
  const [tab, setTab] = useState<DetailTab>('overview');
  const [linkedTasks, setLinkedTasks] = useState<Task[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmRecommit, setConfirmRecommit] = useState(false);
  const [busy, setBusy] = useState('');
  const [actionErr, setActionErr] = useState('');

  // Editable meeting metadata
  const [meta, setMeta] = useState({
    title: meeting.title,
    client: meeting.client,
    date: meeting.date,
    time: meeting.time,
    status: meeting.status,
    participants: meeting.participants.join(', '),
    agenda: meeting.agenda,
    notes: meeting.notes,
  });
  const [transcript, setTranscript] = useState(meeting.transcript);
  const [extraction, setExtraction] = useState<ExtractionResult | null>(null);
  const [createTasksOnCommit, setCreateTasksOnCommit] = useState(true);
  const [retainOnCommit, setRetainOnCommit] = useState(true);
  const [followup, setFollowup] = useState(meeting.followupDraft || '');

  useEffect(() => {
    setMeta({
      title: meeting.title,
      client: meeting.client,
      date: meeting.date,
      time: meeting.time,
      status: meeting.status,
      participants: meeting.participants.join(', '),
      agenda: meeting.agenda,
      notes: meeting.notes,
    });
    setTranscript(meeting.transcript);
    setFollowup(meeting.followupDraft || '');
  }, [meeting]);

  useEffect(() => {
    if (!user) return;
    listTasks(user.uid, workspace)
      .then((ts) => setLinkedTasks(ts.filter((t) => t.meetingId === meeting.id)))
      .catch(() => {});
  }, [user?.uid, workspace, meeting.id]);

  const saveMeta = async () => {
    if (!user) return;
    if (!meta.title.trim() || !meta.date) {
      setActionErr('Title and date are required.');
      return;
    }
    setBusy('save');
    setActionErr('');
    try {
      await updateMeeting(user.uid, meeting.id, {
        title: meta.title,
        client: meta.client,
        date: meta.date,
        time: meta.time,
        status: meta.status,
        participants: meta.participants.split(',').map((s) => s.trim()).filter(Boolean),
        agenda: meta.agenda,
        notes: meta.notes,
      });
      notify('success', 'Meeting details saved.');
      onChanged();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setBusy('');
    }
  };

  const saveTranscriptOnly = async () => {
    if (!user) return;
    setBusy('saveTr');
    setActionErr('');
    try {
      await updateMeeting(user.uid, meeting.id, { transcript });
      notify('success', 'Transcript saved.');
      onChanged();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Failed to save transcript.');
    } finally {
      setBusy('');
    }
  };

  const runExtract = async () => {
    if (!user) return;
    if (!transcript.trim()) {
      setActionErr('Paste or upload a transcript before running extraction.');
      return;
    }
    setBusy('extract');
    setActionErr('');
    try {
      await updateMeeting(user.uid, meeting.id, { transcript });
      const res = await api.extractMeeting(meeting.id, transcript);
      setExtraction({
        summary: res.summary,
        topics: res.topics,
        decisions: res.decisions,
        concerns: res.concerns,
        commitments: res.commitments,
        actionItems: res.actionItems,
      });
      notify('success', `Extracted structured intelligence with ${res.model}.`);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Extraction failed.');
    } finally {
      setBusy('');
    }
  };

  const runCommit = async (forceTasks: boolean) => {
    if (!user || !extraction) return;
    setBusy('commit');
    setActionErr('');
    try {
      const createdTasks = await commitMeetingExtraction(
        user.uid,
        workspace,
        meeting.id,
        extraction,
        forceTasks
      );

      let retainNote = '';
      if (retainOnCommit) {
        try {
          const retained = await api.retainMeeting(meeting.id, {
            workspace,
            title: meta.title,
            client: meta.client,
            date: meta.date,
            summary: extraction.summary,
            notes: meta.notes,
            decisions: extraction.decisions,
            concerns: extraction.concerns,
            commitments: extraction.commitments,
          });
          await markMeetingRetained(user.uid, meeting.id, true, retained.documentId);
          retainNote = ' Retained in Hindsight Cloud.';
        } catch (retErr) {
          retainNote = ` Saved locally; Hindsight retain failed: ${retErr instanceof Error ? retErr.message : 'error'}`;
          notify('info', retainNote.trim());
        }
      }

      setExtraction(null);
      setConfirmRecommit(false);
      notify(
        'success',
        `Committed summary & ${createdTasks} task${createdTasks === 1 ? '' : 's'}.${retainNote}`
      );
      onChanged();
      setTab('outcomes');
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Could not commit extraction.');
    } finally {
      setBusy('');
    }
  };

  const runRetain = async () => {
    if (!user) return;
    setBusy('retain');
    setActionErr('');
    try {
      const retained = await api.retainMeeting(meeting.id, {
        workspace,
        title: meeting.title,
        client: meeting.client,
        date: meeting.date,
        summary: meeting.summary,
        notes: meeting.notes,
        decisions: meeting.decisions,
        concerns: meeting.concerns,
        commitments: meeting.commitments,
      });
      await markMeetingRetained(user.uid, meeting.id, true, retained.documentId);
      notify('success', 'Meeting retained in your isolated Hindsight memory bank.');
      onChanged();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Failed to retain meeting in Hindsight.');
    } finally {
      setBusy('');
    }
  };

  const runDraftFollowup = async () => {
    if (!user) return;
    setBusy('followup');
    setActionErr('');
    try {
      const res = await api.draftFollowup({
        title: meeting.title,
        client: meeting.client,
        date: meeting.date,
        summary: meeting.summary || meeting.notes,
        decisions: meeting.decisions,
        commitments: meeting.commitments,
        tasks: linkedTasks.map((t) => `${t.title}${t.due ? ` (due ${t.due})` : ''}`),
      });
      setFollowup(res.draft);
      await updateMeeting(user.uid, meeting.id, { followupDraft: res.draft });
      notify('success', 'Follow-up email drafted and saved.');
      onChanged();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Failed to draft follow-up.');
    } finally {
      setBusy('');
    }
  };

  const handleDelete = async () => {
    if (!user) return;
    setBusy('delete');
    try {
      if (meeting.retained) {
        try {
          await api.deleteMeetingMemory(meeting.id, workspace);
        } catch {
          // Proceed with Firestore deletion even if remote Hindsight key is currently missing/offline.
        }
      }
      await deleteMeetingCascade(user.uid, meeting.id);
      notify('success', 'Meeting and linked tasks deleted.');
      onBack();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Failed to delete meeting.');
    } finally {
      setBusy('');
      setConfirmDelete(false);
    }
  };

  const lines = (arr: string[]) => arr.join('\n');
  const parseLines = (v: string) => v.split('\n').map((s) => s.trim()).filter(Boolean);

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Button variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" />
            All meetings
          </Button>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[#EEF4F3] truncate">{meeting.title}</h2>
            <p className="text-xs text-[#93ABA9] font-mono tabular-nums">
              {meeting.client || 'No client'} · {formatShortDate(meeting.date)} {meeting.time} ·{' '}
              <span className={meeting.retained ? 'text-[#14D6BA]' : 'text-[#688280]'}>
                {meeting.retained ? 'Hindsight synced' : 'Workspace record'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button variant="secondary" size="sm" onClick={() => onNavigate('prep', meeting.id)}>
            Generate brief
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={runRetain}
            disabled={busy === 'retain' || (!meeting.summary && !meeting.notes)}
          >
            {busy === 'retain' ? 'Syncing…' : meeting.retained ? 'Re-sync memory' : 'Retain in memory'}
          </Button>
          <Button variant="danger" size="sm" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="w-3.5 h-3.5" />
            Delete
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-[rgba(154,204,200,0.12)] overflow-x-auto">
        {(
          [
            ['overview', 'Details & Notes'],
            ['transcript', 'Transcript & Extraction'],
            ['outcomes', 'Decisions & Commitments'],
            ['followup', 'Follow-up Draft'],
          ] as Array<[DetailTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tab === key
                ? 'border-[#14D6BA] text-[#EEF4F3]'
                : 'border-transparent text-[#93ABA9] hover:text-[#EEF4F3]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <ErrorBanner message={actionErr} />

      {tab === 'overview' && (
        <div className="surface-panel rounded-xl p-6 space-y-5">
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Field label="Title" value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} />
            <Field label="Client / Account" value={meta.client} onChange={(e) => setMeta({ ...meta, client: e.target.value })} />
            <Select label="Status" value={meta.status} onChange={(e) => setMeta({ ...meta, status: e.target.value as MeetingStatus })}>
              <option value="upcoming">Upcoming</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </Select>
            <Field label="Date" type="date" value={meta.date} onChange={(e) => setMeta({ ...meta, date: e.target.value })} />
            <Field label="Time" type="time" value={meta.time} onChange={(e) => setMeta({ ...meta, time: e.target.value })} />
            <Field label="Participants (comma separated)" value={meta.participants} onChange={(e) => setMeta({ ...meta, participants: e.target.value })} />
          </div>
          <Field label="Agenda" value={meta.agenda} onChange={(e) => setMeta({ ...meta, agenda: e.target.value })} />
          <Textarea label="Meeting notes" value={meta.notes} onChange={(e) => setMeta({ ...meta, notes: e.target.value })} className="min-h-[140px]" />
          <div className="flex items-center gap-3">
            <Button onClick={saveMeta} disabled={busy === 'save'}>
              {busy === 'save' ? 'Saving…' : 'Save changes'}
            </Button>
          </div>
        </div>
      )}

      {tab === 'transcript' && (
        <div className="space-y-6">
          <div className="surface-panel rounded-xl p-6 space-y-4">
            <Textarea
              label="Transcript"
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Paste the meeting transcript here…"
              className="min-h-[180px]"
            />
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-[rgba(154,204,200,0.2)] text-[#EEF4F3] hover:bg-[#102828] cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Upload .txt / .md
                <input
                  type="file"
                  accept=".txt,.md"
                  hidden
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) setTranscript(await file.text());
                  }}
                />
              </label>
              <Button variant="secondary" size="sm" onClick={saveTranscriptOnly} disabled={busy === 'saveTr'}>
                {busy === 'saveTr' ? 'Saving…' : 'Save transcript'}
              </Button>
              <Button onClick={runExtract} disabled={busy === 'extract'}>
                {busy === 'extract' ? 'Extracting with Groq…' : 'Extract with Groq'}
              </Button>
            </div>
          </div>

          {extraction && (
            <div className="surface-panel rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-[#EEF4F3]">Review extracted knowledge</h3>
                <span className="text-xs text-[#93ABA9]">Edit before saving to Firestore & Hindsight</span>
              </div>
              <Textarea
                label="Summary"
                value={extraction.summary}
                onChange={(e) => setExtraction({ ...extraction, summary: e.target.value })}
              />
              <div className="grid md:grid-cols-2 gap-4">
                <Textarea
                  label="Topics (one per line)"
                  value={lines(extraction.topics)}
                  onChange={(e) => setExtraction({ ...extraction, topics: parseLines(e.target.value) })}
                />
                <Textarea
                  label="Decisions (one per line)"
                  value={lines(extraction.decisions)}
                  onChange={(e) => setExtraction({ ...extraction, decisions: parseLines(e.target.value) })}
                />
                <Textarea
                  label="Concerns (one per line)"
                  value={lines(extraction.concerns)}
                  onChange={(e) => setExtraction({ ...extraction, concerns: parseLines(e.target.value) })}
                />
                <Textarea
                  label="Commitments (one per line)"
                  value={lines(extraction.commitments)}
                  onChange={(e) => setExtraction({ ...extraction, commitments: parseLines(e.target.value) })}
                />
              </div>

              <div>
                <p className="text-xs font-medium text-[#93ABA9] mb-2">
                  Extracted action items ({extraction.actionItems.length})
                </p>
                {extraction.actionItems.length > 0 ? (
                  <div className="divide-y divide-[rgba(154,204,200,0.08)] border border-[rgba(154,204,200,0.12)] rounded-lg px-4">
                    {extraction.actionItems.map((item, idx) => (
                      <div key={idx} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                        <div className="min-w-0 flex-1">
                          <input
                            value={item.title}
                            onChange={(e) => {
                              const next = [...extraction.actionItems];
                              next[idx] = { ...item, title: e.target.value };
                              setExtraction({ ...extraction, actionItems: next });
                            }}
                            className="w-full bg-transparent text-[#EEF4F3] text-sm focus:bg-[#061313] rounded px-1 py-0.5"
                          />
                          <p className="text-xs text-[#93ABA9] font-mono px-1">
                            {item.owner || 'Unassigned'} · {item.due || 'No due date'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setExtraction({
                              ...extraction,
                              actionItems: extraction.actionItems.filter((_, j) => j !== idx),
                            })
                          }
                          className="text-xs text-[#EF4444] hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#688280]">No action items extracted.</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-6 text-xs text-[#93ABA9]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createTasksOnCommit}
                    onChange={(e) => setCreateTasksOnCommit(e.target.checked)}
                    className="accent-[#14D6BA]"
                  />
                  Create tasks from action items
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={retainOnCommit}
                    onChange={(e) => setRetainOnCommit(e.target.checked)}
                    className="accent-[#14D6BA]"
                  />
                  Retain in Hindsight Cloud memory
                </label>
              </div>

              <div className="flex items-center gap-3">
                <Button
                  disabled={busy === 'commit'}
                  onClick={() => {
                    if (meeting.committedAt && createTasksOnCommit && extraction.actionItems.length > 0) {
                      setConfirmRecommit(true);
                    } else {
                      runCommit(createTasksOnCommit);
                    }
                  }}
                >
                  {busy === 'commit' ? 'Saving…' : 'Commit reviewed extraction'}
                </Button>
                <Button variant="ghost" onClick={() => setExtraction(null)}>
                  Discard
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'outcomes' && (
        <div className="surface-panel rounded-xl p-6 space-y-6">
          <div>
            <h3 className="text-sm font-semibold text-[#EEF4F3] mb-1.5">Summary</h3>
            <p className="text-sm text-[#D6E4E3] leading-relaxed">
              {meeting.summary || 'No summary saved yet. Extract a transcript to populate outcomes.'}
            </p>
          </div>
          <div className="grid md:grid-cols-2 gap-6 pt-4 border-t border-[rgba(154,204,200,0.1)]">
            {[
              ['Topics', meeting.topics],
              ['Decisions', meeting.decisions],
              ['Concerns', meeting.concerns],
              ['Commitments', meeting.commitments],
            ].map(([label, items]) => (
              <div key={label as string}>
                <h4 className="text-xs font-medium text-[#93ABA9] mb-2">{label as string}</h4>
                {(items as string[]).length > 0 ? (
                  <ul className="space-y-1.5 text-sm text-[#EEF4F3] list-disc pl-4">
                    {(items as string[]).map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#688280]">None recorded</p>
                )}
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-[rgba(154,204,200,0.1)]">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-medium text-[#93ABA9]">Linked tasks ({linkedTasks.length})</h4>
              <button type="button" onClick={() => onNavigate('tasks')} className="text-xs text-[#14D6BA] hover:underline">
                Open task manager
              </button>
            </div>
            {linkedTasks.length > 0 ? (
              <div className="divide-y divide-[rgba(154,204,200,0.08)]">
                {linkedTasks.map((t) => (
                  <div key={t.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                    <span className={t.done ? 'line-through text-[#688280]' : 'text-[#EEF4F3]'}>{t.title}</span>
                    <span className="text-xs font-mono text-[#93ABA9] tabular-nums">
                      {t.owner || 'Unassigned'} · {t.due || 'No date'}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#688280]">No linked tasks yet.</p>
            )}
          </div>
        </div>
      )}

      {tab === 'followup' && (
        <div className="surface-panel rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#EEF4F3]">Follow-up email draft</h3>
              <p className="text-xs text-[#93ABA9]">
                Email sending is not configured; copy the draft below to send it from your mail client.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={runDraftFollowup} disabled={busy === 'followup'}>
                {busy === 'followup' ? 'Drafting…' : followup ? 'Regenerate draft' : 'Draft follow-up'}
              </Button>
              {followup && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard.writeText(followup);
                    notify('info', 'Copied draft to clipboard.');
                  }}
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy
                </Button>
              )}
            </div>
          </div>
          <Textarea
            value={followup}
            onChange={(e) => setFollowup(e.target.value)}
            placeholder="Generate a follow-up draft grounded in this meeting's saved summary, decisions, and tasks."
            className="min-h-[240px]"
          />
          {followup && (
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                if (!user) return;
                await updateMeeting(user.uid, meeting.id, { followupDraft: followup });
                notify('success', 'Follow-up draft saved.');
                onChanged();
              }}
            >
              Save draft edits
            </Button>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        title="Delete meeting?"
        description="This permanently deletes the meeting, its linked tasks, and any saved briefs. If retained in Hindsight Cloud, its memory document will also be removed."
        confirmLabel="Delete meeting"
        destructive
        busy={busy === 'delete'}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />

      <ConfirmDialog
        open={confirmRecommit}
        title="This meeting was already committed"
        description="Committing again with task creation enabled may add duplicate tasks. Continue creating tasks, or update only the summary and decisions?"
        confirmLabel="Create tasks anyway"
        busy={busy === 'commit'}
        onConfirm={() => runCommit(true)}
        onCancel={() => runCommit(false)}
      />
    </div>
  );
}
