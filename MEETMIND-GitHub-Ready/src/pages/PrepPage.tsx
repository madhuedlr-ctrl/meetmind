import { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import { api, ApiError } from '../lib/api';
import { listBriefs, listMeetings, listTasks, saveBrief } from '../lib/firestore';
import { buildLocalPreparationBrief, buildWorkspaceContextStrings } from '../lib/local-memory';
import { formatShortDate } from '../lib/dates';
import type { Brief, Meeting, Task } from '../shared/types';
import {
  Button,
  EmptyState,
  ErrorBanner,
  MarkdownView,
  Select,
  SkeletonRows,
  Textarea,
  useToast,
} from '../components/ui';

export function PrepPage({ initialMeetingId }: { initialMeetingId?: string }) {
  const { user, profile, workspace } = useAuth();
  const { notify } = useToast();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [briefs, setBriefs] = useState<Brief[]>([]);
  const [selectedId, setSelectedId] = useState(initialMeetingId || '');
  const [activeBrief, setActiveBrief] = useState<Brief | null>(null);
  const [highlightedMem, setHighlightedMem] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [draftContent, setDraftContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const [ms, ts, bs] = await Promise.all([
        listMeetings(user.uid, workspace),
        listTasks(user.uid, workspace),
        listBriefs(user.uid, workspace),
      ]);
      setMeetings(ms);
      setTasks(ts);
      setBriefs(bs);
      const targetId = initialMeetingId || selectedId || ms.find((m) => m.status === 'upcoming')?.id || ms[0]?.id || '';
      setSelectedId(targetId);
      const saved = bs.find((b) => b.meetingId === targetId) || null;
      setActiveBrief(saved);
      setDraftContent(saved?.content || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load preparation data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.uid, workspace, initialMeetingId]);

  const handleSelect = (meetingId: string) => {
    setSelectedId(meetingId);
    setEditing(false);
    setHighlightedMem(null);
    const saved = briefs.find((b) => b.meetingId === meetingId) || null;
    setActiveBrief(saved);
    setDraftContent(saved?.content || '');
  };

  const handleGenerate = async () => {
    if (!user || !selectedId) return;
    const meeting = meetings.find((m) => m.id === selectedId);
    if (!meeting) return;
    setBusy(true);
    setError('');
    try {
      const openTasks = tasks
        .filter((t) => !t.done)
        .map((t) => ({ title: t.title, due: t.due, owner: t.owner, priority: t.priority }));
      const useMemory = profile?.memoryOn ?? true;
      const contextQuery = `${meeting.client} ${meeting.title} ${meeting.agenda} decisions commitments concerns deadlines`.trim();
      const pastMeetings = meetings.filter((m) => m.id !== meeting.id);
      const workspaceContext = useMemory
        ? buildWorkspaceContextStrings(pastMeetings, tasks, contextQuery, 20)
        : [];

      const res = await api.generateBrief({
        workspace,
        useMemory,
        meeting: {
          id: meeting.id,
          title: meeting.title,
          client: meeting.client,
          date: meeting.date,
          time: meeting.time,
          participants: meeting.participants,
          agenda: meeting.agenda,
          notes: meeting.notes,
        },
        openTasks,
        workspaceContext,
      });

      const combinedSources = [
        ...res.memories.map((m) => `[Hindsight Cloud] ${m}`),
        ...(res.workspaceSources || []).map((w) => w),
      ];

      const saved = await saveBrief(user.uid, workspace, {
        meetingId: meeting.id,
        meetingTitle: meeting.title,
        content: res.brief,
        memories: combinedSources.slice(0, 40),
        memoryError: res.memoryError || '',
        model: res.model,
      });
      setBriefs((prev) => [...prev.filter((b) => b.meetingId !== meeting.id), saved]);
      setActiveBrief(saved);
      setDraftContent(saved.content);
      setEditing(false);
      notify('success', 'Brief generated and saved.');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'GROQ_NOT_CONFIGURED') {
        const local = buildLocalPreparationBrief(meeting, meetings, tasks);
        const saved = await saveBrief(user.uid, workspace, {
          meetingId: meeting.id,
          meetingTitle: meeting.title,
          content: local.content,
          memories: local.sourceItems,
          memoryError: 'GROQ_API_KEY is not configured. Brief assembled directly from persistent workspace records.',
          model: 'workspace-records',
        });
        setBriefs((prev) => [...prev.filter((b) => b.meetingId !== meeting.id), saved]);
        setActiveBrief(saved);
        setDraftContent(saved.content);
        setEditing(false);
        notify('info', 'Brief assembled from persistent workspace records (Groq not configured).');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to generate brief.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!user || !activeBrief) return;
    setBusy(true);
    try {
      const updated = await saveBrief(user.uid, workspace, {
        meetingId: activeBrief.meetingId,
        meetingTitle: activeBrief.meetingTitle,
        content: draftContent,
        memories: activeBrief.memories,
        memoryError: activeBrief.memoryError,
        model: activeBrief.model,
      });
      setBriefs((prev) => [...prev.filter((b) => b.meetingId !== updated.meetingId), updated]);
      setActiveBrief(updated);
      setEditing(false);
      notify('success', 'Brief edits saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save edits.');
    } finally {
      setBusy(false);
    }
  };

  const handleExport = () => {
    if (!activeBrief) return;
    const blob = new Blob([activeBrief.content], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meetmind-brief-${activeBrief.meetingId}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (loading) {
    return (
      <div className="surface-panel rounded-xl p-6">
        <SkeletonRows count={4} />
      </div>
    );
  }

  const isLocalModel = activeBrief?.model === 'workspace-records';
  const cloudSources = (activeBrief?.memories || []).filter((m) => m.startsWith('[Hindsight Cloud]'));
  const workspaceSources = (activeBrief?.memories || []).filter((m) => !m.startsWith('[Hindsight Cloud]'));

  return (
    <div className="space-y-6">
      <div className="surface-panel rounded-xl p-6 flex flex-col md:flex-row md:items-end justify-between gap-4 no-print">
        <div className="flex-1 max-w-xl">
          <Select
            label="Meeting"
            value={selectedId}
            onChange={(e) => handleSelect(e.target.value)}
          >
            <option value="">Choose a meeting</option>
            {meetings.some((m) => m.status === 'upcoming') && (
              <optgroup label="Upcoming meetings">
                {meetings
                  .filter((m) => m.status === 'upcoming')
                  .sort((a, b) => a.date.localeCompare(b.date))
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {formatShortDate(m.date)} · {m.title} {m.client ? `(${m.client})` : ''}
                    </option>
                  ))}
              </optgroup>
            )}
            {meetings.some((m) => m.status !== 'upcoming') && (
              <optgroup label="Previous meetings">
                {meetings
                  .filter((m) => m.status !== 'upcoming')
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {formatShortDate(m.date)} · {m.title} {m.client ? `(${m.client})` : ''}
                    </option>
                  ))}
              </optgroup>
            )}
          </Select>
          <p className="mt-1.5 text-xs text-[#688280]">
            Grounds briefs in previous meeting records and, when connected, Hindsight Cloud memory ({(profile?.memoryOn ?? true) ? 'memory recall enabled' : 'memory recall disabled'}).
          </p>
        </div>

        <Button onClick={handleGenerate} disabled={!selectedId || busy}>
          {busy ? 'Generating brief…' : activeBrief ? 'Regenerate brief' : 'Generate brief'}
        </Button>
      </div>

      <ErrorBanner message={error} onRetry={load} />

      {!activeBrief ? (
        <div className="surface-panel rounded-xl">
          <EmptyState
            title={meetings.length === 0 ? 'No meetings yet' : 'No brief saved for this meeting'}
            description={
              meetings.length === 0
                ? 'Create a meeting first, then generate a preparation brief grounded in previous meetings and open commitments.'
                : 'Generate a structured brief to retrieve prior meeting context, open commitments, participant roles, questions, and risks.'
            }
          />
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 surface-panel rounded-xl p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-[rgba(154,204,200,0.12)]">
              <div>
                <h3 className="text-base font-semibold text-[#EEF4F3]">{activeBrief.meetingTitle || 'Preparation brief'}</h3>
                <p className="text-xs text-[#688280] font-mono">
                  {isLocalModel
                    ? 'Assembled from verified workspace records · Suggestions labeled inline'
                    : `Saved in Firestore · ${activeBrief.model || 'Groq'} · Suggestions labeled inline`}
                </p>
              </div>
              <div className="flex items-center gap-2 no-print">
                <Button variant="secondary" size="sm" onClick={() => setEditing((v) => !v)}>
                  {editing ? 'Preview' : 'Edit'}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => window.print()}>
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </Button>
                <Button variant="ghost" size="sm" onClick={handleExport}>
                  <Download className="w-3.5 h-3.5" />
                  Export
                </Button>
              </div>
            </div>

            {editing ? (
              <div className="space-y-4">
                <Textarea
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  className="min-h-[420px] font-mono text-xs"
                />
                <div className="flex items-center gap-3">
                  <Button onClick={handleSaveEdit} disabled={busy}>
                    Save brief edits
                  </Button>
                  <Button variant="ghost" onClick={() => { setDraftContent(activeBrief.content); setEditing(false); }}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <MarkdownView
                content={activeBrief.content}
                onCitationClick={(idx) => setHighlightedMem(idx)}
              />
            )}
          </div>

          <aside className="lg:col-span-4 surface-panel rounded-xl p-6 space-y-5 lg:sticky lg:top-20">
            <div>
              <h3 className="text-sm font-semibold text-[#EEF4F3]">
                Retrieved context & sources ({activeBrief.memories.length})
              </h3>
              <p className="mt-1 text-xs text-[#688280]">
                Cloud memories and persistent workspace records are clearly separated from AI suggestions.
              </p>
            </div>

            {activeBrief.memoryError && (
              <div className="rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-3 py-2.5 text-xs text-[#FCD34D] leading-relaxed">
                {activeBrief.memoryError}
              </div>
            )}

            {cloudSources.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#14D6BA]">
                  Hindsight Cloud ([M])
                </p>
                <div className="divide-y divide-[rgba(154,204,200,0.08)]">
                  {cloudSources.map((mem, i) => {
                    const num = i + 1;
                    return (
                      <div
                        key={`c-${num}`}
                        className={`py-2.5 rounded-md ${highlightedMem === num ? 'bg-[#14D6BA]/10 px-2 -mx-2' : ''}`}
                      >
                        <p className="font-mono text-xs text-[#14D6BA] mb-0.5">[M{num}]</p>
                        <p className="text-xs text-[#D6E4E3] leading-relaxed">{mem.replace(/^\[Hindsight Cloud\]\s*/, '')}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {workspaceSources.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#93ABA9]">
                  Workspace records ([W])
                </p>
                <div className="divide-y divide-[rgba(154,204,200,0.08)]">
                  {workspaceSources.map((mem, i) => {
                    const num = i + 1;
                    return (
                      <div
                        key={`w-${num}`}
                        className={`py-2.5 rounded-md ${highlightedMem === num ? 'bg-[#14D6BA]/10 px-2 -mx-2' : ''}`}
                      >
                        <p className="font-mono text-xs text-[#93ABA9] mb-0.5">[W{num}]</p>
                        <p className="text-xs text-[#D6E4E3] leading-relaxed">{mem}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeBrief.memories.length === 0 && !activeBrief.memoryError && (
              <p className="text-xs text-[#93ABA9] leading-relaxed">
                No previous context matched this meeting yet. Complete prior meetings or retain notes to ground future briefs.
              </p>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
