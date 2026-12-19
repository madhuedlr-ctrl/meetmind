import React, { useEffect, useState } from 'react';
import { Columns3, List, Plus, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import { createTask, deleteTask, listMeetings, listTasks, updateTask } from '../lib/firestore';
import { formatShortDate, formatTimestamp, todayLocalISO } from '../lib/dates';
import type { AppPage, Meeting, Task, TaskPriority, TaskStatus } from '../shared/types';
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

type FilterMode = 'all' | 'open' | 'in_progress' | 'done' | 'overdue';
type SortMode = 'due' | 'priority' | 'status' | 'created';
type ViewMode = 'list' | 'board';

function priorityRank(p: TaskPriority) {
  if (p === 'high') return 0;
  if (p === 'medium') return 1;
  return 2;
}

function statusRank(s: TaskStatus) {
  if (s === 'in_progress') return 0;
  if (s === 'open') return 1;
  return 2;
}

function createdMs(t: Task): number {
  return (t.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
}

export function TasksPage({ onNavigate }: { onNavigate: (page: AppPage, meetingId?: string) => void }) {
  const { user, workspace } = useAuth();
  const { notify } = useToast();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all');
  const [clientFilter, setClientFilter] = useState('all');
  const [ownerFilter, setOwnerFilter] = useState('all');
  const [sortBy, setSortBy] = useState<SortMode>('due');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [creating, setCreating] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    title: '',
    description: '',
    owner: '',
    due: '',
    priority: 'medium' as TaskPriority,
    meetingId: '',
  });

  const load = async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const [ts, ms] = await Promise.all([listTasks(user.uid, workspace), listMeetings(user.uid, workspace)]);
      setTasks(ts);
      setMeetings(ms);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load tasks.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.uid, workspace]);

  const today = todayLocalISO();
  const meetingMap = new Map(meetings.map((m) => [m.id, m]));
  const clientOf = (t: Task) => (t.meetingId ? meetingMap.get(t.meetingId)?.client || '' : '');

  const clients = Array.from(new Set(tasks.map(clientOf).filter(Boolean))).sort();
  const owners = Array.from(new Set(tasks.map((t) => t.owner.trim()).filter(Boolean))).sort();

  const filtered = tasks
    .filter((t) => {
      if (viewMode === 'list') {
        if (filter === 'open' && (t.done || t.status === 'in_progress')) return false;
        if (filter === 'in_progress' && (t.done || t.status !== 'in_progress')) return false;
        if (filter === 'done' && !t.done) return false;
        if (filter === 'overdue' && (t.done || !t.due || t.due >= today)) return false;
      }
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (clientFilter !== 'all' && clientOf(t) !== clientFilter) return false;
      if (ownerFilter !== 'all' && t.owner.trim() !== ownerFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          t.title.toLowerCase().includes(q) ||
          t.owner.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          clientOf(t).toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'priority') {
        return Number(a.done) - Number(b.done) || priorityRank(a.priority) - priorityRank(b.priority) || (a.due || '9999').localeCompare(b.due || '9999');
      }
      if (sortBy === 'status') {
        return statusRank(a.status) - statusRank(b.status) || (a.due || '9999').localeCompare(b.due || '9999');
      }
      if (sortBy === 'created') {
        return createdMs(b) - createdMs(a);
      }
      return Number(a.done) - Number(b.done) || (a.due || '9999').localeCompare(b.due || '9999');
    });

  const handleStatusChange = async (task: Task, status: TaskStatus) => {
    if (!user) return;
    try {
      await updateTask(user.uid, task.id, { status, done: status === 'done' });
      notify('success', `Moved "${task.title}" to ${status.replace('_', ' ')}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update task status.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !form.title.trim()) return;
    setBusy(true);
    try {
      await createTask(user.uid, workspace, {
        title: form.title,
        description: form.description,
        owner: form.owner,
        due: form.due,
        priority: form.priority,
        meetingId: form.meetingId || undefined,
      });
      setForm({ title: '', description: '', owner: '', due: '', priority: 'medium', meetingId: '' });
      setCreating(false);
      notify('success', 'Task created.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create task.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !editingTask) return;
    setBusy(true);
    try {
      await updateTask(user.uid, editingTask.id, {
        title: editingTask.title,
        description: editingTask.description,
        owner: editingTask.owner,
        due: editingTask.due,
        priority: editingTask.priority,
        status: editingTask.status,
        meetingId: editingTask.meetingId || '',
      });
      setEditingTask(null);
      notify('success', 'Task updated.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update task.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!user || !deleteTarget) return;
    setBusy(true);
    try {
      await deleteTask(user.uid, deleteTarget.id);
      setDeleteTarget(null);
      notify('success', 'Task deleted.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete task.');
    } finally {
      setBusy(false);
    }
  };

  const boardColumns: Array<{ status: TaskStatus; label: string; accent: string }> = [
    { status: 'open', label: 'Open', accent: 'text-[#38BDF8]' },
    { status: 'in_progress', label: 'In progress', accent: 'text-[#14D6BA]' },
    { status: 'done', label: 'Completed', accent: 'text-[#22C55E]' },
  ];

  return (
    <div className="space-y-6">
      {/* Controls bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-[#688280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, owner, or client"
              className="w-full bg-[#0B1E1E] border border-[rgba(154,204,200,0.18)] rounded-lg pl-9 pr-3 py-2 text-sm text-[#EEF4F3] min-h-[40px]"
            />
          </div>

          <Select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | TaskPriority)}
            className="w-36"
          >
            <option value="all">All priorities</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </Select>

          {clients.length > 0 && (
            <Select aria-label="Filter by client" value={clientFilter} onChange={(e) => setClientFilter(e.target.value)} className="w-36">
              <option value="all">All clients</option>
              {clients.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          )}

          {owners.length > 0 && (
            <Select aria-label="Filter by owner" value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)} className="w-40">
              <option value="all">All owners</option>
              {owners.map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </Select>
          )}

          <Select aria-label="Sort tasks" value={sortBy} onChange={(e) => setSortBy(e.target.value as SortMode)} className="w-40">
            <option value="due">Sort: Due date</option>
            <option value="priority">Sort: Priority</option>
            <option value="status">Sort: Status</option>
            <option value="created">Sort: Created</option>
          </Select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center p-1 rounded-lg bg-[#0B1E1E] border border-[rgba(154,204,200,0.14)]">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                viewMode === 'list' ? 'bg-[#143232] text-[#EEF4F3]' : 'text-[#93ABA9] hover:text-[#EEF4F3]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => setViewMode('board')}
              aria-label="Board view"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                viewMode === 'board' ? 'bg-[#143232] text-[#EEF4F3]' : 'text-[#93ABA9] hover:text-[#EEF4F3]'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              Board
            </button>
          </div>
          <Button onClick={() => setCreating((v) => !v)}>
            <Plus className="w-4 h-4" />
            New task
          </Button>
        </div>
      </div>

      {viewMode === 'list' && (
        <div className="inline-flex items-center p-1 rounded-lg bg-[#0B1E1E] border border-[rgba(154,204,200,0.14)] overflow-x-auto">
          {(['all', 'open', 'in_progress', 'overdue', 'done'] as FilterMode[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === f ? 'bg-[#143232] text-[#EEF4F3]' : 'text-[#93ABA9] hover:text-[#EEF4F3]'
              }`}
            >
              {f === 'in_progress' ? 'In progress' : f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
      )}

      <ErrorBanner message={error} onRetry={load} />

      {creating && (
        <form onSubmit={handleCreate} className="surface-panel rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-[#EEF4F3]">Add commitment or follow-up</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Field label="Title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Send weekly status report" />
            <Field label="Owner" value={form.owner} onChange={(e) => setForm({ ...form, owner: e.target.value })} placeholder="Sarah Chen" />
            <Field label="Due date" type="date" value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} />
            <Select label="Priority" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as TaskPriority })}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </Select>
            <Select label="Source meeting (optional)" value={form.meetingId} onChange={(e) => setForm({ ...form, meetingId: e.target.value })} className="sm:col-span-2">
              <option value="">None</option>
              {meetings.map((m) => (
                <option key={m.id} value={m.id}>
                  {formatShortDate(m.date)} · {m.title} {m.client ? `(${m.client})` : ''}
                </option>
              ))}
            </Select>
          </div>
          <Textarea label="Description (optional)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="min-h-[80px]" />
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Create task'}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setCreating(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="surface-panel rounded-xl px-6">
          <SkeletonRows count={4} />
        </div>
      ) : viewMode === 'board' ? (
        <div className="grid lg:grid-cols-3 gap-5 items-start">
          {boardColumns.map((col) => {
            const colTasks = filtered.filter((t) => (t.done ? 'done' : t.status) === col.status);
            return (
              <div key={col.status} className="surface-panel rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between px-1 pb-2 border-b border-[rgba(154,204,200,0.1)]">
                  <h3 className={`text-sm font-semibold ${col.accent}`}>{col.label}</h3>
                  <span className="text-xs font-mono text-[#93ABA9] tabular-nums">{colTasks.length}</span>
                </div>
                {colTasks.length > 0 ? (
                  <div className="space-y-3">
                    {colTasks.map((t) => {
                      const isOverdue = Boolean(!t.done && t.due && t.due < today);
                      const linkedMeeting = t.meetingId ? meetingMap.get(t.meetingId) : undefined;
                      return (
                        <div key={t.id} className="rounded-lg bg-[#061313] border border-[rgba(154,204,200,0.14)] p-3.5 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <p className={`text-sm font-medium leading-snug ${t.done ? 'line-through text-[#688280]' : 'text-[#EEF4F3]'}`}>
                              {t.title}
                            </p>
                            {isOverdue && <span className="text-[10px] font-semibold text-[#EF4444] shrink-0">Overdue</span>}
                          </div>
                          {t.description && <p className="text-xs text-[#93ABA9] line-clamp-2">{t.description}</p>}
                          <div className="text-[11px] font-mono text-[#93ABA9] space-y-1">
                            <p>{t.owner || 'Unassigned'} · {linkedMeeting?.client || 'General'}</p>
                            <p>
                              <span className={t.priority === 'high' ? 'text-[#F59E0B]' : 'text-[#93ABA9]'}>{t.priority}</span> ·{' '}
                              {t.due ? formatShortDate(t.due) : 'No due date'}
                            </p>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[rgba(154,204,200,0.08)]">
                            <select
                              aria-label={`Change status for ${t.title}`}
                              value={t.done ? 'done' : t.status}
                              onChange={(e) => handleStatusChange(t, e.target.value as TaskStatus)}
                              className="bg-[#0B1E1E] border border-[rgba(154,204,200,0.18)] rounded px-2 py-1 text-[11px] text-[#EEF4F3]"
                            >
                              <option value="open">Open</option>
                              <option value="in_progress">In progress</option>
                              <option value="done">Done</option>
                            </select>
                            <div className="flex items-center gap-1.5">
                              <button type="button" onClick={() => setEditingTask(t)} className="text-[11px] text-[#14D6BA] hover:underline">
                                Edit
                              </button>
                              <button type="button" onClick={() => setDeleteTarget(t)} className="text-[11px] text-[#EF4444] hover:underline">
                                Delete
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-[#688280] py-6 text-center">No tasks in {col.label.toLowerCase()}.</p>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="surface-panel rounded-xl px-6">
          {filtered.length > 0 ? (
            <div className="divide-y divide-[rgba(154,204,200,0.08)]">
              {filtered.map((t) => {
                const isOverdue = Boolean(!t.done && t.due && t.due < today);
                const linkedMeeting = t.meetingId ? meetingMap.get(t.meetingId) : undefined;
                const createdStr = formatTimestamp(t.createdAt) || (linkedMeeting?.date ? formatShortDate(linkedMeeting.date) : '');
                return (
                  <div key={t.id} className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={t.done}
                        aria-label={`Mark ${t.title} complete`}
                        onChange={() => handleStatusChange(t, t.done ? 'open' : 'done')}
                        className="mt-1 w-4 h-4 accent-[#14D6BA] cursor-pointer shrink-0"
                      />
                      <div className="min-w-0">
                        <p className={`text-sm font-medium ${t.done ? 'line-through text-[#688280]' : 'text-[#EEF4F3]'}`}>
                          {t.title}
                        </p>
                        {t.description && <p className="mt-0.5 text-xs text-[#93ABA9] line-clamp-2">{t.description}</p>}
                        <p className="mt-1 text-xs text-[#93ABA9] font-mono tabular-nums flex flex-wrap items-center gap-x-2">
                          <span>{t.owner || 'Unassigned'}</span>
                          {linkedMeeting?.client && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{linkedMeeting.client}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{t.due ? formatShortDate(t.due) : 'No due date'}</span>
                          <span aria-hidden="true">·</span>
                          <span className={t.priority === 'high' ? 'text-[#F59E0B]' : 'text-[#93ABA9]'}>
                            {t.priority} priority
                          </span>
                          {t.ai && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#14D6BA]">AI extracted</span>
                            </>
                          )}
                          {isOverdue && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#EF4444] font-medium">Overdue</span>
                            </>
                          )}
                          {createdStr && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#688280]">Created {createdStr}</span>
                            </>
                          )}
                          {linkedMeeting && (
                            <>
                              <span aria-hidden="true">·</span>
                              <button
                                type="button"
                                onClick={() => onNavigate('meetings', linkedMeeting.id)}
                                className="text-[#14D6BA] hover:underline"
                              >
                                {linkedMeeting.title}
                              </button>
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        aria-label={`Status for ${t.title}`}
                        value={t.done ? 'done' : t.status}
                        onChange={(e) => handleStatusChange(t, e.target.value as TaskStatus)}
                        className="bg-[#061313] border border-[rgba(154,204,200,0.18)] rounded-md px-2 py-1.5 text-xs text-[#EEF4F3]"
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In progress</option>
                        <option value="done">Done</option>
                      </select>
                      <Button variant="secondary" size="sm" onClick={() => setEditingTask(t)}>
                        Edit
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => setDeleteTarget(t)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState
              title="No tasks match"
              description="Create a task manually or extract action items from a meeting transcript."
            />
          )}
        </div>
      )}

      {/* Edit Task Modal */}
      {editingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4" role="dialog" aria-modal="true">
          <form onSubmit={handleSaveEdit} className="w-full max-w-lg rounded-xl bg-[#0B1E1E] border border-[rgba(154,204,200,0.2)] p-6 space-y-4">
            <h3 className="text-lg font-semibold text-[#EEF4F3]">Edit task</h3>
            <Field label="Title" required value={editingTask.title} onChange={(e) => setEditingTask({ ...editingTask, title: e.target.value })} />
            <Textarea label="Description" value={editingTask.description} onChange={(e) => setEditingTask({ ...editingTask, description: e.target.value })} className="min-h-[90px]" />
            <div className="grid grid-cols-2 gap-4">
              <Field label="Owner" value={editingTask.owner} onChange={(e) => setEditingTask({ ...editingTask, owner: e.target.value })} />
              <Field label="Due date" type="date" value={editingTask.due} onChange={(e) => setEditingTask({ ...editingTask, due: e.target.value })} />
              <Select label="Priority" value={editingTask.priority} onChange={(e) => setEditingTask({ ...editingTask, priority: e.target.value as TaskPriority })}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </Select>
              <Select label="Status" value={editingTask.status} onChange={(e) => setEditingTask({ ...editingTask, status: e.target.value as TaskStatus, done: e.target.value === 'done' })}>
                <option value="open">Open</option>
                <option value="in_progress">In progress</option>
                <option value="done">Done</option>
              </Select>
            </div>
            <Select
              label="Linked meeting"
              value={editingTask.meetingId || ''}
              onChange={(e) => setEditingTask({ ...editingTask, meetingId: e.target.value })}
            >
              <option value="">None</option>
              {meetings.map((m) => (
                <option key={m.id} value={m.id}>
                  {formatShortDate(m.date)} · {m.title} {m.client ? `(${m.client})` : ''}
                </option>
              ))}
            </Select>
            <div className="flex items-center justify-end gap-3 pt-2">
              <Button type="button" variant="ghost" onClick={() => setEditingTask(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Saving…' : 'Save changes'}
              </Button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete task?"
        description={`Remove "${deleteTarget?.title || ''}" permanently?`}
        confirmLabel="Delete task"
        destructive
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
