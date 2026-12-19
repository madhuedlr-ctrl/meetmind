import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Mail, Pencil, Search } from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import { listMeetings, listTasks } from '../lib/firestore';
import { getStakeholderProfile } from '../lib/workspace-data';
import { formatShortDate } from '../lib/dates';
import type { AppPage, Meeting, Task } from '../shared/types';
import { Button, EmptyState, ErrorBanner, Field, Select, SkeletonRows, Textarea, useToast } from '../components/ui';

interface StakeholderOverride {
  role?: string;
  organization?: string;
  department?: string;
  email?: string;
  focus?: string;
}

interface PersonRecord {
  key: string;
  name: string;
  role: string;
  organization: string;
  department: string;
  email: string;
  focus: string;
  relationshipContext: string;
  pendingFollowUps: string;
  isOrg: boolean;
  meetings: Meeting[];
  decisions: Array<{ text: string; meeting: Meeting }>;
  tasks: Task[];
  ownedTasks: Task[];
}

function loadOverrides(uid: string): Record<string, StakeholderOverride> {
  try {
    const raw = localStorage.getItem(`meetmind_people_${uid}`);
    return raw ? (JSON.parse(raw) as Record<string, StakeholderOverride>) : {};
  } catch {
    return {};
  }
}

function saveOverrides(uid: string, map: Record<string, StakeholderOverride>) {
  try {
    localStorage.setItem(`meetmind_people_${uid}`, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function PeoplePage({ onNavigate }: { onNavigate: (page: AppPage, meetingId?: string) => void }) {
  const { user, workspace } = useAuth();
  const { notify } = useToast();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [overrides, setOverrides] = useState<Record<string, StakeholderOverride>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'people' | 'orgs'>('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [editing, setEditing] = useState<PersonRecord | null>(null);
  const [editForm, setEditForm] = useState({ role: '', organization: '', department: '', email: '', focus: '' });

  useEffect(() => {
    if (!user) return;
    setOverrides(loadOverrides(user.uid));
    setLoading(true);
    Promise.all([listMeetings(user.uid, workspace), listTasks(user.uid, workspace)])
      .then(([ms, ts]) => {
        setMeetings(ms);
        setTasks(ts);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load people.'))
      .finally(() => setLoading(false));
  }, [user?.uid, workspace]);

  const people = useMemo<PersonRecord[]>(() => {
    const map = new Map<string, PersonRecord>();
    const addPerson = (rawName: string, meeting: Meeting, isOrg: boolean) => {
      const cleaned = rawName.trim();
      if (!cleaned) return;
      const key = cleaned.toLowerCase();
      const prof = getStakeholderProfile(cleaned);
      const ov = overrides[key];
      let rec = map.get(key);
      if (!rec) {
        rec = {
          key,
          name: prof?.name || cleaned,
          role: ov?.role ?? prof?.role ?? (isOrg ? 'Client Organization' : 'Stakeholder'),
          organization: ov?.organization ?? prof?.organization ?? (isOrg ? cleaned : meeting.client || ''),
          department: ov?.department ?? prof?.department ?? '',
          email: ov?.email ?? prof?.email ?? '',
          focus: ov?.focus ?? prof?.focus ?? '',
          relationshipContext: prof?.relationshipContext ?? '',
          pendingFollowUps: prof?.pendingFollowUps ?? '',
          isOrg,
          meetings: [],
          decisions: [],
          tasks: [],
          ownedTasks: [],
        };
        map.set(key, rec);
      } else if (!isOrg) {
        rec.isOrg = false;
      }
      if (!rec.meetings.some((m) => m.id === meeting.id)) {
        rec.meetings.push(meeting);
        for (const d of meeting.decisions) {
          rec.decisions.push({ text: d, meeting });
        }
      }
    };

    for (const m of meetings) {
      if (m.client && !m.participants.some((p) => p.trim().toLowerCase() === m.client.trim().toLowerCase())) {
        addPerson(m.client, m, true);
      }
      for (const p of m.participants) addPerson(p, m, false);
    }

    for (const rec of map.values()) {
      const mIds = new Set(rec.meetings.map((m) => m.id));
      rec.ownedTasks = tasks.filter((t) => t.owner.trim().toLowerCase() === rec.key);
      rec.tasks = rec.isOrg
        ? tasks.filter((t) => t.meetingId && mIds.has(t.meetingId))
        : rec.ownedTasks;
      rec.meetings.sort((a, b) => b.date.localeCompare(a.date));
    }

    return Array.from(map.values()).sort(
      (a, b) => Number(a.isOrg) - Number(b.isOrg) || b.meetings.length - a.meetings.length || a.name.localeCompare(b.name)
    );
  }, [meetings, tasks, overrides]);

  const departments = Array.from(new Set(people.map((p) => p.department).filter(Boolean))).sort();

  const filtered = people.filter((p) => {
    if (typeFilter === 'people' && p.isOrg) return false;
    if (typeFilter === 'orgs' && !p.isOrg) return false;
    if (deptFilter !== 'all' && p.department !== deptFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.role.toLowerCase().includes(q) ||
      p.organization.toLowerCase().includes(q) ||
      p.department.toLowerCase().includes(q) ||
      p.email.toLowerCase().includes(q)
    );
  });

  const selected = selectedKey ? people.find((p) => p.key === selectedKey) : null;

  const openEditor = (p: PersonRecord) => {
    setEditForm({
      role: p.role,
      organization: p.organization,
      department: p.department,
      email: p.email,
      focus: p.focus,
    });
    setEditing(p);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !editing) return;
    const next = {
      ...overrides,
      [editing.key]: {
        role: editForm.role.trim(),
        organization: editForm.organization.trim(),
        department: editForm.department.trim(),
        email: editForm.email.trim(),
        focus: editForm.focus.trim(),
      },
    };
    setOverrides(next);
    saveOverrides(user.uid, next);
    setEditing(null);
    notify('success', `Updated profile for ${editing.name}.`);
  };

  if (loading) {
    return (
      <div className="surface-panel rounded-xl p-6">
        <SkeletonRows count={4} />
      </div>
    );
  }

  if (selected) {
    const recentInteractions = [
      ...selected.meetings.map((m) => ({
        id: `int-m-${m.id}`,
        date: m.date,
        label: `${m.status === 'upcoming' ? 'Scheduled' : 'Attended'} ${m.title}`,
        detail: m.summary || m.agenda || 'No summary recorded yet.',
        meetingId: m.id,
      })),
    ].sort((a, b) => b.date.localeCompare(a.date));

    return (
      <div className="space-y-6">
        <div className="surface-panel rounded-xl p-6 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 -ml-2">
              <Button variant="ghost" size="sm" onClick={() => setSelectedKey(null)}>
                <ArrowLeft className="w-4 h-4" />
                All people
              </Button>
              <Button variant="secondary" size="sm" onClick={() => openEditor(selected)}>
                <Pencil className="w-3.5 h-3.5" />
                Edit profile
              </Button>
            </div>
            <div>
              <h2 className="text-xl font-semibold text-[#EEF4F3]">{selected.name}</h2>
              <p className="text-sm text-[#14D6BA]">
                {selected.role}
                {selected.organization && selected.organization !== selected.name ? ` · ${selected.organization}` : ''}
                {selected.department ? ` · ${selected.department}` : ''}
              </p>
              {selected.email && (
                <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-mono text-[#93ABA9]">
                  <Mail className="w-3.5 h-3.5 text-[#688280]" />
                  {selected.email}
                </p>
              )}
              {selected.focus && (
                <p className="mt-2 text-xs text-[#D6E4E3] max-w-2xl leading-relaxed">
                  <span className="text-[#93ABA9] font-medium">Responsibilities: </span>
                  {selected.focus}
                </p>
              )}
              {selected.relationshipContext && (
                <p className="mt-1.5 text-xs text-[#93ABA9] max-w-2xl leading-relaxed">
                  <span className="text-[#93ABA9] font-medium">Relationship context: </span>
                  {selected.relationshipContext}
                </p>
              )}
              {selected.pendingFollowUps && (
                <p className="mt-1.5 text-xs text-[#14D6BA] max-w-2xl leading-relaxed">
                  <span className="font-medium">Pending follow-up: </span>
                  {selected.pendingFollowUps}
                </p>
              )}
            </div>
          </div>
          <div className="text-right text-xs font-mono text-[#93ABA9] tabular-nums space-y-1">
            <p>{selected.meetings.length} meeting{selected.meetings.length === 1 ? '' : 's'}</p>
            <p>{selected.decisions.length} decision{selected.decisions.length === 1 ? '' : 's'}</p>
            <p>{selected.tasks.filter((t) => !t.done).length} open commitment{selected.tasks.filter((t) => !t.done).length === 1 ? '' : 's'}</p>
          </div>
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          <div className="space-y-6">
            <div className="surface-panel rounded-xl p-6">
              <h3 className="text-sm font-semibold text-[#EEF4F3] mb-3">Associated meetings</h3>
              <div className="divide-y divide-[rgba(154,204,200,0.08)]">
                {selected.meetings.map((m) => (
                  <div key={m.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#EEF4F3] truncate">{m.title}</p>
                      <p className="text-xs text-[#93ABA9] font-mono tabular-nums">
                        {formatShortDate(m.date)} · {m.status}
                      </p>
                    </div>
                    <Button variant="secondary" size="sm" onClick={() => onNavigate('meetings', m.id)}>
                      Open
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            <div className="surface-panel rounded-xl p-6">
              <h3 className="text-sm font-semibold text-[#EEF4F3] mb-3">Recent interactions</h3>
              <div className="divide-y divide-[rgba(154,204,200,0.08)]">
                {recentInteractions.slice(0, 5).map((item) => (
                  <div key={item.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onNavigate('meetings', item.meetingId)}
                        className="text-left text-sm font-medium text-[#EEF4F3] hover:text-[#14D6BA] truncate"
                      >
                        {item.label}
                      </button>
                      <span className="text-xs font-mono text-[#688280] shrink-0">{formatShortDate(item.date)}</span>
                    </div>
                    <p className="text-xs text-[#93ABA9] line-clamp-2">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-6">
            <div className="surface-panel rounded-xl p-6">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-[#EEF4F3]">Assigned commitments</h3>
                <button type="button" onClick={() => onNavigate('tasks')} className="text-xs text-[#14D6BA] hover:underline">
                  Manage tasks
                </button>
              </div>
              {selected.tasks.length > 0 ? (
                <div className="divide-y divide-[rgba(154,204,200,0.08)]">
                  {selected.tasks.map((t) => (
                    <div key={t.id} className="py-2.5 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className={`text-sm ${t.done ? 'line-through text-[#688280]' : 'text-[#EEF4F3]'}`}>
                          {t.title}
                        </p>
                        <p className="text-xs text-[#93ABA9] font-mono tabular-nums mt-0.5">
                          {t.status.replace('_', ' ')} · {t.priority} priority
                        </p>
                      </div>
                      <span className="text-xs font-mono text-[#93ABA9] tabular-nums shrink-0">
                        {t.due ? formatShortDate(t.due) : 'No date'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#688280]">No commitments directly assigned.</p>
              )}
            </div>

            <div className="surface-panel rounded-xl p-6">
              <h3 className="text-sm font-semibold text-[#EEF4F3] mb-3">Decisions involving {selected.name}</h3>
              {selected.decisions.length > 0 ? (
                <div className="divide-y divide-[rgba(154,204,200,0.08)]">
                  {selected.decisions.map((d, i) => (
                    <div key={i} className="py-2.5">
                      <p className="text-sm text-[#EEF4F3]">{d.text}</p>
                      <button
                        type="button"
                        onClick={() => onNavigate('meetings', d.meeting.id)}
                        className="text-xs text-[#93ABA9] hover:text-[#14D6BA] font-mono mt-0.5"
                      >
                        {d.meeting.title} · {formatShortDate(d.meeting.date)}
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#688280]">No decisions recorded yet.</p>
              )}
            </div>
          </div>
        </div>

        {editing && (
          <EditProfileModal
            name={editing.name}
            form={editForm}
            setForm={setEditForm}
            onSubmit={handleSaveProfile}
            onClose={() => setEditing(null)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-[#688280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, role, org, or email"
            className="w-full bg-[#0B1E1E] border border-[rgba(154,204,200,0.18)] rounded-lg pl-9 pr-3 py-2 text-sm text-[#EEF4F3] min-h-[40px]"
          />
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-[#0B1E1E] border border-[rgba(154,204,200,0.14)]">
          {(
            [
              ['all', 'All'],
              ['people', 'People'],
              ['orgs', 'Organizations'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTypeFilter(key)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                typeFilter === key ? 'bg-[#143232] text-[#EEF4F3]' : 'text-[#93ABA9] hover:text-[#EEF4F3]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {departments.length > 0 && (
          <Select aria-label="Filter by department" value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="w-56">
            <option value="all">All departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </Select>
        )}
      </div>

      <ErrorBanner message={error} />

      <div className="surface-panel rounded-xl px-6">
        {filtered.length > 0 ? (
          <div className="divide-y divide-[rgba(154,204,200,0.08)]">
            {filtered.map((p) => {
              const initials = p.name
                .split(/\s+/)
                .slice(0, 2)
                .map((s) => s.charAt(0).toUpperCase())
                .join('');
              return (
                <div key={p.key} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-[#143232] border border-[rgba(154,204,200,0.2)] text-[#14D6BA] text-xs font-semibold flex items-center justify-center shrink-0">
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelectedKey(p.key)}
                        className="text-sm font-semibold text-[#EEF4F3] hover:text-[#14D6BA] transition-colors"
                      >
                        {p.name}
                      </button>
                      <p className="text-xs text-[#D6E4E3] mt-0.5">
                        {p.role}
                        {p.organization && p.organization !== p.name ? ` · ${p.organization}` : ''}
                        {p.department ? ` · ${p.department}` : ''}
                      </p>
                      {p.email && <p className="text-[11px] font-mono text-[#688280] mt-0.5">{p.email}</p>}
                      <p className="mt-1 text-xs text-[#93ABA9] font-mono tabular-nums">
                        {p.meetings.length} meeting{p.meetings.length === 1 ? '' : 's'} · {p.decisions.length} decision{p.decisions.length === 1 ? '' : 's'} · {p.tasks.filter((t) => !t.done).length} open task{p.tasks.filter((t) => !t.done).length === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button variant="ghost" size="sm" onClick={() => openEditor(p)}>
                      Edit
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setSelectedKey(p.key)}>
                      View profile
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title="No people match"
            description="Clients and participants appear here automatically as you add meetings."
          />
        )}
      </div>

      {editing && (
        <EditProfileModal
          name={editing.name}
          form={editForm}
          setForm={setEditForm}
          onSubmit={handleSaveProfile}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function EditProfileModal({
  name,
  form,
  setForm,
  onSubmit,
  onClose,
}: {
  name: string;
  form: { role: string; organization: string; department: string; email: string; focus: string };
  setForm: React.Dispatch<React.SetStateAction<{ role: string; organization: string; department: string; email: string; focus: string }>>;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4" role="dialog" aria-modal="true">
      <form onSubmit={onSubmit} className="w-full max-w-lg rounded-xl bg-[#0B1E1E] border border-[rgba(154,204,200,0.2)] p-6 space-y-4">
        <h3 className="text-lg font-semibold text-[#EEF4F3]">Edit profile — {name}</h3>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} />
          <Field label="Organization" value={form.organization} onChange={(e) => setForm({ ...form, organization: e.target.value })} />
          <Field label="Department" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
          <Field label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <Textarea label="Responsibilities & focus" value={form.focus} onChange={(e) => setForm({ ...form, focus: e.target.value })} className="min-h-[90px]" />
        <p className="text-[11px] text-[#688280]">Profile updates are saved locally in this browser scoped to your signed-in account.</p>
        <div className="flex items-center justify-end gap-3 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit">Save profile</Button>
        </div>
      </form>
    </div>
  );
}
