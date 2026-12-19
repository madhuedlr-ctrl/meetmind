import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import { api } from '../lib/api';
import { listMeetings, listRecallLogs, listTasks, logRecall, markMeetingRetained } from '../lib/firestore';
import {
  buildWorkspaceMemoryRecords,
  searchWorkspaceMemories,
  WORKSPACE_MEMORY_CATEGORIES,
  type WorkspaceMemoryCategory,
  type WorkspaceMemoryRecord,
} from '../lib/local-memory';
import { formatShortDate, formatTimestamp } from '../lib/dates';
import type { AppPage, Meeting, MemoryItem, RecallLog, Task } from '../shared/types';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Select,
  SkeletonRows,
  Textarea,
  useToast,
} from '../components/ui';

type MemTab = 'workspace' | 'recall' | 'browse' | 'documents' | 'history';

export function MemoryPage({ onNavigate }: { onNavigate?: (page: AppPage, meetingId?: string) => void }) {
  const { user, workspace } = useAuth();
  const { notify } = useToast();
  const [tab, setTab] = useState<MemTab>('workspace');
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loadingWs, setLoadingWs] = useState(true);
  const [wsSearch, setWsSearch] = useState('');
  const [wsCategory, setWsCategory] = useState<'all' | WorkspaceMemoryCategory>('all');
  const [selectedRecord, setSelectedRecord] = useState<WorkspaceMemoryRecord | null>(null);
  const [syncingCloud, setSyncingCloud] = useState(false);

  const [query, setQuery] = useState('');
  const [recallItems, setRecallItems] = useState<MemoryItem[] | null>(null);
  const [recallFallback, setRecallFallback] = useState<WorkspaceMemoryRecord[] | null>(null);
  const [cloudNotice, setCloudNotice] = useState('');

  const [note, setNote] = useState('');
  const [noteContext, setNoteContext] = useState('manual');
  const [browseItems, setBrowseItems] = useState<MemoryItem[] | null>(null);
  const [browseType, setBrowseType] = useState('');
  const [browseQ, setBrowseQ] = useState('');
  const [docs, setDocs] = useState<Array<{ id: string; raw: unknown }> | null>(null);
  const [docToDelete, setDocToDelete] = useState<string | null>(null);
  const [history, setHistory] = useState<RecallLog[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const loadWorkspaceData = async () => {
    if (!user) return;
    setLoadingWs(true);
    try {
      const [ms, ts, hs] = await Promise.all([
        listMeetings(user.uid, workspace),
        listTasks(user.uid, workspace),
        listRecallLogs(user.uid, workspace).catch(() => [] as RecallLog[]),
      ]);
      setMeetings(ms);
      setTasks(ts);
      setHistory(hs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workspace records.');
    } finally {
      setLoadingWs(false);
    }
  };

  useEffect(() => {
    loadWorkspaceData();
  }, [user?.uid, workspace]);

  const workspaceRecords = useMemo(
    () => buildWorkspaceMemoryRecords(meetings, tasks),
    [meetings, tasks]
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<WorkspaceMemoryCategory, number>();
    for (const r of workspaceRecords) {
      counts.set(r.category, (counts.get(r.category) || 0) + 1);
    }
    return counts;
  }, [workspaceRecords]);

  const filteredWorkspaceRecords = useMemo(() => {
    const byCat =
      wsCategory === 'all'
        ? workspaceRecords
        : workspaceRecords.filter((r) => r.category === wsCategory);
    if (!wsSearch.trim()) return byCat;
    return searchWorkspaceMemories(byCat, wsSearch, 100);
  }, [workspaceRecords, wsCategory, wsSearch]);

  const runRecall = async () => {
    if (!user || !query.trim()) return;
    setBusy('recall');
    setError('');
    setCloudNotice('');
    setRecallFallback(null);
    const trimmed = query.trim();

    try {
      const res = await api.recallMemory(workspace, trimmed);
      setRecallItems(res.items);
      await logRecall(user.uid, workspace, trimmed, res.items.length);
      listRecallLogs(user.uid, workspace).then(setHistory).catch(() => {});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Hindsight Cloud recall unavailable.';
      setCloudNotice(`Hindsight Cloud unavailable (${msg}). Showing ranked matches from persistent workspace records instead.`);
      setRecallItems([]);
      const localHits = searchWorkspaceMemories(workspaceRecords, trimmed, 12);
      setRecallFallback(localHits);
      await logRecall(user.uid, workspace, trimmed, localHits.length).catch(() => {});
      listRecallLogs(user.uid, workspace).then(setHistory).catch(() => {});
    } finally {
      setBusy('');
    }
  };

  const runSyncToHindsight = async () => {
    if (!user) return;
    const completed = meetings.filter((m) => m.status === 'completed' && (m.summary || m.notes));
    if (completed.length === 0) {
      notify('info', 'No completed meetings available to sync.');
      return;
    }
    setSyncingCloud(true);
    setError('');
    let synced = 0;
    try {
      for (const m of completed) {
        const res = await api.retainMeeting(m.id, {
          workspace,
          title: m.title,
          client: m.client,
          date: m.date,
          summary: m.summary,
          notes: m.notes,
          decisions: m.decisions,
          concerns: m.concerns,
          commitments: m.commitments,
        });
        await markMeetingRetained(user.uid, m.id, true, res.documentId);
        synced++;
      }
      notify('success', `Synced ${synced} meeting${synced === 1 ? '' : 's'} to Hindsight Cloud.`);
      await loadWorkspaceData();
    } catch (err) {
      setError(
        err instanceof Error
          ? `Hindsight Cloud sync stopped after ${synced} meeting${synced === 1 ? '' : 's'}: ${err.message}`
          : 'Could not sync meetings to Hindsight Cloud.'
      );
    } finally {
      setSyncingCloud(false);
    }
  };

  const runRetain = async () => {
    if (!note.trim()) return;
    setBusy('retain');
    setError('');
    try {
      await api.retainManualMemory(workspace, note.trim(), noteContext.trim() || 'manual');
      setNote('');
      notify('success', 'Note retained in your isolated Hindsight memory bank.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to retain note.');
    } finally {
      setBusy('');
    }
  };

  const loadBrowse = async () => {
    setBusy('browse');
    setError('');
    try {
      const res = await api.listMemories(workspace, {
        q: browseQ.trim() || undefined,
        type: browseType || undefined,
        limit: 100,
      });
      setBrowseItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not list Hindsight memories.');
    } finally {
      setBusy('');
    }
  };

  const loadDocs = async () => {
    setBusy('docs');
    setError('');
    try {
      const raw = await api.listMemoryDocuments(workspace);
      const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
      const arr = Array.isArray(raw)
        ? raw
        : Array.isArray(record?.items)
          ? record.items
          : Array.isArray(record?.documents)
            ? record.documents
            : [];
      setDocs(
        arr.map((item, idx) => {
          const obj = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
          return {
            id: typeof obj.id === 'string' ? obj.id : typeof obj.document_id === 'string' ? obj.document_id : `doc-${idx}`,
            raw: item,
          };
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not list Hindsight documents.');
    } finally {
      setBusy('');
    }
  };

  const handleDeleteDoc = async () => {
    if (!docToDelete) return;
    setBusy('deleteDoc');
    try {
      await api.deleteMemoryDocument(workspace, docToDelete);
      setDocs((prev) => (prev ? prev.filter((d) => d.id !== docToDelete) : null));
      notify('success', `Deleted document "${docToDelete}" and its derived memories.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete document.');
    } finally {
      setBusy('');
      setDocToDelete(null);
    }
  };

  const retainedCount = meetings.filter((m) => m.retained).length;

  return (
    <div className="space-y-6">
      <div className="surface-panel rounded-xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6 text-xs">
          <span>
            <span className="text-[#93ABA9]">Workspace records: </span>
            <span className="font-mono font-semibold text-[#EEF4F3] tabular-nums">{workspaceRecords.length}</span>
          </span>
          <span>
            <span className="text-[#93ABA9]">Synced to Hindsight Cloud: </span>
            <span className="font-mono font-semibold text-[#14D6BA] tabular-nums">
              {retainedCount} / {meetings.filter((m) => m.status === 'completed').length} completed meetings
            </span>
          </span>
        </div>
        <Button variant="secondary" size="sm" onClick={runSyncToHindsight} disabled={syncingCloud || meetings.length === 0}>
          <RefreshCw className={`w-3.5 h-3.5 ${syncingCloud ? 'animate-spin' : ''}`} />
          {syncingCloud ? 'Syncing…' : 'Sync to Hindsight Cloud'}
        </Button>
      </div>

      <div className="flex items-center gap-1 border-b border-[rgba(154,204,200,0.12)] overflow-x-auto">
        {(
          [
            ['workspace', `Stored Memories (${workspaceRecords.length})`],
            ['recall', 'Recall & Retain'],
            ['browse', 'Hindsight Cloud Units'],
            ['documents', 'Source Documents'],
            ['history', `Recall History (${history.length})`],
          ] as Array<[MemTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setTab(key);
              setError('');
            }}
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

      <ErrorBanner message={error} />

      {tab === 'workspace' && (
        <div className="space-y-4">
          <div className="surface-panel rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="w-4 h-4 text-[#688280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={wsSearch}
                  onChange={(e) => setWsSearch(e.target.value)}
                  placeholder="Search decisions, commitments, requirements, stakeholders, deadlines…"
                  className="w-full bg-[#061313] border border-[rgba(154,204,200,0.18)] rounded-lg pl-9 pr-3 py-2 text-sm text-[#EEF4F3] min-h-[40px]"
                />
              </div>
              <Select
                aria-label="Filter memory category"
                value={wsCategory}
                onChange={(e) => setWsCategory(e.target.value as 'all' | WorkspaceMemoryCategory)}
                className="w-56"
              >
                <option value="all">All categories ({workspaceRecords.length})</option>
                {WORKSPACE_MEMORY_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat} ({categoryCounts.get(cat) || 0})
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setWsCategory('all')}
                className={`px-2.5 py-1 rounded-md text-xs transition-colors ${
                  wsCategory === 'all' ? 'bg-[#143232] text-[#EEF4F3]' : 'text-[#93ABA9] hover:text-[#EEF4F3] hover:bg-[#102828]'
                }`}
              >
                All
              </button>
              {WORKSPACE_MEMORY_CATEGORIES.map((cat) => {
                const count = categoryCounts.get(cat) || 0;
                if (count === 0) return null;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setWsCategory(cat)}
                    className={`px-2.5 py-1 rounded-md text-xs transition-colors ${
                      wsCategory === cat ? 'bg-[#143232] text-[#EEF4F3]' : 'text-[#93ABA9] hover:text-[#EEF4F3] hover:bg-[#102828]'
                    }`}
                  >
                    {cat} <span className="font-mono text-[#688280]">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="surface-panel rounded-xl px-6">
            {loadingWs ? (
              <SkeletonRows count={5} />
            ) : filteredWorkspaceRecords.length > 0 ? (
              <div className="divide-y divide-[rgba(154,204,200,0.08)]">
                {filteredWorkspaceRecords.map((rec) => {
                  const srcMeeting = rec.sourceMeetingId ? meetings.find((m) => m.id === rec.sourceMeetingId) : undefined;
                  return (
                    <div key={rec.id} className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono">
                          <span className="text-[#14D6BA] font-medium">{rec.category}</span>
                          <span className="text-[#688280]">·</span>
                          <span className="text-[#93ABA9]">{rec.sourceMeetingTitle}</span>
                          {rec.sourceDate && (
                            <>
                              <span className="text-[#688280]">·</span>
                              <span className="text-[#688280] tabular-nums">{formatShortDate(rec.sourceDate)}</span>
                            </>
                          )}
                          <span className="text-[#688280]">·</span>
                          <span className={srcMeeting?.retained ? 'text-[#14D6BA]' : srcMeeting?.status === 'completed' ? 'text-[#F59E0B]' : 'text-[#688280]'}>
                            {srcMeeting?.retained ? 'Hindsight synced' : srcMeeting?.status === 'completed' ? 'Pending sync' : 'Workspace record'}
                          </span>
                        </div>
                        <p className="text-sm text-[#EEF4F3] leading-relaxed">{rec.text}</p>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => setSelectedRecord(rec)} className="shrink-0">
                        Details
                      </Button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                title="No matching workspace records"
                description={
                  workspaceRecords.length === 0
                    ? 'Add meetings or load the Microsoft — Client Workspace in Settings to populate organizational memory.'
                    : 'Clear your search query or select a different category.'
                }
              />
            )}
          </div>
        </div>
      )}

      {tab === 'recall' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 surface-panel rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-[#EEF4F3]">Search cloud & workspace memory</h3>
            <div className="flex gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#688280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && runRecall()}
                  placeholder="What decisions were made about the project architecture?"
                  className="w-full bg-[#061313] border border-[rgba(154,204,200,0.18)] rounded-lg pl-9 pr-3 py-2 text-sm text-[#EEF4F3] min-h-[40px]"
                />
              </div>
              <Button onClick={runRecall} disabled={busy === 'recall' || !query.trim()}>
                {busy === 'recall' ? 'Searching…' : 'Recall'}
              </Button>
            </div>

            {cloudNotice && (
              <div className="rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-3.5 py-2.5 text-xs text-[#FCD34D] leading-relaxed">
                {cloudNotice}
              </div>
            )}

            {recallItems && recallItems.length > 0 && (
              <div className="divide-y divide-[rgba(154,204,200,0.08)] pt-2">
                {recallItems.map((item, i) => (
                  <div key={item.id || i} className="py-3.5">
                    <p className="text-xs font-mono text-[#14D6BA] mb-1">
                      [M{i + 1}] · Hindsight Cloud {item.type ? `· ${item.type}` : ''} {item.documentId ? `· ${item.documentId}` : ''}
                    </p>
                    <p className="text-sm text-[#EEF4F3] leading-relaxed">{item.text}</p>
                  </div>
                ))}
              </div>
            )}

            {recallFallback && recallFallback.length > 0 && (
              <div className="divide-y divide-[rgba(154,204,200,0.08)] pt-2">
                {recallFallback.map((item, i) => (
                  <div key={item.id} className="py-3.5">
                    <p className="text-xs font-mono text-[#93ABA9] mb-1">
                      [W{i + 1}] · Workspace record · {item.category} · {item.sourceMeetingTitle}
                    </p>
                    <p className="text-sm text-[#EEF4F3] leading-relaxed">{item.text}</p>
                  </div>
                ))}
              </div>
            )}

            {recallItems && recallItems.length === 0 && (!recallFallback || recallFallback.length === 0) && (
              <EmptyState
                title="No matching memories"
                description="Retain a completed meeting or add a manual note to populate your isolated Hindsight bank."
              />
            )}
          </div>

          <div className="lg:col-span-5 surface-panel rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-[#EEF4F3]">Retain a manual note to Hindsight Cloud</h3>
            <Textarea
              label="Context label"
              value={noteContext}
              onChange={(e) => setNoteContext(e.target.value)}
              className="min-h-[40px]"
              rows={1}
            />
            <Textarea
              label="Fact or commitment to remember"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Example: Microsoft approved $180K Phase 1 budget with weekly Tuesday checkpoints."
              className="min-h-[120px]"
            />
            <Button onClick={runRetain} disabled={busy === 'retain' || !note.trim()}>
              {busy === 'retain' ? 'Retaining…' : 'Retain to memory'}
            </Button>
            <p className="text-xs text-[#688280]">
              Writes directly to your isolated {workspace} bank derived from HINDSIGHT_BANK_ID. Retaining a note also initializes the bank if it returns 404 on first read.
            </p>
          </div>
        </div>
      )}

      {tab === 'browse' && (
        <div className="surface-panel rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-medium text-[#93ABA9] mb-1.5">Search filter</label>
              <input
                value={browseQ}
                onChange={(e) => setBrowseQ(e.target.value)}
                placeholder="Optional text match"
                className="w-full bg-[#061313] border border-[rgba(154,204,200,0.18)] rounded-lg px-3 py-2 text-sm text-[#EEF4F3] min-h-[40px]"
              />
            </div>
            <Select label="Memory type" value={browseType} onChange={(e) => setBrowseType(e.target.value)} className="w-44">
              <option value="">All types</option>
              <option value="world">World facts</option>
              <option value="experience">Experience</option>
              <option value="observation">Observations</option>
            </Select>
            <Button onClick={loadBrowse} disabled={busy === 'browse'}>
              {busy === 'browse' ? 'Loading…' : 'Load from Hindsight'}
            </Button>
          </div>

          {browseItems ? (
            browseItems.length > 0 ? (
              <div className="divide-y divide-[rgba(154,204,200,0.08)]">
                {browseItems.map((m, i) => (
                  <div key={m.id || i} className="py-3.5">
                    <p className="text-xs font-mono text-[#93ABA9] mb-1">
                      {m.type || 'memory'} {m.documentId ? `· ${m.documentId}` : ''} {m.createdAt ? `· ${m.createdAt}` : ''}
                    </p>
                    <p className="text-sm text-[#EEF4F3] leading-relaxed">{m.text}</p>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="No stored memories" description="This workspace bank currently has zero memory units." />
            )
          ) : (
            <EmptyState
              title="Browse your Hindsight Cloud bank"
              description="Click 'Load from Hindsight' to fetch live cloud memory units scoped to your verified account."
            />
          )}
        </div>
      )}

      {tab === 'documents' && (
        <div className="surface-panel rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#EEF4F3]">Hindsight Cloud source documents</h3>
              <p className="text-xs text-[#93ABA9]">Deleting a document cascade-deletes all derived memories in Hindsight.</p>
            </div>
            <Button onClick={loadDocs} disabled={busy === 'docs'}>
              {busy === 'docs' ? 'Loading…' : 'Load documents'}
            </Button>
          </div>
          {docs ? (
            docs.length > 0 ? (
              <div className="divide-y divide-[rgba(154,204,200,0.08)]">
                {docs.map((d) => (
                  <div key={d.id} className="py-3 flex items-center justify-between gap-4">
                    <span className="font-mono text-xs text-[#EEF4F3] truncate">{d.id}</span>
                    <Button variant="danger" size="sm" onClick={() => setDocToDelete(d.id)}>
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="No source documents" description="Documents appear here once meetings are retained to Hindsight Cloud." />
            )
          ) : (
            <EmptyState title="Load source documents" description="Query Hindsight Cloud for documents linked to this workspace." />
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="surface-panel rounded-xl px-6 py-4">
          {history.length > 0 ? (
            <div className="divide-y divide-[rgba(154,204,200,0.08)]">
              {history.map((log) => (
                <div key={log.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm text-[#EEF4F3]">{log.query}</p>
                    <p className="text-xs text-[#93ABA9] font-mono tabular-nums">
                      {log.count} result{log.count === 1 ? '' : 's'} · {formatTimestamp(log.createdAt) || 'Saved'}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setQuery(log.query);
                      setTab('recall');
                    }}
                  >
                    Reuse
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="No recall history yet" description="Queries executed in Search & Recall are logged here for quick reuse." />
          )}
        </div>
      )}

      {selectedRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-xl bg-[#0B1E1E] border border-[rgba(154,204,200,0.2)] p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-mono text-[#14D6BA]">{selectedRecord.category}</p>
                <h3 className="text-base font-semibold text-[#EEF4F3] mt-1">{selectedRecord.sourceMeetingTitle}</h3>
              </div>
              <span className="text-[11px] font-mono text-[#93ABA9] shrink-0">Workspace record</span>
            </div>
            <p className="text-sm text-[#EEF4F3] leading-relaxed bg-[#061313] border border-[rgba(154,204,200,0.12)] rounded-lg p-4">
              {selectedRecord.text}
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs font-mono text-[#93ABA9]">
              <div>
                <span className="text-[#688280] block">Client</span>
                {selectedRecord.client}
              </div>
              <div>
                <span className="text-[#688280] block">Source date</span>
                {selectedRecord.sourceDate ? formatShortDate(selectedRecord.sourceDate) : 'Not dated'}
              </div>
              {selectedRecord.owner && (
                <div>
                  <span className="text-[#688280] block">Owner</span>
                  {selectedRecord.owner}
                </div>
              )}
              <div>
                <span className="text-[#688280] block">Hindsight sync</span>
                {meetings.find((m) => m.id === selectedRecord.sourceMeetingId)?.retained
                  ? 'Hindsight synced'
                  : meetings.find((m) => m.id === selectedRecord.sourceMeetingId)?.status === 'completed'
                    ? 'Pending sync (use Sync to Hindsight Cloud)'
                    : 'Workspace record'}
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              {selectedRecord.sourceMeetingId && onNavigate && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const mId = selectedRecord.sourceMeetingId;
                    setSelectedRecord(null);
                    onNavigate('meetings', mId);
                  }}
                >
                  Open source meeting
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => setSelectedRecord(null)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(docToDelete)}
        title="Delete memory document?"
        description={`Deleting "${docToDelete}" permanently removes the document and all memory units derived from it in Hindsight Cloud.`}
        confirmLabel="Delete document"
        destructive
        busy={busy === 'deleteDoc'}
        onConfirm={handleDeleteDoc}
        onCancel={() => setDocToDelete(null)}
      />
    </div>
  );
}
